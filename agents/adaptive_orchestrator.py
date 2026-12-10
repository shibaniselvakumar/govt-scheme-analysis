"""In-memory adaptive evidence workflow built around the existing eligibility agent."""

from __future__ import annotations

import copy
import uuid
from datetime import date, datetime, timezone
from typing import Any

from .evidence_reconciliation import (
    age_on,
    assess_decision_relevance,
    legacy_rules_to_canonical,
    normalize_value,
    parse_date,
    reconcile_profile_evidence,
)


_RULE_FIELDS = {
    "age": "age",
    "dob": "dob", "date_of_birth": "dob", "birth_date": "dob",
    "state": "state", "gender": "gender", "occupation": "occupation",
    "annual_income": "income", "annual_income_inr": "income", "income": "income",
    "max_income": "income", "monthly_income": "income",
}


def _timestamp() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _scheme_rules(scheme: dict[str, Any]) -> dict[str, Any] | None:
    canonical = scheme.get("canonical_rules")
    if isinstance(canonical, dict) and isinstance(canonical.get("rules"), list):
        return canonical
    return legacy_rules_to_canonical(scheme.get("eligibility_rules") or scheme.get("rules"))


def _scheme_id(scheme: dict[str, Any]) -> str:
    return str(scheme.get("scheme_id") or scheme.get("benchmark_id") or scheme.get("_id") or "")


def _scheme_rule_attributes(scheme: dict[str, Any]) -> set[str]:
    """Return the reconciliation attributes a scheme's rules consume."""
    rules = _scheme_rules(scheme)
    if not rules:
        return set()
    attributes = set()
    for rule in rules.get("rules", []):
        attribute = _RULE_FIELDS.get(str(rule.get("field", "")).lower())
        if attribute:
            attributes.add(attribute)
    return attributes


def _critical_missing_fields(reconciliation: dict[str, Any], schemes: list[dict[str, Any]]) -> dict[str, list[str]]:
    by_attribute = {item.get("attribute"): item for item in reconciliation.get("attributes", [])}
    missing_by_scheme: dict[str, list[str]] = {}
    for scheme in schemes:
        scheme_id = str(scheme.get("scheme_id") or scheme.get("benchmark_id") or scheme.get("_id") or "")
        rules = _scheme_rules(scheme)
        if not rules:
            continue
        fields = set()
        for rule in rules.get("rules", []):
            if rule.get("required", True):
                attr = _RULE_FIELDS.get(str(rule.get("field", "")).lower())
                if attr:
                    fields.add(attr)
        missing = []
        for attribute in fields:
            item = by_attribute.get(attribute)
            if not item:
                continue
            profile_value = item.get("profile_evidence", {}).get("normalized_value")
            document_value = item.get("document_evidence", {}).get("normalized_value") if item.get("document_evidence") else None
            extraction_needs_review = (
                item.get("status") == "missing"
                and any(word in str(item.get("reason", "")).lower() for word in ("ambiguous", "confidence", "normalized"))
            )
            if (profile_value is None and document_value is None) or extraction_needs_review:
                missing.append(attribute)
        if missing:
            missing_by_scheme[scheme_id] = sorted(missing)
    return missing_by_scheme


