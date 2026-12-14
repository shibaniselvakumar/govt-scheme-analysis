import io
import os
import sys
import subprocess
from pathlib import Path
from types import SimpleNamespace
from types import ModuleType

import pytest
from sqlalchemy import event as sqlalchemy_event


sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
# The API tests replace agent initialization; avoid loading the optional local
# model binary during collection (the endpoints under test do not use it).
local_llm_stub = ModuleType("llm.local_llm")
local_llm_stub.LocalLLM = object
sys.modules.setdefault("llm.local_llm", local_llm_stub)
from backend import app as backend_app  # noqa: E402
from agents.adaptive_orchestrator import AdaptiveEvidenceOrchestrator  # noqa: E402


class FakeCollection:
    def __init__(self, schemes):
        self.schemes = schemes

    def find_one(self, query):
        requested = str(query.get("_id", ""))
        return self.schemes.get(requested)


class FakeEligibilityAgent:
    def __init__(self):
        self.calls = []
        self.precomputed_rules = {}

    def validate_user_for_schemes(self, profile, schemes):
        ids = [item["scheme_id"] for item in schemes]
        self.calls.append((profile.copy(), ids))
        return ([{"scheme_id": item, "final_decision": "ELIGIBLE"} for item in ids], [])


class FakeDocumentAgent:
    def __init__(self, observations, ocr_text="Age: 29"):
        self.doc_rules = {"SCHEME-A": {"required_documents": {"income_certificate": {"mandatory": True}}}}
        self.observations = observations
        self.ocr_text = ocr_text
        self.calls = 0

    def get_required_documents(self, scheme_id, raw_documents_text=""):
        return self.doc_rules.get(scheme_id, {}).get("required_documents", {})

    def validate_single_document(self, scheme_id, document_type, payload, profile=None, citizen_id=None):
        self.calls += 1
        return {
            "status": "PASS", "reason": "Document recognized", "ocr_text": self.ocr_text,
            "extracted_keywords": ["age", "29"], "matched_keywords": ["income"], "confidence": 0.9,
            "extracted_evidence": [dict(item, timestamp=f"2025-01-0{self.calls}T00:00:00Z") for item in self.observations],
            "reconciliation": {},
        }

    def get_document_validation_status(self, scheme_id, citizen_id=None):
        return {"document_validation_matrix": {}, "final_document_status": "COMPLETE"}


@pytest.fixture
def client(tmp_path):
    app = backend_app.app
    upload_folder = tmp_path / "uploads"
    upload_folder.mkdir(parents=True, exist_ok=True)
    app.config.update(TESTING=True, UPLOAD_FOLDER=str(upload_folder))
    old_controller = backend_app.workflow_controller
    old_elig = backend_app.elig_agent
    old_docs = backend_app.doc_agent
    old_schemes = backend_app.schemes_collection
    old_initializer = backend_app.initialize_agents
    old_ready = backend_app.M1_TABLES_READY
    with app.app_context():
        engine = backend_app.db.engine
        if engine.dialect.name == "sqlite" and not getattr(engine, "_m1_fk_listener_installed", False):
            def enable_sqlite_foreign_keys(connection, _record):
                cursor = connection.cursor()
                cursor.execute("PRAGMA foreign_keys=ON")
                cursor.close()
            sqlalchemy_event.listen(engine, "connect", enable_sqlite_foreign_keys)
            engine._m1_fk_listener_installed = True
        backend_app.M1_TABLES_READY = False
        backend_app.db.drop_all()
        backend_app.db.create_all()
        user = backend_app.User(name="Asha", age=30, gender="Female", state="Tamil Nadu", occupation="Farmer", monthly_income=10000)
        backend_app.db.session.add(user)
        backend_app.db.session.commit()
        user_id = user.id
        token = backend_app.issue_citizen_session(user)
        rules = {"logic": "AND", "rules": [{"field": "age", "op": "gte", "value": 30, "required": True}]}
        backend_app.schemes_collection = FakeCollection({"SCHEME-A": {"_id": "SCHEME-A", "scheme_name": "Age Support", "canonical_rules": rules}})
        backend_app.elig_agent = FakeEligibilityAgent()
        backend_app.doc_agent = FakeDocumentAgent([{
            "attribute": "age", "original_value": "29", "normalized_value": 29,
            "extraction_status": "confirmed", "source": {"kind": "document_ocr", "file_path": "fixture.png"},
            "timestamp": "2025-01-01T00:00:00Z", "confidence": 0.9,
        }])
        backend_app.workflow_controller = AdaptiveEvidenceOrchestrator(backend_app.elig_agent)
        backend_app.initialize_agents = lambda: None
    test_client = app.test_client()
    test_client.environ_base["HTTP_AUTHORIZATION"] = f"Bearer {token}"
    yield test_client, user_id
    with app.app_context():
        backend_app.db.session.remove()
        backend_app.db.drop_all()
    backend_app.workflow_controller = old_controller
    backend_app.elig_agent = old_elig
    backend_app.doc_agent = old_docs
    backend_app.schemes_collection = old_schemes
    backend_app.initialize_agents = old_initializer
    backend_app.M1_TABLES_READY = old_ready


