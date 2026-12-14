"""Authentication and owner-isolation checks for citizen data endpoints."""

import pytest

from backend import app as backend


@pytest.fixture
def citizen_client():
    backend.app.config.update(TESTING=True)
    backend.M1_TABLES_READY = False
    with backend.app.app_context():
        backend.db.drop_all()
        backend.db.create_all()
    client = backend.app.test_client()
    yield client
    with backend.app.app_context():
        backend.db.session.remove()
        backend.db.drop_all()
    backend.M1_TABLES_READY = False


def register(client, email, password="correct horse battery staple"):
    return client.post("/api/auth/register", json={
        "name": "Asha", "age": 32, "gender": "Female", "state": "Tamil Nadu",
        "occupation": "Farmer", "monthly_income": 12000,
        "email": email, "password": password,
    })


def bearer(token):
    return {"Authorization": f"Bearer {token}"}


def test_register_login_and_logout_use_hashed_passwords(citizen_client):
    registered = register(citizen_client, "asha@example.test")
    assert registered.status_code == 201
    data = registered.get_json()
    assert data["access_token"] and data["profile"]["user_id"]
    with backend.app.app_context():
        credential = backend.CitizenCredential.query.filter_by(email="asha@example.test").one()
        assert credential.password_hash != "correct horse battery staple"
        assert "scrypt" in credential.password_hash
    assert citizen_client.get("/api/auth/me", headers=bearer(data["access_token"])).status_code == 200
    logged_in = citizen_client.post("/api/auth/login", json={"email": "asha@example.test", "password": "correct horse battery staple"})
    assert logged_in.status_code == 200
    assert citizen_client.post("/api/auth/logout", headers=bearer(logged_in.get_json()["access_token"])).status_code == 200
    assert citizen_client.get("/api/auth/me", headers=bearer(logged_in.get_json()["access_token"])).status_code == 401


def test_citizen_endpoints_reject_missing_or_invalid_bearer(citizen_client):
    assert citizen_client.get("/api/auth/me").status_code == 401
    assert citizen_client.get("/api/schemes/S1/application-progress").status_code == 401
    assert register(citizen_client, "bad@example.test", password="short").status_code == 400
    with backend.app.app_context():
        fks = backend.ApplicationStepProgress.__table__.foreign_key_constraints
        assert any(fk.name == "fk_progress_owned_pathway_version" for fk in fks)


def test_progress_reads_and_writes_are_bound_to_authenticated_owner(citizen_client):
    first = register(citizen_client, "first@example.test").get_json()
    second = register(citizen_client, "second@example.test").get_json()
    with backend.app.app_context():
        user_id = first["profile"]["user_id"]
        version = backend.ApplicationPathwayVersion(
            user_id=user_id, scheme_id="SCHEME-A", version="v1",
            steps_json=[{"step_id": "step-a", "phase": "application_steps", "label": "Submit the form"}],
        )
        backend.db.session.add(version)
        backend.db.session.commit()

    own = citizen_client.get("/api/schemes/SCHEME-A/application-progress", headers=bearer(first["access_token"]))
    assert own.status_code == 200
    assert own.get_json()["progress"]["steps"][0]["status"] == "not_started"
    changed = citizen_client.put(
        "/api/schemes/SCHEME-A/application-progress/step-a",
        json={"version": "v1", "status": "completed"}, headers=bearer(first["access_token"]),
    )
    assert changed.status_code == 200
    assert changed.get_json()["progress"]["steps"][0]["status"] == "completed"
    assert citizen_client.get("/api/schemes/SCHEME-A/application-progress", headers=bearer(second["access_token"])).status_code == 404
    assert citizen_client.put(
        "/api/schemes/SCHEME-A/application-progress/step-a",
        json={"version": "v1", "status": "completed"}, headers=bearer(second["access_token"]),
    ).status_code == 404
    assert citizen_client.get(
        f"/api/users/{first['profile']['user_id']}", headers=bearer(second["access_token"])
    ).status_code == 404
    with backend.app.app_context():
        backend.db.session.add(backend.CitizenDocumentRecord(
            user_id=first["profile"]["user_id"], scheme_id="SCHEME-A", document_type="identity",
            storage_key="private-test-storage-key", validation_status="PASS", trust_json={"score": 0.8},
        ))
        backend.db.session.commit()
    own_documents = citizen_client.get("/api/schemes/SCHEME-A/documents", headers=bearer(first["access_token"]))
    other_documents = citizen_client.get("/api/schemes/SCHEME-A/documents", headers=bearer(second["access_token"]))
    assert len(own_documents.get_json()["documents"]) == 1
    assert other_documents.get_json()["documents"] == []


def test_guidance_creates_a_versioned_pathway_for_the_authenticated_citizen(citizen_client, monkeypatch):
    account = register(citizen_client, "pathway@example.test").get_json()

    class FakePathwayAgent:
        def generate_pathway(self, eligibility_output, document_status):
            return {"pre_application": ["Check the scheme requirements."],
                    "missing_documents": [], "application_steps": ["Submit the application."],
                    "post_application": ["Save the acknowledgement."]}

    class FakeSchemes:
        def find_one(self, query):
            return {"_id": "SCHEME-GUIDE", "scheme_name": "Guide scheme", "documents_required_text": ""}

    class FakeDocuments:
        def get_required_documents(self, scheme_id, raw_documents_text=""):
            return {}

    monkeypatch.setattr(backend, "initialize_agents", lambda: None)
    monkeypatch.setattr(backend, "pathway_agent", FakePathwayAgent())
    monkeypatch.setattr(backend, "schemes_collection", FakeSchemes())
    monkeypatch.setattr(backend, "doc_agent", FakeDocuments())
    result = citizen_client.post("/api/generate-guidance", headers=bearer(account["access_token"]), json={
        "eligibility_output": {"scheme_id": "SCHEME-GUIDE", "scheme_name": "Guide scheme"},
        "document_status": {},
    })
    assert result.status_code == 200, result.get_json()
    progress = result.get_json()["application_progress"]
    assert len(progress["version"]) == 32
    assert len(progress["steps"]) == 3
    assert len({step["step_id"] for step in progress["steps"]}) == 3
    retrieved = citizen_client.get("/api/schemes/SCHEME-GUIDE/application-progress", headers=bearer(account["access_token"]))
    assert retrieved.get_json()["progress"]["version"] == progress["version"]
