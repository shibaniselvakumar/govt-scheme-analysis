# tests/test_citizen_isolation.py
"""
Regression tests for the citizen-isolation bug fixed in
DocumentValidationAgent.user_documents (previously keyed by scheme_id only,
now keyed by (citizen_id, scheme_id)).

Uses SCHEME_0001 from precomputed_documents.json (real project data) as the
test fixture — it has 8 required documents, enough to test two distinct
documents without collision.
"""

import threading

from agents.application_burden import (
    compute_application_burden,
    required_documents_from_agent,
    submitted_keys_from_agent,
)
from agents.document_validation_agent import DocumentValidationAgent

SCHEME_ID = "SCHEME_0001"
SOURCE_TEXT = "Aadhaar Card required, Income Certificate required, Ration Card required, Bank Passbook required"


def _new_agent() -> DocumentValidationAgent:
    return DocumentValidationAgent(llm=None)


def test_citizen_a_upload_is_isolated_from_citizen_b():
    """Test A + Test B: Citizen B must never inherit Citizen A's submitted document."""
    doc_agent = _new_agent()
    required_docs = required_documents_from_agent(doc_agent, SCHEME_ID, SOURCE_TEXT)
    doc_key = next(iter(required_docs))

    doc_agent.validate_single_document(SCHEME_ID, doc_key, {"value": "dummy-value"}, citizen_id="citizen_a")

    submitted_a = submitted_keys_from_agent(doc_agent, SCHEME_ID, "citizen_a")
    submitted_b = submitted_keys_from_agent(doc_agent, SCHEME_ID, "citizen_b")

    assert doc_key in submitted_a
    assert doc_key not in submitted_b

    scheme = {"scheme_id": SCHEME_ID}
    burden_a = compute_application_burden(scheme, required_docs, submitted_a)
    burden_b = compute_application_burden(scheme, required_docs, submitted_b)

    assert burden_a.missing_mandatory_documents < burden_b.missing_mandatory_documents


def test_anonymous_callers_without_citizen_id_still_share_state():
    """
    Known, documented limitation: isolation requires a real citizen_id. Two
    callers that both omit citizen_id (citizen_id=None) are NOT isolated from
    each other — this is the architecture gap described in Phase 1, not a bug
    this fix claims to solve.
    """
    doc_agent = _new_agent()
    required_docs = required_documents_from_agent(doc_agent, SCHEME_ID, SOURCE_TEXT)
    doc_key = next(iter(required_docs))

    doc_agent.validate_single_document(SCHEME_ID, doc_key, {"value": "dummy-value"})  # no citizen_id

    assert doc_key in submitted_keys_from_agent(doc_agent, SCHEME_ID)  # also no citizen_id


def test_documents_do_not_survive_a_simulated_restart():
    """Test C: in-memory state is lost when the process restarts — document, don't fake persistence."""
    doc_agent = _new_agent()
    required_docs = required_documents_from_agent(doc_agent, SCHEME_ID, SOURCE_TEXT)
    doc_key = next(iter(required_docs))
    doc_agent.validate_single_document(SCHEME_ID, doc_key, {"value": "dummy-value"}, citizen_id="citizen_a")
    assert doc_key in submitted_keys_from_agent(doc_agent, SCHEME_ID, "citizen_a")

    restarted_agent = _new_agent()  # simulates a fresh process after a server restart
    assert submitted_keys_from_agent(restarted_agent, SCHEME_ID, "citizen_a") == set()


def test_concurrent_uploads_for_different_citizens_stay_isolated():
    """Test D: concurrent requests for different citizens must not corrupt each other's state."""
    doc_agent = _new_agent()
    required_docs = required_documents_from_agent(doc_agent, SCHEME_ID, SOURCE_TEXT)
    doc_keys = list(required_docs)
    assert len(doc_keys) >= 2, "fixture scheme needs >= 2 required documents for this test"

    def upload(citizen_id, doc_key):
        doc_agent.validate_single_document(SCHEME_ID, doc_key, {"value": "dummy-value"}, citizen_id=citizen_id)

    t1 = threading.Thread(target=upload, args=("citizen_a", doc_keys[0]))
    t2 = threading.Thread(target=upload, args=("citizen_b", doc_keys[1]))
    t1.start()
    t2.start()
    t1.join()
    t2.join()

    submitted_a = submitted_keys_from_agent(doc_agent, SCHEME_ID, "citizen_a")
    submitted_b = submitted_keys_from_agent(doc_agent, SCHEME_ID, "citizen_b")

    assert doc_keys[0] in submitted_a and doc_keys[0] not in submitted_b
    assert doc_keys[1] in submitted_b and doc_keys[1] not in submitted_a


def test_required_document_rules_are_still_shared_across_citizens():
    """doc_rules (static scheme metadata) is intentionally NOT citizen-scoped — only submissions are."""
    doc_agent = _new_agent()
    docs_for_citizen_a = required_documents_from_agent(doc_agent, SCHEME_ID, SOURCE_TEXT)
    docs_for_citizen_b = required_documents_from_agent(doc_agent, SCHEME_ID, SOURCE_TEXT)
    assert docs_for_citizen_a == docs_for_citizen_b


def test_failed_validation_is_not_treated_as_a_valid_submission():
    """Scenario 3: a rejected/invalid document must not count as present in burden calculations."""
    doc_agent = _new_agent()
    required_docs = required_documents_from_agent(doc_agent, SCHEME_ID, SOURCE_TEXT)
    doc_key = next(iter(required_docs))

    # file_path pointing nowhere -> validate_document_format returns FAIL deterministically
    result = doc_agent.validate_single_document(SCHEME_ID, doc_key, {"file_path": "/tmp/does_not_exist.jpg"}, citizen_id="citizen_a")
    assert result["status"] == "FAIL"

    assert doc_key not in submitted_keys_from_agent(doc_agent, SCHEME_ID, "citizen_a")