def create_workflow(test_client, user_id, scheme_id="SCHEME-A"):
    response = test_client.post("/api/evidence/workflows", json={"user_id": user_id, "scheme_ids": [scheme_id]})
    assert response.status_code == 201
    return response.get_json()["workflow_id"]


def assert_retrievable_in_fresh_process(workflow_id, user_id, expected_history_items, token):
    script = r"""
import sys
from types import ModuleType
stub = ModuleType('llm.local_llm')
stub.LocalLLM = object
sys.modules.setdefault('llm.local_llm', stub)
from agents.adaptive_orchestrator import AdaptiveEvidenceOrchestrator
from backend import app as backend_app
backend_app.workflow_controller = AdaptiveEvidenceOrchestrator()
response = backend_app.app.test_client().get(sys.argv[1], headers={'Authorization': 'Bearer ' + sys.argv[4]})
assert response.status_code == 200, response.get_data(as_text=True)
workflow = response.get_json()['workflow']
assert workflow['workflow_id'] == sys.argv[2]
assert len(workflow['evidence_history']) >= int(sys.argv[3])
assert workflow['original_profile']['age'] == 30
print('fresh-process workflow restore passed')
"""
    result = subprocess.run(
        [sys.executable, "-c", script, f"/api/evidence/workflows/{workflow_id}?user_id={user_id}", workflow_id, str(expected_history_items), token],
        cwd=str(Path(__file__).resolve().parents[1]),
        env=os.environ.copy(), capture_output=True, text=True, timeout=60,
    )
    assert result.returncode == 0, result.stdout + result.stderr


def test_workflow_create_retrieve_owner_check_and_restart(client):
    test_client, user_id = client
    assert test_client.get(f"/api/users/{user_id}/evidence-workflows").get_json()["workflows"] == []
    workflow_id = create_workflow(test_client, user_id)
    first = test_client.get(f"/api/evidence/workflows/{workflow_id}?user_id={user_id}")
    assert first.status_code == 200
    assert first.get_json()["workflow"]["original_profile"]["age"] == 30

    # A new controller instance simulates a backend process restart.
    backend_app.workflow_controller = AdaptiveEvidenceOrchestrator(backend_app.elig_agent)
    restored = test_client.get(f"/api/evidence/workflows/{workflow_id}?user_id={user_id}")
    assert restored.status_code == 200
    assert restored.get_json()["workflow"]["workflow_id"] == workflow_id
    # Request-supplied IDs are ignored; the bearer principal is authoritative.
    assert test_client.get(f"/api/evidence/workflows/{workflow_id}?user_id=99999").status_code == 200
    assert test_client.get(f"/api/users/{user_id}/evidence-workflows").status_code == 200
    assert_retrievable_in_fresh_process(workflow_id, user_id, 1, test_client.environ_base["HTTP_AUTHORIZATION"].removeprefix("Bearer "))


