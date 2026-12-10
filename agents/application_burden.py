# agents/application_burden.py
"""
Computes structural "application burden" features for a scheme, given what is
already known about a citizen's progress on that scheme. Consumed by
completion_ranker.py as an input to the Application Readiness Contribution.

All features are derived from existing scheme/document data; nothing here is
a fabricated time estimate. `estimated_effort` is a heuristic bucket over a
transparent, documented formula (see the constants below), not a calibrated
prediction.
"""

from dataclasses import dataclass, asdict
import re

# A scheme is flagged as requiring separate registration/enrolment when its
# text mentions one of these terms. Kept conservative to avoid false positives.
REGISTRATION_KEYWORDS = [
    "registration", "register with", "enrolment", "enrollment",
    "empanelment", "enlistment", "udyam", "msme registration",
]

# A required document is flagged as needing "external action" (newly issued
# by a third party, not something the citizen already holds) when its
# description contains one of these terms.
EXTERNAL_ACTION_KEYWORDS = [
    "certificate", "affidavit", "noc", "no objection", "attested",
    "notariz", "chartered accountant", "auditor", "resolution",
    "sanction letter", "fir", "panchnama", "post-mortem",
]

# estimated_effort bucket thresholds, in units of `remaining_steps`.
EFFORT_LOW_MAX_STEPS = 2
EFFORT_MEDIUM_MAX_STEPS = 5

# Normalization reference for estimated_effort_score (0-1). Not a time
# estimate — just the step count above which effort is treated as maximal.
EFFORT_SCORE_REFERENCE_STEPS = 8


@dataclass
class ApplicationBurdenFeatures:
    scheme_id: str
    missing_mandatory_documents: int
    missing_optional_documents: int
    missing_mandatory_document_keys: list[str]
    missing_mandatory_document_names: list[str]
    missing_optional_document_keys: list[str]
    missing_optional_document_names: list[str]
    conditional_document_names: list[str]
    unclassified_document_names: list[str]
    missing_document_severity: float   # 0-1, mandatory-weighted
    known_remaining_document_actions: int
    application_step_count: int | None
    remaining_steps: int | None
    critical_steps_incomplete: bool
    external_action_required: bool
    registration_required: bool | None # whether separate registration is stated
    registration_pending: bool         # registration_required and not yet completed by this citizen
    estimated_effort: str              # "low" | "medium" | "high"
    estimated_effort_score: float | None # 0-1, higher = more effort
    requirements_status: str
    registration_status: str
    remaining_steps_status: str

    def to_dict(self) -> dict:
        return asdict(self)


class RequiredDocuments(dict):
    """Mapping of extracted entries carrying the extraction completeness state."""

    def __init__(self, entries: dict, requirements_status: str):
        super().__init__(entries)
        self.requirements_status = requirements_status


def _text_blob(scheme: dict) -> str:
    parts = [
        scheme.get("description"),
        scheme.get("eligibility_text"),
        scheme.get("documents_required_text"),
        scheme.get("benefits_text"),
    ]
    return " ".join(str(p) for p in parts if p).lower()


def _registration_requirement(scheme: dict) -> bool | None:
    blob = " ".join(str(scheme.get(field) or "") for field in ("application_steps_text", "eligibility_text")).lower()
    if re.search(r"\b(no registration required|registration is not required|without registration)\b", blob):
        return False
    if re.search(r"\b(registration required|must register|register with|enrolment required|enrollment required|empanelment required|enlistment required)\b", blob):
        return True
    return None


def _requires_external_action(doc_description: str) -> bool:
    desc = (doc_description or "").lower()
    return any(keyword in desc for keyword in EXTERNAL_ACTION_KEYWORDS)


def _effort_bucket(remaining_steps: int) -> str:
    if remaining_steps <= EFFORT_LOW_MAX_STEPS:
        return "low"
    if remaining_steps <= EFFORT_MEDIUM_MAX_STEPS:
        return "medium"
    return "high"


