"""Synthetic API contract tests; no real citizen records or database writes."""

import pytest
import uuid
from io import BytesIO

from backend import app as backend
from agents.document_validation_agent import DocumentValidationAgent


class FakeSchemes:
    records = {
        "SCHEME_A": {
            "_id": "SCHEME_A", "scheme_name": "Farmer Support", "description": "Farm assistance",
            "benefits_text": "Input support", "eligibility_text": "For farmers",
            "documents_required_text": "Aadhaar Card required.", "application_steps_text": "Submit online",
            "category": "Agriculture", "state": "Any", "occupation": "farmer",
        },
        "SCHEME_B": {
            "_id": "SCHEME_B", "scheme_name": "Other Scheme", "description": "Other support",
            "benefits_text": "Other benefit", "eligibility_text": "Any person",
            "documents_required_text": "", "application_steps_text": "", "category": "Other",
        },
    }

    def find_one(self, query):
        return self.records.get(query.get("_id"))


class FakePolicy:
    def retrieve_policies(self, query, user_profile, top_k, system_trace):
        return [
            {"scheme_id": "SCHEME_A", "scheme_name": "Farmer Support", "similarity_score": 1.2, "rank": 1,
             "component_scores": {"relevance": {"score": .8, "raw_score": .64, "status": "measured"}, "profile_alignment": {"score": .3, "raw_score": .48, "status": "measured"}}},
            {"scheme_id": "SCHEME_B", "scheme_name": "Other Scheme", "similarity_score": .7, "rank": 2,
             "component_scores": {"relevance": {"score": .4, "raw_score": .32, "status": "measured"}, "profile_alignment": {"score": .2, "raw_score": .32, "status": "measured"}}},
        ]


class FakeEligibility:
    def validate_user_for_schemes(self, profile, schemes):
        return ([{**schemes[0], "scheme_id": "SCHEME_A"}], [{**schemes[1], "scheme_id": "SCHEME_B", "reason": "Profile mismatch"}])


@pytest.fixture
def api_client(monkeypatch, tmp_path):
    monkeypatch.setattr(backend, "initialize_agents", lambda: None)
    monkeypatch.setattr(backend, "policy_agent", FakePolicy())
    monkeypatch.setattr(backend, "elig_agent", FakeEligibility())
    monkeypatch.setattr(backend, "schemes_collection", FakeSchemes())
    monkeypatch.setattr(backend, "doc_agent", DocumentValidationAgent(llm=None))
    backend.app.config.update(TESTING=True, UPLOAD_FOLDER=str(tmp_path))
    with backend.app.app_context():
        backend.db.create_all()
    client = backend.app.test_client()
    registered = client.post("/api/auth/register", json={
        "name": "Synthetic reviewer", "age": 34, "gender": "Other", "state": "Tamil Nadu",
        "occupation": "Farmer", "monthly_income": 10000,
        "email": f"api-{uuid.uuid4()}@example.test", "password": "synthetic-test-password",
    })
    client.environ_base["HTTP_AUTHORIZATION"] = f"Bearer {registered.get_json()['access_token']}"
    return client


def test_search_api_preserves_legacy_fields_and_reports_unavailable_personal_readiness(api_client):
    response = api_client.post("/api/search-schemes", json={
        "query": "farmer assistance", "userProfile": {"user_id": "synthetic-citizen", "occupation": "farmer"}
    })
    assert response.status_code == 200
    data = response.get_json()
    assert {"top_schemes", "eligible_schemes", "rejected_schemes", "_system"} <= data.keys()
    assert data["completion_ranking_status"] == "awaiting_saved_pathways"
    assert data["completion_ranking"] == []
    item = data["eligible_schemes"][0]
    assert item["scheme_id"] == "SCHEME_A"
    assert item["similarity_score"] == 1.2
    assert set(item["component_scores"]) == {"relevance", "profile_alignment", "eligibility", "document_trust", "completion_readiness"}
    assert item["component_scores"]["eligibility"]["status"] == "eligible"
    assert item["component_scores"]["document_trust"]["score"] is None
    assert item["component_scores"]["completion_readiness"]["score"] is None


def test_client_supplied_identity_does_not_enable_personal_readiness(api_client):
    response = api_client.post("/api/search-schemes", json={"query": "farmer", "userProfile": {"user_id": "unverified"}})
    assert response.status_code == 200
    data = response.get_json()
    assert data["top_schemes"]
    assert data["completion_ranking_status"] == "awaiting_saved_pathways"
    assert data["completion_ranking"] == []