def test_parent_is_flushed_before_initial_event_and_retries_do_not_duplicate(client, monkeypatch):
    test_client, user_id = client
    original_append = backend_app.append_evidence_event
    observed_parent_ids = []

    def verify_parent_exists(workflow_id, event_user_id, event):
        parent = backend_app.EvidenceWorkflow.query.filter_by(workflow_id=workflow_id).one_or_none()
        assert parent is not None
        assert parent.user_id == event_user_id
        observed_parent_ids.append(workflow_id)
        original_append(workflow_id, event_user_id, event)

    monkeypatch.setattr(backend_app, "append_evidence_event", verify_parent_exists)
    first = test_client.post("/api/evidence/workflows", json={"user_id": user_id, "scheme_ids": ["SCHEME-A"]})
    assert first.status_code == 201, first.get_json()
    workflow_id = first.get_json()["workflow_id"]
    assert observed_parent_ids == [workflow_id]

    with backend_app.app.app_context():
        parent = backend_app.EvidenceWorkflow.query.filter_by(workflow_id=workflow_id).one()
        events = backend_app.EvidenceEvent.query.filter_by(workflow_id=workflow_id).all()
        assert len(events) == 1
        assert events[0].workflow_id == parent.workflow_id
        assert events[0].event_json["kind"] == "profile_snapshot"
        assert events[0].event_json["profile"]["age"] == 30

    retry = test_client.post("/api/evidence/workflows", json={"user_id": user_id, "scheme_ids": ["SCHEME-A"]})
    assert retry.status_code == 200
    assert retry.get_json()["workflow_id"] == workflow_id
    with backend_app.app.app_context():
        assert backend_app.EvidenceWorkflow.query.filter_by(user_id=user_id).count() == 1
        assert backend_app.EvidenceEvent.query.filter_by(workflow_id=workflow_id, event_type="profile_snapshot").count() == 1


def test_create_restores_legacy_workflow_without_parent_workflow_id(client):
    test_client, user_id = client
    workflow_id = create_workflow(test_client, user_id)
    with backend_app.app.app_context():
        row = backend_app.EvidenceWorkflow.query.filter_by(workflow_id=workflow_id).one()
        legacy_state = dict(row.state_json)
        legacy_state.pop("parent_workflow_id", None)
        row.state_json = legacy_state
        backend_app.db.session.commit()

    retry = test_client.post("/api/evidence/workflows", json={"user_id": user_id, "scheme_ids": ["SCHEME-A"]})

    assert retry.status_code == 200, retry.get_data(as_text=True)
    assert retry.get_json()["workflow_id"] == workflow_id
    assert retry.get_json()["workflow"]["parent_workflow_id"] is None
    with backend_app.app.app_context():
        assert backend_app.EvidenceWorkflow.query.filter_by(user_id=user_id).count() == 1
        assert backend_app.EvidenceEvent.query.filter_by(workflow_id=workflow_id, event_type="profile_snapshot").count() == 1


def test_initial_event_failure_rolls_back_parent_workflow(client, monkeypatch):
    test_client, user_id = client
    parent_seen = []

    def fail_event_insertion(workflow_id, _user_id, _event):
        parent_seen.append(backend_app.EvidenceWorkflow.query.filter_by(workflow_id=workflow_id).one_or_none() is not None)
        raise RuntimeError("injected initial event failure")

    monkeypatch.setattr(backend_app, "append_evidence_event", fail_event_insertion)
    response = test_client.post("/api/evidence/workflows", json={"user_id": user_id, "scheme_ids": ["SCHEME-A"]})
    assert response.status_code == 500
    assert parent_seen == [True]
    with backend_app.app.app_context():
        assert backend_app.EvidenceWorkflow.query.filter_by(user_id=user_id).count() == 0
        assert backend_app.EvidenceEvent.query.filter_by(user_id=user_id).count() == 0


def test_upload_keeps_old_validation_fields_and_persists_append_only_evidence(client):
    test_client, user_id = client
    workflow_id = create_workflow(test_client, user_id)
    for _ in range(2):
        response = test_client.post(
            "/api/validate-document",
            data={"file": (io.BytesIO(b"fixture"), "proof.png"), "scheme_id": "SCHEME-A", "document_type": "income_certificate", "workflow_id": workflow_id, "user_id": str(user_id)},
            content_type="multipart/form-data",
        )
        assert response.status_code == 200, response.get_json()
        body = response.get_json()
        for key in ("status", "reason", "file_type", "file_size", "document_type", "scheme_id", "validation_matrix", "ocr_text", "matching_keywords", "processing_timestamp", "validation_details"):
            assert key in body
        assert "file_path" not in body
        assert body["workflow"]["action"]["action"] == "request_clarification"

    history = test_client.get(f"/api/evidence/workflows/{workflow_id}?user_id={user_id}").get_json()["workflow"]["evidence_history"]
    observations = [item for item in history if item.get("kind") == "document_observation"]
    extracted = [item for item in history if item.get("attribute") == "age"]
    assert len(observations) == 2
    assert len(extracted) == 2
    assert all("file_path" not in item.get("source", {}) for item in observations)
    assert all(item.get("source", {}).get("storage_key") for item in observations)
    assert history[0]["kind"] == "profile_snapshot"
    assert_retrievable_in_fresh_process(workflow_id, user_id, len(history), test_client.environ_base["HTTP_AUTHORIZATION"].removeprefix("Bearer "))