def choose_workflow_action(reconciliation: dict[str, Any], decision_relevance: dict[str, Any], schemes: list[dict[str, Any]]) -> dict[str, Any]:
    """Choose a workflow action while keeping discrepancy and relevance separate."""
    discrepancy_by_attribute = {
        item.get("attribute"): item
        for item in reconciliation.get("attributes", [])
        if item.get("status") in {"benign", "conflicting"}
    }
    unresolved_evidence_by_attribute = {
        item.get("attribute") for item in reconciliation.get("attributes", [])
        if item.get("status") == "missing"
        and item.get("document_evidence") is not None
        and any(term in str(item.get("reason", "")).lower() for term in ("multiple", "ambiguous", "confidence", "normalized"))
    }
    clarifications = []
    clarification_scheme_ids = set()
    clarification_reasons = []
    non_comparable_income = {
        item.get("attribute") for item in reconciliation.get("attributes", [])
        if item.get("attribute") == "income" and item.get("status") == "missing"
        and item.get("document_evidence") is not None
        and any(term in str(item.get("reason", "")).lower() for term in ("parent", "family", "financial year", "ownership", "period"))
    }

    # Any documented value that disagrees with the profile on a field used by a
    # selected scheme is worth confirming. Previously a clarification was only
    # raised when the difference changed the eligibility outcome, which meant a
    # visibly different document could be silently accepted when both values
    # happened to pass the same rule.
    for scheme in schemes:
        scheme_attributes = _scheme_rule_attributes(scheme)
        attrs = sorted(scheme_attributes.intersection(discrepancy_by_attribute))
        if attrs:
            clarifications.extend(attrs)
            clarification_scheme_ids.add(_scheme_id(scheme))

    for scheme_result in decision_relevance.get("schemes", []):
        scheme_id = str(scheme_result.get("scheme_id", ""))
        assessment = scheme_result.get("assessment")
        scheme_attributes = scheme_result.get("attributes", [])
        if assessment == "indeterminate":
            # Ask the citizen only for values that a confirmation can actually
            # resolve (non-comparable income, ambiguous or low-confidence reads).
            confirmable = sorted(
                set(scheme_attributes).intersection(non_comparable_income | unresolved_evidence_by_attribute)
            )
            if confirmable:
                clarifications.extend(confirmable)
                clarification_scheme_ids.add(scheme_id)
                if non_comparable_income.intersection(confirmable):
                    clarification_reasons.append(
                        "The certificate contains historical or non-applicant income. Please provide the applicant's current personal monthly income to assess this scheme."
                    )
            # Indeterminate for any other reason cannot be fixed by asking the
            # citizen, so it does not block the workflow.
        # "unavailable" means the scheme has no usable structured rules. There
        # is no evidence value that would change that outcome, so it is surfaced
        # as unresolved after re-evaluation instead of blocking the journey.
    if clarifications:
        return {
            "action": "request_clarification",
            "attributes": sorted(set(clarifications)),
            "scheme_ids": sorted(clarification_scheme_ids | set(decision_relevance.get("affected_scheme_ids", []))),
            "reason": " ".join(dict.fromkeys(clarification_reasons)) or "A document value differs from your profile on a field this scheme uses. Please confirm the correct value.",
        }

    missing = _critical_missing_fields(reconciliation, schemes)
    if missing:
        attrs = sorted({attribute for values in missing.values() for attribute in values})
        return {"action": "request_missing_information", "attributes": attrs, "scheme_ids": sorted(missing)}
    return {"action": "continue", "attributes": [], "scheme_ids": []}