def compute_application_burden(
    scheme: dict,
    required_documents: dict | None = None,
    submitted_document_keys: set | None = None,
    registration_completed: bool | None = None,
) -> ApplicationBurdenFeatures:
    """
    Compute application-burden features for one scheme.

    `required_documents` is the structural rule dict produced by
    DocumentValidationAgent.get_required_documents(scheme_id), i.e.
    {doc_key: {"mandatory": bool, "description": str}, ...}. If omitted,
    burden is computed against zero known requirements — a valid state for
    schemes with no precomputed document rules, not a missing-value error.

    `submitted_document_keys` are documents the citizen has already submitted
    for this scheme (from DocumentValidationAgent.user_documents), if any.
    Most candidates in a bulk ranking pass will have none yet.

    `registration_completed` tracks whether the citizen has already completed
    a scheme's separate registration/enrolment step; unknown unless a
    verified citizen-scoped registration source is supplied.
    """
    requirement_state = getattr(required_documents, "requirements_status", "known" if required_documents else "unknown")
    requirements_known = requirement_state == "known"
    required_documents = required_documents or {}
    submitted_document_keys = submitted_document_keys or set()

    mandatory_docs = [k for k, v in required_documents.items() if v.get("requirement_status", "mandatory" if v.get("mandatory", True) else "optional") == "mandatory"]
    optional_docs = [k for k, v in required_documents.items() if v.get("requirement_status", "mandatory" if v.get("mandatory", True) else "optional") == "optional"]
    conditional_docs = [k for k, v in required_documents.items() if v.get("requirement_status") == "conditional"]
    unclassified_docs = [k for k, v in required_documents.items() if v.get("requirement_status") == "unclassified"]

    missing_mandatory = [k for k in mandatory_docs if k not in submitted_document_keys]
    missing_optional = [k for k in optional_docs if k not in submitted_document_keys]

    total_required = len(required_documents)
    severity = 0.0
    if total_required:
        severity = min(
            1.0,
            (len(missing_mandatory) * 1.0 + len(missing_optional) * 0.3) / total_required,
        )

    external_action_required = any(
        _requires_external_action(required_documents[k].get("description", ""))
        for k in missing_mandatory
    )

    registration_required = _registration_requirement(scheme)
    registration_pending = registration_required is True and registration_completed is False

    # Scheme text describes total procedural steps, not the citizen's progress.
    # Without a persisted citizen-scoped completed-step record, do not present
    # total steps as remaining steps.
    steps_text = scheme.get("application_steps_text") or scheme.get("application_steps")
    if isinstance(steps_text, list):
        listed_steps = [str(step).strip() for step in steps_text if str(step).strip()]
    elif isinstance(steps_text, str) and steps_text.strip():
        listed_steps = [part.strip() for part in re.split(r"\n+|\s*[;•]\s*|\.(?:\s+|$)", steps_text) if part.strip()]
    else:
        listed_steps = []
    remaining_steps = None
    effort_label = "unknown"
    effort_score = None

    return ApplicationBurdenFeatures(
        scheme_id=str(scheme.get("scheme_id") or scheme.get("_id") or ""),
        missing_mandatory_documents=len(missing_mandatory),
        missing_optional_documents=len(missing_optional),
        missing_mandatory_document_keys=list(missing_mandatory),
        missing_mandatory_document_names=[required_documents[k].get("description", k) for k in missing_mandatory],
        missing_optional_document_keys=list(missing_optional),
        missing_optional_document_names=[required_documents[k].get("description", k) for k in missing_optional],
        conditional_document_names=[required_documents[k].get("description", k) for k in conditional_docs],
        unclassified_document_names=[required_documents[k].get("description", k) for k in unclassified_docs],
        missing_document_severity=round(severity, 4),
        known_remaining_document_actions=len(missing_mandatory),
        application_step_count=len(listed_steps) if listed_steps else None,
        remaining_steps=remaining_steps,
        critical_steps_incomplete=len(missing_mandatory) > 0,
        external_action_required=external_action_required,
        registration_required=registration_required,
        registration_pending=registration_pending,
        estimated_effort=effort_label,
        estimated_effort_score=round(effort_score, 4) if effort_score is not None else None,
        requirements_status=requirement_state,
        registration_status=("not_required" if registration_required is False else "completed" if registration_required is True and registration_completed is True else "incomplete" if registration_required is True and registration_completed is False else "unknown"),
        remaining_steps_status="unknown",
    )


def required_documents_from_agent(doc_agent, scheme_id: str, raw_documents_text: str = "") -> dict | None:
    """Adapter: structural document rules from the existing DocumentValidationAgent."""
    rules = doc_agent.extract_required_documents(scheme_id, raw_documents_text)
    return RequiredDocuments(rules["required_documents"], rules.get("requirements_status", "unknown"))


def submitted_keys_from_agent(doc_agent, scheme_id: str, citizen_id: str | None = None) -> set:
    """
    Adapter: documents this citizen has already submitted AND that passed
    validation for this scheme. A FAIL/rejected submission must not count as
    present — the citizen still needs to provide a valid document.
    """
    submitted = doc_agent.user_documents.get((citizen_id, scheme_id), {})
    return {doc_type for doc_type, record in submitted.items() if record.get("status") == "PASS"}