def test_valid_income_certificate_extracts_and_persists_attributes_without_overwriting_profile(client):
    test_client, user_id = client
    workflow_id = create_workflow(test_client, user_id)
    backend_app.doc_agent = FakeDocumentAgent([], "Income Certificate\nApplicant Annual Income: Rs. 2,40,000")
    response = test_client.post(
        "/api/validate-document",
        data={"file": (io.BytesIO(b"fixture"), "income.png"), "scheme_id": "SCHEME-A", "document_type": "income_certificate", "workflow_id": workflow_id, "user_id": str(user_id)},
        content_type="multipart/form-data",
    )
    assert response.status_code == 200, response.get_json()
    body = response.get_json()
    assert body["status"] == "valid"  # document-type validation remains separate
    income_evidence = [item for item in body["extracted_evidence"] if item["attribute"] == "income"]
    assert len(income_evidence) == 1
    assert income_evidence[0]["original_value"] == "2,40,000"
    assert income_evidence[0]["normalized_value"] == 240000
    assert income_evidence[0]["unit"] == "annual"
    assert income_evidence[0]["source"]["document_type"] == "income_certificate"
    assert income_evidence[0]["source"]["storage_key"]
    assert "file_path" not in income_evidence[0]["source"]
    income_result = next(item for item in body["reconciliation"]["attributes"] if item["attribute"] == "income")
    assert income_result["status"] == "conflicting"
    assert income_result["document_evidence"]["original_value"] == "2,40,000"
    assert body["workflow"]["extracted_evidence"] == body["extracted_evidence"]

    persisted = test_client.get(f"/api/evidence/workflows/{workflow_id}?user_id={user_id}").get_json()["workflow"]
    income_history = [item for item in persisted["evidence_history"] if item.get("attribute") == "income"]
    assert len(income_history) == 1
    assert income_history[0]["normalized_value"] == 240000
    assert persisted["original_profile"]["monthly_income"] == 10000
    assert persisted["current_profile"]["monthly_income"] == 10000


def test_sample_certificate_ocr_observations_reach_upload_response_and_workflow_history(client):
    test_client, user_id = client
    workflow_id = create_workflow(test_client, user_id)
    ocr_text = (Path(__file__).parent / "fixtures" / "sample_income_certificate_ocr.txt").read_text(encoding="utf-8")
    backend_app.doc_agent = FakeDocumentAgent([], ocr_text)
    response = test_client.post(
        "/api/validate-document",
        data={"file": (io.BytesIO(b"fixture"), "income.png"), "scheme_id": "SCHEME-A", "document_type": "income_certificate", "workflow_id": workflow_id, "user_id": str(user_id)},
        content_type="multipart/form-data",
    )
    assert response.status_code == 200
    body = response.get_json()
    assert body["status"] == "valid"
    assert body["ocr_text_full"] == ocr_text
    assert len(body["extracted_evidence"]) == 9
    assert body["workflow"]["extracted_evidence"] == body["extracted_evidence"]

    persisted = test_client.get(f"/api/evidence/workflows/{workflow_id}?user_id={user_id}").get_json()["workflow"]
    income_history = [item for item in persisted["evidence_history"] if item.get("attribute") == "income"]
    assert len(income_history) == 9
    upload_events = [item for item in persisted["evidence_history"] if item.get("kind") == "document_observation"]
    assert len(upload_events) == 1
    assert upload_events[0]["ocr_text"] == ocr_text
    assert len(upload_events[0]["extracted_values"]) == 9
    assert persisted["original_profile"]["monthly_income"] == 10000
    assert persisted["current_profile"]["monthly_income"] == 10000