class AdaptiveEvidenceOrchestrator:
    """Manage adaptive evidence decisions and delegate reevaluation to EligibilityAgent."""

    def __init__(self, eligibility_agent=None, max_clarification_rounds: int = 1):
        self.eligibility_agent = eligibility_agent
        self.max_clarification_rounds = max(1, int(max_clarification_rounds))
        self.workflows: dict[str, dict[str, Any]] = {}

    def start(self, profile: dict[str, Any], extracted_evidence: list[dict[str, Any]], schemes: list[dict[str, Any]]) -> dict[str, Any]:
        original_profile = copy.deepcopy(profile or {})
        reconciliation = reconcile_profile_evidence(original_profile, extracted_evidence)
        relevance = assess_decision_relevance(reconciliation, original_profile, schemes)
        action = choose_workflow_action(reconciliation, relevance, schemes)
        workflow_id = str(uuid.uuid4())
        targets = set(action.get("scheme_ids", []))
        targets.update(relevance.get("affected_scheme_ids", []))
        workflow = {
            "workflow_id": workflow_id,
            "status": "awaiting_input" if action["action"].startswith("request_") else "ready",
            "action": action,
            "original_profile": original_profile,
            "current_profile": copy.deepcopy(original_profile),
            "extracted_evidence": copy.deepcopy(extracted_evidence),
            "evidence_history": [{
                "kind": "profile_snapshot",
                "profile": copy.deepcopy(original_profile),
                "source": {"kind": "citizen_profile"},
                "timestamp": reconciliation["evaluated_at"],
            }] + [copy.deepcopy(item) for item in extracted_evidence],
            "reconciliation": reconciliation,
            "decision_relevance": relevance,
            "schemes": copy.deepcopy(schemes),
            "scheme_ids": sorted(str(item.get("_id") or item.get("scheme_id")) for item in schemes),
            "target_scheme_ids": sorted(targets),
            "clarification_rounds": 0,
            "created_at": _timestamp(),
        }
        self.workflows[workflow_id] = workflow
        return self.get_status(workflow_id)

    def get_status(self, workflow_id: str) -> dict[str, Any]:
        workflow = self.workflows.get(str(workflow_id))
        if not workflow:
            raise KeyError(f"Unknown workflow: {workflow_id}")
        snapshot = {
            key: copy.deepcopy(workflow.get(key))
            for key in ("workflow_id", "parent_workflow_id", "status", "action", "original_profile", "current_profile", "extracted_evidence", "evidence_history", "reconciliation", "decision_relevance", "scheme_ids", "target_scheme_ids", "clarification_rounds", "created_at")
        }
        if "reevaluation" in workflow:
            snapshot["reevaluation"] = copy.deepcopy(workflow["reevaluation"])
            snapshot["reevaluated_scheme_ids"] = copy.deepcopy(workflow.get("reevaluated_scheme_ids", []))
        snapshot["last_action"] = workflow.get("last_action", workflow["action"].get("action"))
        return snapshot

    def restore(self, workflow_state: dict[str, Any]) -> dict[str, Any]:
        """Rehydrate a serialized workflow after a process restart."""
        workflow = copy.deepcopy(workflow_state)
        workflow_id = str(workflow.get("workflow_id", ""))
        if not workflow_id:
            raise ValueError("Persisted workflow is missing workflow_id.")
        self.workflows[workflow_id] = workflow
        return self.get_status(workflow_id)

    def export_state(self, workflow_id: str) -> dict[str, Any]:
        workflow = self.workflows.get(str(workflow_id))
        if not workflow:
            raise KeyError(f"Unknown workflow: {workflow_id}")
        return copy.deepcopy(workflow)

    def add_document_evidence(self, workflow_id: str, observations: list[dict[str, Any]], document_event: dict[str, Any] | None = None) -> dict[str, Any]:
        workflow = self.workflows.get(str(workflow_id))
        if not workflow:
            raise KeyError(f"Unknown workflow: {workflow_id}")
        if not isinstance(observations, list):
            raise ValueError("Document observations must be a list.")
        workflow["extracted_evidence"].extend(copy.deepcopy(observations))
        workflow["evidence_history"].extend(copy.deepcopy(observations))
        if document_event:
            workflow["evidence_history"].append(copy.deepcopy(document_event))
        reconciliation = reconcile_profile_evidence(workflow["current_profile"], workflow["extracted_evidence"])
        relevance = assess_decision_relevance(reconciliation, workflow["current_profile"], workflow["schemes"])
        action = choose_workflow_action(reconciliation, relevance, workflow["schemes"])
        workflow["reconciliation"] = reconciliation
        workflow["decision_relevance"] = relevance
        workflow["action"] = action
        workflow["last_action"] = action["action"]
        if action["action"] in {"request_clarification", "request_missing_information"}:
            workflow["status"] = "awaiting_input"
        else:
            workflow["status"] = "ready"
        workflow["target_scheme_ids"] = sorted(set(workflow["target_scheme_ids"]) | set(action.get("scheme_ids", [])) | set(relevance.get("affected_scheme_ids", [])))
        workflow["evidence_history"].append({
            "kind": "reconciliation_outcome",
            "timestamp": reconciliation["evaluated_at"],
            "source": {"kind": "deterministic_reconciliation"},
            "payload": {"reconciliation": reconciliation, "decision_relevance": relevance, "action": action},
        })
        if action["action"] == "continue" and workflow["target_scheme_ids"] and self.eligibility_agent:
            return self.selective_reevaluate(workflow_id, workflow["target_scheme_ids"])
        return self.get_status(workflow_id)

    def selective_reevaluate(self, workflow_id: str, scheme_ids: list[str] | None = None) -> dict[str, Any]:
        workflow = self.workflows.get(str(workflow_id))
        if not workflow:
            raise KeyError(f"Unknown workflow: {workflow_id}")
        if workflow["action"].get("action") not in {"continue", "escalate"}:
            raise ValueError("Eligibility can be reevaluated only after evidence comparisons are resolved.")
        if not self.eligibility_agent:
            raise RuntimeError("EligibilityAgent is unavailable.")
        targets = set(workflow.get("target_scheme_ids", []))
        requested = set(str(item) for item in scheme_ids) if scheme_ids is not None else targets
        if not requested or not requested.issubset(targets):
            raise ValueError("Reevaluation may include only affected scheme IDs.")

        schemes_by_id = {str(item.get("_id") or item.get("scheme_id")): item for item in workflow["schemes"]}
        profile = copy.deepcopy(workflow["current_profile"])
        if profile.get("monthly_income") is not None:
            try:
                annual_income = float(profile["monthly_income"]) * 12
                profile.setdefault("annual_income", annual_income)
                profile.setdefault("annual_income_inr", annual_income)
            except (TypeError, ValueError):
                pass

        unresolved = []
        runnable = []
        for scheme_id in sorted(requested):
            scheme = schemes_by_id.get(scheme_id)
            rules = _scheme_rules(scheme or {})
            if not rules or not rules.get("rules"):
                unresolved.append({"scheme_id": scheme_id, "final_decision": "UNKNOWN", "reason": "No usable structured eligibility rules are available."})
                continue
            missing_fields = []
            for rule in rules.get("rules", []):
                if not rule.get("required", True):
                    continue
                field = str(rule.get("field", "")).lower()
                attribute = _RULE_FIELDS.get(field)
                value = {
                    "age": profile.get("age"), "state": profile.get("state"),
                    "gender": profile.get("gender"), "occupation": profile.get("occupation"),
                    "income": profile.get("annual_income") if field != "monthly_income" else profile.get("monthly_income"),
                    "dob": profile.get("dob") or profile.get("date_of_birth"),
                }.get(attribute)
                if value is None:
                    missing_fields.append(field)
            if missing_fields:
                unresolved.append({"scheme_id": scheme_id, "final_decision": "UNKNOWN", "unknown_fields": sorted(set(missing_fields)), "reason": "Required evidence is insufficient for a safe eligibility decision."})
            else:
                runnable.append(scheme_id)

        eligible, rejected = ([], [])
        if runnable:
            eligible, rejected = self.eligibility_agent.validate_user_for_schemes(
                profile, [{"scheme_id": item} for item in runnable]
            )
            for result in list(eligible) + list(rejected):
                unknown = result.get("unknown_fields") or [item.get("field") for item in result.get("per_rule_results", []) if item.get("status") == "UNKNOWN"]
                if unknown:
                    unresolved.append({**result, "final_decision": "UNKNOWN", "unknown_fields": unknown})
                    if result in eligible:
                        eligible.remove(result)
                    elif result in rejected:
                        rejected.remove(result)

        reevaluation = {"eligible_schemes": eligible, "rejected_schemes": rejected, "unresolved_schemes": unresolved}
        workflow["reevaluation"] = reevaluation
        workflow["reevaluated_scheme_ids"] = sorted(requested)
        workflow["last_action"] = "selective_reevaluation"
        # Schemes without usable structured rules stay visible as unresolved,
        # but they do not stop the journey or require a human reviewer. The
        # workflow reports exactly what the eligibility engine could confirm.
        workflow["status"] = "complete"
        workflow["action"] = {"action": "continue", "attributes": [], "scheme_ids": []}
        workflow["evidence_history"].append({
            "kind": "selective_reevaluation",
            "timestamp": _timestamp(),
            "source": {"kind": "existing_eligibility_agent"},
            "payload": {"scheme_ids": sorted(requested), "result": reevaluation},
        })
        return self.get_status(workflow_id)

    def submit_clarification(self, workflow_id: str, responses: dict[str, Any]) -> dict[str, Any]:
        workflow = self.workflows.get(str(workflow_id))
        if not workflow:
            raise KeyError(f"Unknown workflow: {workflow_id}")
        if workflow["status"] not in {"awaiting_input", "escalated"}:
            raise ValueError("This workflow is not awaiting clarification or missing information.")
        if not isinstance(responses, dict) or not responses:
            raise ValueError("Provide at least one clarification value.")

        timestamp = _timestamp()
        accepted = []
        profile = copy.deepcopy(workflow["current_profile"])
        fields = {"income": "monthly_income", "age": "age", "dob": "dob", "date_of_birth": "dob", "state": "state"}
        for attribute, raw_value in responses.items():
            canonical = "dob" if attribute == "date_of_birth" else attribute
            if canonical not in fields or raw_value is None:
                continue
            unit = "monthly" if canonical == "income" else None
            normalized = normalize_value(canonical, raw_value, unit=unit)
            if normalized is None:
                continue
            profile[fields[canonical]] = raw_value
            if canonical == "dob":
                parsed_dob = parse_date(normalized)
                if parsed_dob:
                    profile["age"] = age_on(parsed_dob, date.today())
            event = {
                "attribute": canonical,
                "original_value": raw_value,
                "normalized_value": normalized,
                "unit": unit,
                "source": {"kind": "citizen_clarification", "workflow_id": workflow["workflow_id"]},
                "timestamp": timestamp,
                "confidence": 1.0,
                "extraction_status": "confirmed",
            }
            if canonical == "income":
                event.update({"income_scope": "applicant_personal", "temporal_scope": "current", "financial_year": None, "relationship": "applicant"})
            workflow["evidence_history"].append(event)
            accepted.append(event)
        if not accepted:
            raise ValueError("No valid clarification values were provided.")

        workflow["current_profile"] = profile
        # Clarifications are appended as evidence so missing fields can be
        # supplied and conflicts can be evaluated against all prior sources.
        workflow["extracted_evidence"].extend(copy.deepcopy(accepted))
        workflow["clarification_rounds"] += 1
        reconciliation = reconcile_profile_evidence(profile, workflow["extracted_evidence"])
        relevance = assess_decision_relevance(reconciliation, profile, workflow["schemes"])
        action = choose_workflow_action(reconciliation, relevance, workflow["schemes"])

        if action["action"] in {"request_clarification", "request_missing_information"}:
            if workflow["clarification_rounds"] >= self.max_clarification_rounds:
                # There is no human-review stage. Once the citizen has had a
                # chance to confirm the value, continue with the confirmed
                # profile and let re-evaluation report any remaining limits.
                action = {
                    "action": "continue",
                    "attributes": [],
                    "scheme_ids": [],
                    "reason": "Continuing with the values confirmed by the citizen.",
                }
                workflow["status"] = "ready"
            else:
                workflow["status"] = "awaiting_input"
        else:
            workflow["status"] = "ready"

        workflow["reconciliation"] = reconciliation
        workflow["decision_relevance"] = relevance
        workflow["action"] = action
        workflow["last_action"] = action["action"]

        rerun_ids = sorted(set(workflow["target_scheme_ids"]) | set(relevance.get("affected_scheme_ids", [])))
        workflow["target_scheme_ids"] = rerun_ids
        workflow["evidence_history"].append({
            "kind": "clarification_submission",
            "source": {"kind": "citizen_clarification", "workflow_id": workflow["workflow_id"]},
            "timestamp": timestamp,
            "accepted_values": accepted,
        })
        if action["action"] == "continue" and rerun_ids and self.eligibility_agent:
            return self.selective_reevaluate(workflow_id, rerun_ids)
        return self.get_status(workflow_id)