def test_unknown_eligibility_is_not_admitted_as_eligible(api_client, monkeypatch):
    class UnknownEligibility:
        def validate_user_for_schemes(self, profile, schemes):
            unknown = {
                **schemes[0],
                "scheme_id": "SCHEME_A",
                "unknown_fields": ["age"],
                "per_rule_results": [{"field": "age", "status": "UNKNOWN"}],
            }
            return [], [unknown]

    monkeypatch.setattr(backend, "elig_agent", UnknownEligibility())
    response = api_client.post("/api/search-schemes", json={"query": "farmer assistance", "userProfile": {}})

    assert response.status_code == 200
    data = response.get_json()
    assert data["eligible_schemes"] == []
    unknown = next(item for item in data["rejected_schemes"] if item["scheme_id"] == "SCHEME_A")
    assert unknown["component_scores"]["eligibility"]["status"] == "unknown"
    assert unknown["component_scores"]["eligibility"]["score"] is None


def test_saved_application_progress_feeds_readiness_ranking(api_client):
    profile = api_client.get("/api/auth/me").get_json()["profile"]
    with backend.app.app_context():
        version = backend.ApplicationPathwayVersion(
            user_id=profile["user_id"], scheme_id="SCHEME_A", version="approved-test-version",
            steps_json=[{"step_id": "step-1", "phase": "application_steps", "label": "Submit"},
                        {"step_id": "step-2", "phase": "post_application", "label": "Track"}],
        )
        backend.db.session.add(version)
        backend.db.session.flush()
        backend.db.session.add(backend.ApplicationStepProgress(
            pathway_version_id=version.id, user_id=profile["user_id"], scheme_id="SCHEME_A",
            step_id="step-1", status="completed",
        ))
        backend.db.session.commit()

    response = api_client.post("/api/search-schemes", json={"query": "farmer assistance"})
    assert response.status_code == 200
    data = response.get_json()
    scheme = data["eligible_schemes"][0]
    assert scheme["component_scores"]["completion_readiness"]["score"] == 0.5
    assert data["completion_ranking"][0]["scheme_id"] == "SCHEME_A"
    assert data["completion_ranking"][0]["burden"]["remaining_steps"] == 1
    assert data["readiness_recommendations"][0]["step_id"] == "step-2"


def test_required_documents_contract_includes_source_status_and_unknown(api_client):
    known = api_client.post("/api/get-required-documents", json={"scheme_id": "SCHEME_A"})
    assert known.status_code == 200
    assert known.get_json()["requirements_status"] == "known"
    assert known.get_json()["source"] == "mongodb.documents_required_text"
    assert "aadhaar_card_required" in known.get_json()["required_documents"]

    empty = api_client.post("/api/get-required-documents", json={"scheme_id": "SCHEME_B"})
    assert empty.get_json()["requirements_status"] == "unknown"
    assert empty.get_json()["required_documents"] == {}


def test_required_documents_api_handles_missing_and_unknown_scheme_ids(api_client):
    assert api_client.post("/api/get-required-documents", json={}).status_code == 400
    assert api_client.post("/api/get-required-documents", json={"scheme_id": "NO_SUCH_SCHEME"}).status_code == 404


def test_upload_initializes_rules_from_mongodb_text_and_rejects_unknown_scheme_before_saving(api_client, monkeypatch, tmp_path):
    observed = {}

    def fake_validate(scheme_id, document_type, payload, profile=None, citizen_id=None):
        observed.update({"scheme_id": scheme_id, "document_type": document_type, "citizen_id": citizen_id})
        return {"status": "PASS", "reason": None, "ocr_text": "synthetic", "extracted_keywords": [], "matched_keywords": [], "confidence": 1.0}

    monkeypatch.setattr(backend.doc_agent, "validate_single_document", fake_validate)
    response = api_client.post("/api/validate-document", data={
        "file": (BytesIO(b"synthetic upload bytes"), "document.jpg"),
        "scheme_id": "SCHEME_A", "document_type": "aadhaar_card_required", "citizen_id": "synthetic-citizen",
    }, content_type="multipart/form-data")
    assert response.status_code == 200
    assert observed["scheme_id"] == "SCHEME_A"
    assert observed["document_type"] == "aadhaar_card_required"
    assert observed["citizen_id"].isdigit()  # derived from the authenticated bearer principal
    assert "file_path" not in response.get_json()
    trust = response.get_json()["document_trust"]
    assert trust["status"] == "measured_heuristic"
    assert trust["authenticity_verified"] is False
    assert trust["ocr_confidence"] == 1.0
    assert backend.doc_agent.doc_rules["SCHEME_A"]["required_documents"]["aadhaar_card_required"]["source"] == "mongodb.documents_required_text"
    saved = api_client.get("/api/schemes/SCHEME_A/documents").get_json()["documents"]
    assert len(saved) == 1
    assert saved[0]["validation_status"] == "PASS"

    before = list(tmp_path.iterdir())
    missing = api_client.post("/api/validate-document", data={
        "file": (BytesIO(b"synthetic upload bytes"), "orphan.jpg"),
        "scheme_id": "NO_SUCH_SCHEME", "document_type": "aadhaar_card_required",
    }, content_type="multipart/form-data")
    assert missing.status_code == 404
    assert list(tmp_path.iterdir()) == before