def test_valid_document_without_extractable_attributes_remains_valid_but_records_empty_observation(client):
    test_client, user_id = client
    workflow_id = create_workflow(test_client, user_id)
    backend_app.doc_agent = FakeDocumentAgent([], "Income Certificate issued to Asha")
    response = test_client.post(
        "/api/validate-document",
        data={"file": (io.BytesIO(b"fixture"), "income.png"), "scheme_id": "SCHEME-A", "document_type": "income_certificate", "workflow_id": workflow_id, "user_id": str(user_id)},
        content_type="multipart/form-data",
    )
    assert response.status_code == 200
    body = response.get_json()
    assert body["status"] == "valid"
    assert body["extracted_evidence"] == []
    assert body["workflow"]["extracted_evidence"] == []
    income = next(item for item in body["reconciliation"]["attributes"] if item["attribute"] == "income")
    assert income["document_evidence"] is None
    assert income["status"] == "missing"

    persisted = test_client.get(f"/api/evidence/workflows/{workflow_id}?user_id={user_id}").get_json()["workflow"]
    uploads = [item for item in persisted["evidence_history"] if item.get("kind") == "document_observation"]
    assert len(uploads) == 1
    assert uploads[0]["extracted_values"] == []
    assert persisted["original_profile"]["monthly_income"] == 10000


def test_unknown_decision_relevance_is_preserved_without_blocking_workflow(client):
    test_client, user_id = client
    backend_app.schemes_collection = FakeCollection({"SCHEME-A": {
        "_id": "SCHEME-A", "scheme_name": "Rules unavailable",
        "canonical_rules": {"logic": "AND", "rules": []},
    }})
    workflow_id = create_workflow(test_client, user_id)
    backend_app.doc_agent = FakeDocumentAgent([], "Applicant Annual Income: 240000")
    response = test_client.post(
        "/api/validate-document",
        data={"file": (io.BytesIO(b"fixture"), "income.png"), "scheme_id": "SCHEME-A", "document_type": "income_certificate", "workflow_id": workflow_id, "user_id": str(user_id)},
        content_type="multipart/form-data",
    )
    assert response.status_code == 200
    body = response.get_json()
    income = next(item for item in body["reconciliation"]["attributes"] if item["attribute"] == "income")
    assert income["status"] == "conflicting"
    relevance = body["decision_relevance"]["schemes"][0]
    assert relevance["assessment"] == "unavailable"
    assert relevance["review_required"] is True
    assert body["workflow"]["action"]["action"] == "continue"
    assert body["workflow"]["status"] != "escalated"


def test_extracted_conflict_keeps_relevance_unknown_without_structured_rules(client):
    test_client, user_id = client
    backend_app.schemes_collection = FakeCollection({"SCHEME-A": {
        "_id": "SCHEME-A", "scheme_name": "Unstructured Scheme",
        "canonical_rules": {"logic": "AND", "rules": []},
    }})
    workflow_id = create_workflow(test_client, user_id)
    backend_app.doc_agent = FakeDocumentAgent([], "Applicant Annual Income: 240000")
    response = test_client.post(
        "/api/validate-document",
        data={"file": (io.BytesIO(b"fixture"), "income.png"), "scheme_id": "SCHEME-A", "document_type": "income_certificate", "workflow_id": workflow_id, "user_id": str(user_id)},
        content_type="multipart/form-data",
    )
    assert response.status_code == 200
    body = response.get_json()
    assert body["reconciliation"]["attributes"][0]["status"] == "conflicting"
    assessment = body["decision_relevance"]["schemes"][0]
    assert assessment["assessment"] == "unavailable"
    assert assessment["review_required"] is True
    assert body["workflow"]["action"]["action"] == "continue"


def test_confirmation_after_conflicting_ocr_continues_to_reevaluation(client):
    test_client, user_id = client
    workflow_id = create_workflow(test_client, user_id)
    test_client.post(
        "/api/validate-document",
        data={"file": (io.BytesIO(b"fixture"), "proof.png"), "scheme_id": "SCHEME-A", "document_type": "income_certificate", "workflow_id": workflow_id, "user_id": str(user_id)},
        content_type="multipart/form-data",
    )
    response = test_client.post(
        f"/api/evidence/workflows/{workflow_id}/clarifications",
        json={"user_id": user_id, "responses": {"age": 30}},
    )
    assert response.status_code == 200
    workflow = response.get_json()["workflow"]
    assert workflow["action"]["action"] == "continue"
    assert workflow["status"] == "complete"
    assert workflow["reevaluation"]["unresolved_schemes"] == []
    assert backend_app.elig_agent.calls[-1][0]["age"] == 30
    assert workflow["original_profile"]["age"] == 30
    assert workflow["current_profile"]["age"] == 30


