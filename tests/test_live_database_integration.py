"""Opt-in, read-only smoke tests for locally configured services.

Run with `SCHEMELENS_LIVE_DB_TESTS=1 venv/bin/python -m pytest -q tests/test_live_database_integration.py`.
No citizen records are read; PostgreSQL uses an impossible sentinel user ID.
"""

import os

import pytest

pytestmark = pytest.mark.skipif(os.getenv("SCHEMELENS_LIVE_DB_TESTS") != "1", reason="opt-in local DB integration")


def test_required_documents_route_matches_live_mongodb_source(monkeypatch):
    from pymongo import MongoClient
    from backend import app as backend
    from agents.document_validation_agent import DocumentValidationAgent

    client = MongoClient("mongodb://localhost:27017/", serverSelectionTimeoutMS=3000)
    client.admin.command("ping")
    collection = client["policy_db"]["schemes"]
    scheme = collection.find_one({"_id": "SCHEME_0001"})
    assert scheme is not None
    monkeypatch.setattr(backend, "initialize_agents", lambda: None)
    monkeypatch.setattr(backend, "schemes_collection", collection)
    monkeypatch.setattr(backend, "doc_agent", DocumentValidationAgent(llm=None))
    backend.app.config.update(TESTING=True)
    try:
        response = backend.app.test_client().post("/api/get-required-documents", json={"scheme_id": "SCHEME_0001"})
        assert response.status_code == 200
        data = response.get_json()
        assert data["source"] == "mongodb.documents_required_text"
        assert data["requirements_status"] in {"known", "partial", "unknown"}
        expected = backend.doc_agent.get_required_documents("SCHEME_0001", scheme.get("documents_required_text", ""))
        assert data["required_documents"] == expected
        missing = backend.app.test_client().post("/api/get-required-documents", json={"scheme_id": "NO_SUCH_SCHEME"})
        assert missing.status_code == 404
    finally:
        client.close()


def test_postgresql_user_route_can_read_without_exposing_real_users():
    from backend import app as backend

    backend.app.config.update(TESTING=True)
    response = backend.app.test_client().get("/api/users/2147483647")
    assert response.status_code == 404
