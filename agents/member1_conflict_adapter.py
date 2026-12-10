"""Strict boundary adapter for future Member 1 reconciliation responses.

No Member 1 API/database assumptions are made here; the adapter accepts a
decoded mapping and validates its identity, enums, and nullable evidence.
"""

from .completion_ranker import ConflictSignal

CONFLICT_STATES = {"conflict", "clear", "unknown"}
REGISTRATION_STATES = {"required", "not_required", "completed", "incomplete", "unknown"}
RECONCILIATION_STATES = {"consistent", "conflicting", "missing", "benign", "unknown", "pending", "escalated"}
SUPPORTED_ATTRIBUTES = {"income", "age", "state"}


def adapt_member1_response(payload, citizen_id: str, scheme_id: str) -> ConflictSignal:
    """Convert a Member 1 mapping to Member 2's readiness signal.

    Any missing/malformed field or identity mismatch returns an explicit
    unknown signal. A conflict never changes the upstream eligibility result.
    """
    if not isinstance(payload, dict):
        return ConflictSignal()
    if str(payload.get("citizen_id", "")) != str(citizen_id) or str(payload.get("scheme_id", "")) != str(scheme_id):
        return ConflictSignal()
    state = payload.get("conflict_status")
    if state not in CONFLICT_STATES:
        return ConflictSignal()
    attrs = payload.get("affected_attributes", [])
    if not isinstance(attrs, list) or any(not isinstance(a, str) or a not in SUPPORTED_ATTRIBUTES for a in attrs):
        return ConflictSignal()
    relevance = payload.get("eligibility_may_be_affected")
    if relevance not in {True, False, None}:
        return ConflictSignal()
    reconciliation = payload.get("reconciliation_status", "unknown")
    registration = payload.get("registration_status", "unknown")
    if reconciliation not in RECONCILIATION_STATES or registration not in REGISTRATION_STATES:
        return ConflictSignal()
    source = payload.get("source", "member1_reconciliation")
    if not isinstance(source, str) or not source.strip():
        return ConflictSignal()
    return ConflictSignal(
        unresolved_conflict={"conflict": True, "clear": False, "unknown": None}[state],
        status=state,
        affected_attributes=tuple(sorted(set(attrs))),
        eligibility_may_be_affected=relevance,
        source=source,
        reconciliation_status=reconciliation,
        registration_status=registration,
    )


def adapt_m1_workflow_snapshot(snapshot, *, scheme_id: str, expected_owner_id, actual_owner_id) -> ConflictSignal:
    """Map Member 1's current adaptive-workflow output to a readiness signal.

    Member 1 reports scheme impact under ``decision_relevance.schemes`` and
    attribute reconciliation under ``reconciliation.attributes``. Identity
    and workflow membership are checked before any signal is accepted. This
    function does not authenticate a caller; callers must obtain
    ``actual_owner_id`` from an already-authorized workflow lookup.
    """
    if not isinstance(snapshot, dict) or str(expected_owner_id) != str(actual_owner_id):
        return ConflictSignal()
    if str(scheme_id) not in {str(value) for value in snapshot.get("scheme_ids", [])}:
        return ConflictSignal()
    relevance = snapshot.get("decision_relevance")
    if not isinstance(relevance, dict) or not isinstance(relevance.get("schemes"), list):
        return ConflictSignal()
    matches = [item for item in relevance["schemes"] if isinstance(item, dict) and str(item.get("scheme_id")) == str(scheme_id)]
    if len(matches) != 1:
        return ConflictSignal()
    result = matches[0]
    assessment = result.get("assessment")
    if assessment == "relevant":
        unresolved, status, impact = True, "conflict", True
    elif assessment == "not_relevant":
        unresolved, status, impact = False, "clear", False
    elif assessment in {"indeterminate", "unavailable"}:
        unresolved, status, impact = None, "unknown", None
    else:
        return ConflictSignal()
    attrs = result.get("attributes", [])
    if not isinstance(attrs, list) or any(not isinstance(value, str) for value in attrs):
        return ConflictSignal()
    if result.get("review_required") not in {True, False}:
        return ConflictSignal()

    reconciliation = snapshot.get("reconciliation")
    items = reconciliation.get("attributes", []) if isinstance(reconciliation, dict) else []
    states = {item.get("status") for item in items if isinstance(item, dict)}
    if "conflicting" in states:
        reconciliation_status = "conflicting"
    elif "benign" in states:
        reconciliation_status = "benign"
    elif "missing" in states:
        reconciliation_status = "missing"
    elif states and states <= {"consistent"}:
        reconciliation_status = "consistent"
    else:
        reconciliation_status = "unknown"

    return ConflictSignal(
        unresolved_conflict=unresolved,
        status=status,
        affected_attributes=tuple(sorted(set(attrs))),
        eligibility_may_be_affected=impact,
        source=f"member1_evidence_workflow:{snapshot.get('workflow_id', 'unknown')}",
        reconciliation_status=reconciliation_status,
        # Member 1's current workflow contract has no registration completion
        # field; never infer one from scheme text or reconciliation status.
        registration_status="unknown",
    )