def test_uploaded_mismatch_requests_clarification_even_when_outcome_is_unchanged(client):
    test_client, user_id = client
    backend_app.schemes_collection = FakeCollection({"SCHEME-A": {
        "_id": "SCHEME-A", "scheme_name": "Loose age rule",
        "canonical_rules": {"logic": "AND", "rules": [
            {"field": "age", "op": "gte", "value": 18, "required": True},
        ]},
    }})
    workflow_id = create_workflow(test_client, user_id)
    response = test_client.post(
        "/api/validate-document",
        data={"file": (io.BytesIO(b"fixture"), "proof.png"), "scheme_id": "SCHEME-A", "document_type": "income_certificate", "workflow_id": workflow_id, "user_id": str(user_id)},
        content_type="multipart/form-data",
    )
    assert response.status_code == 200, response.get_json()
    body = response.get_json()
    age = next(item for item in body["reconciliation"]["attributes"] if item["attribute"] == "age")
    # A one-year difference is classified as benign, but it is still a mismatch
    # on a field the scheme uses and therefore needs confirmation.
    assert age["status"] == "benign"
    assert body["decision_relevance"]["schemes"][0]["assessment"] == "not_relevant"
    assert body["workflow"]["action"]["action"] == "request_clarification"
    assert body["workflow"]["action"]["attributes"] == ["age"]
    assert body["workflow"]["status"] == "awaiting_input"

    clarified = test_client.post(
        f"/api/evidence/workflows/{workflow_id}/clarifications",
        json={"user_id": user_id, "responses": {"age": 29}},
    )
    assert clarified.status_code == 200, clarified.get_json()
    workflow = clarified.get_json()["workflow"]
    assert workflow["action"]["action"] == "continue"
    assert workflow["status"] == "complete"
    assert workflow["current_profile"]["age"] == 29


def test_dob_only_document_matching_profile_continues_without_clarification(client):
    from datetime import date

    test_client, user_id = client
    dob = date(date.today().year - 30, 1, 1)
    dob_text = dob.strftime("%d/%m/%Y")
    workflow_id = create_workflow(test_client, user_id)
    backend_app.doc_agent = FakeDocumentAgent([{
        "attribute": "dob", "original_value": dob_text, "normalized_value": dob.isoformat(),
        "extraction_status": "confirmed", "source": {"kind": "document_ocr", "file_path": "dob.png"},
        "confidence": 0.92,
    }], f"Date of Birth: {dob_text}")
    response = test_client.post(
        "/api/validate-document",
        data={"file": (io.BytesIO(b"fixture"), "dob.png"), "scheme_id": "SCHEME-A", "document_type": "income_certificate", "workflow_id": workflow_id, "user_id": str(user_id)},
        content_type="multipart/form-data",
    )
    assert response.status_code == 200, response.get_json()
    body = response.get_json()
    age = next(item for item in body["reconciliation"]["attributes"] if item["attribute"] == "age")
    assert age["status"] == "consistent"
    assert age["document_evidence"]["derived_from"] == "dob"
    assert body["workflow"]["action"]["action"] == "continue"
    assert body["workflow"]["status"] != "escalated"


