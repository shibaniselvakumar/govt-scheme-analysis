from agents.completion_ranker import ConflictSignal
from agents.member1_conflict_adapter import adapt_m1_workflow_snapshot, adapt_member1_response


def test_member1_actual_workflow_result_maps_to_conflict_signal():
    snapshot = {
        "workflow_id": "wf-1",
        "scheme_ids": ["S-1"],
        "reconciliation": {"attributes": [{"attribute": "income", "status": "conflicting"}]},
        "decision_relevance": {
            "schemes": [{"scheme_id": "S-1", "assessment": "relevant", "review_required": True, "attributes": ["income"]}]
        },
    }
    signal = adapt_m1_workflow_snapshot(snapshot, scheme_id="S-1", expected_owner_id=7, actual_owner_id=7)
    assert signal.unresolved_conflict is True
    assert signal.eligibility_may_be_affected is True
    assert signal.reconciliation_status == "conflicting"
    assert signal.registration_status == "unknown"


def test_mismatched_owner_or_missing_scheme_stays_unknown():
    snapshot = {
        "workflow_id": "wf-1",
        "scheme_ids": ["S-1"],
        "decision_relevance": {"schemes": [{"scheme_id": "S-1", "assessment": "relevant", "review_required": True}]},
    }
    assert adapt_m1_workflow_snapshot(snapshot, scheme_id="S-1", expected_owner_id=8, actual_owner_id=7).status == "unknown"
    assert adapt_m1_workflow_snapshot(snapshot, scheme_id="S-2", expected_owner_id=7, actual_owner_id=7).status == "unknown"


def test_member1_unavailable_decision_remains_unknown():
    snapshot = {
        "workflow_id": "wf-2",
        "scheme_ids": ["S-2"],
        "decision_relevance": {"schemes": [{"scheme_id": "S-2", "assessment": "unavailable", "review_required": True}]},
    }
    signal = adapt_m1_workflow_snapshot(snapshot, scheme_id="S-2", expected_owner_id=7, actual_owner_id=7)
    assert signal.unresolved_conflict is None
    assert signal.status == "unknown"


def test_proposed_contract_maps_clear_and_malformed_stays_unknown():
    signal = adapt_member1_response({"scheme_id": "S-1", "citizen_id": "7", "conflict_status": "clear"}, citizen_id="7", scheme_id="S-1")
    assert isinstance(signal, ConflictSignal)
    assert signal.unresolved_conflict is False
    malformed = adapt_member1_response({"scheme_id": "S-1", "citizen_id": "7"}, citizen_id="7", scheme_id="S-1")
    assert malformed.unresolved_conflict is None