def test_age_and_income_confirmation_resolve_in_one_round(client):
    test_client, user_id = client
    backend_app.schemes_collection = FakeCollection({
        "SCHEME-A": {
            "_id": "SCHEME-A", "scheme_name": "Age support",
            "canonical_rules": {"logic": "AND", "rules": [
                {"field": "age", "op": "gte", "value": 30, "required": True},
            ]},
        },
        "SCHEME-B": {
            "_id": "SCHEME-B", "scheme_name": "Income support",
            "canonical_rules": {"logic": "AND", "rules": [
                {"field": "annual_income", "op": "lte", "value": 300000, "required": True},
            ]},
        },
    })
    response = test_client.post(
        "/api/evidence/workflows",
        json={"user_id": user_id, "scheme_ids": ["SCHEME-A", "SCHEME-B"]},
    )
    assert response.status_code == 201, response.get_json()
    workflow_id = response.get_json()["workflow_id"]
    backend_app.doc_agent = FakeDocumentAgent([
        {
            "attribute": "age", "original_value": "29", "normalized_value": 29,
            "extraction_status": "confirmed", "source": {"kind": "document_ocr", "file_path": "proof.png"},
            "confidence": 0.9,
        },
        {
            "attribute": "income", "original_value": "30,000", "normalized_value": 360000,
            "unit": "annual", "income_scope": "applicant_personal", "temporal_scope": "not_stated",
            "extraction_status": "confirmed", "source": {"kind": "document_ocr", "file_path": "proof.png"},
            "confidence": 0.9,
        },
    ])
    response = test_client.post(
        "/api/validate-document",
        data={"file": (io.BytesIO(b"fixture"), "proof.png"), "scheme_id": "SCHEME-A", "document_type": "income_certificate", "workflow_id": workflow_id, "user_id": str(user_id)},
        content_type="multipart/form-data",
    )
    assert response.status_code == 200, response.get_json()
    body = response.get_json()
    assert body["workflow"]["action"]["action"] == "request_clarification"
    assert body["workflow"]["action"]["attributes"] == ["age", "income"]

    response = test_client.post(
        f"/api/evidence/workflows/{workflow_id}/clarifications",
        json={"user_id": user_id, "responses": {"age": 30, "income": 10000}},
    )
    assert response.status_code == 200, response.get_json()
    workflow = response.get_json()["workflow"]
    assert workflow["action"]["action"] == "continue"
    assert workflow["status"] == "complete"
    assert workflow["reevaluation"]["unresolved_schemes"] == []
    assert workflow["current_profile"]["age"] == 30
    assert workflow["current_profile"]["monthly_income"] == 10000


def test_missing_dob_request_accepts_evidence_and_reruns_only_target(client):
    test_client, user_id = client
    # DOB is intentionally absent from the original profile but required by the scheme rule.
    backend_app.schemes_collection = FakeCollection({"SCHEME-A": {
        "_id": "SCHEME-A", "scheme_name": "DOB Support",
        "canonical_rules": {"logic": "AND", "rules": [{"field": "dob", "op": "eq", "value": "1990-01-01", "required": True}]},
    }})
    response = test_client.post("/api/evidence/workflows", json={"user_id": user_id, "scheme_ids": ["SCHEME-A"]})
    assert response.status_code == 201
    workflow_id = response.get_json()["workflow_id"]
    assert response.get_json()["workflow"]["action"]["action"] == "request_missing_information"
    response = test_client.post(
        f"/api/evidence/workflows/{workflow_id}/missing-information",
        json={"user_id": user_id, "responses": {"dob": "1990-01-01"}},
    )
    assert response.status_code == 200
    workflow = response.get_json()["workflow"]
    assert workflow["last_action"] == "selective_reevaluation"
    assert workflow["reevaluated_scheme_ids"] == ["SCHEME-A"]
    assert backend_app.elig_agent.calls[-1][1] == ["SCHEME-A"]
    assert workflow["original_profile"].get("dob") is None
    assert workflow["current_profile"]["dob"] == "1990-01-01"
    persisted = test_client.get(f"/api/evidence/workflows/{workflow_id}?user_id={user_id}").get_json()["workflow"]
    clarification_events = [item for item in persisted["evidence_history"] if item.get("kind") == "clarification_submission"]
    assert len(clarification_events) == 1
    assert clarification_events[0]["accepted_values"][0]["original_value"] == "1990-01-01"
    assert len([item for item in persisted["evidence_history"] if item.get("kind") == "selective_reevaluation"]) == 1


def test_invalid_payloads_and_unknown_workflow_are_rejected(client):
    test_client, user_id = client
    assert test_client.post("/api/evidence/workflows", json={"user_id": user_id, "scheme_ids": []}).status_code == 400
    assert test_client.post("/api/evidence/workflows", json={"user_id": 99999, "scheme_ids": ["SCHEME-A"]}).status_code == 201
    assert test_client.get("/api/evidence/workflows/no-such-workflow").status_code == 404
