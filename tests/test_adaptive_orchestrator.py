from agents.adaptive_orchestrator import AdaptiveEvidenceOrchestrator
from agents.evidence_reconciliation import extract_structured_evidence


class FakeEligibilityAgent:
    def __init__(self):
        self.calls = []

    def validate_user_for_schemes(self, profile, schemes):
        ids = [item["scheme_id"] for item in schemes]
        self.calls.append((profile.copy(), ids))
        return ([{"scheme_id": item} for item in ids], [])


def age_scheme(scheme_id="age-scheme"):
    return {
        "_id": scheme_id,
        "canonical_rules": {"logic": "AND", "rules": [
            {"field": "age", "op": "gte", "value": 30, "required": True}
        ]},
    }


def test_relevant_conflict_requests_clarification_then_reruns_only_affected_scheme():
    eligibility = FakeEligibilityAgent()
    orchestrator = AdaptiveEvidenceOrchestrator(eligibility)
    evidence = extract_structured_evidence("Age: 29")
    initial = orchestrator.start({"age": 30}, evidence, [age_scheme(), {"_id": "other", "canonical_rules": {"rules": [{"field": "age", "op": "lte", "value": 100}]}}, {"_id": "income-scheme", "canonical_rules": {"rules": [{"field": "annual_income", "op": "lte", "value": 300000}]}}])
    assert initial["action"]["action"] == "request_clarification"
    assert initial["action"]["attributes"] == ["age"]

    finished = orchestrator.submit_clarification(initial["workflow_id"], {"age": 29})
    assert finished["action"]["action"] == "continue"
    assert finished["reevaluated_scheme_ids"] == ["age-scheme", "other"]
    assert eligibility.calls[0][1] == ["age-scheme", "other"]
    assert eligibility.calls[0][0]["age"] == 29


def test_non_decision_changing_mismatch_still_requests_clarification():
    eligibility = FakeEligibilityAgent()
    orchestrator = AdaptiveEvidenceOrchestrator(eligibility)
    scheme = {
        "_id": "age-scheme",
        "canonical_rules": {"logic": "AND", "rules": [
            {"field": "age", "op": "gte", "value": 18, "required": True}
        ]},
    }
    initial = orchestrator.start({"age": 41}, extract_structured_evidence("Age: 30"), [scheme])
    age = next(item for item in initial["reconciliation"]["attributes"] if item["attribute"] == "age")
    assert age["status"] == "conflicting"
    assert initial["decision_relevance"]["schemes"][0]["assessment"] == "not_relevant"
    assert initial["action"]["action"] == "request_clarification"
    assert initial["action"]["attributes"] == ["age"]

    finished = orchestrator.submit_clarification(initial["workflow_id"], {"age": 30})
    assert finished["action"]["action"] == "continue"
    assert finished["status"] == "complete"
    assert finished["reevaluation"]["unresolved_schemes"] == []


def test_conflicting_confirmation_supersedes_document_and_continues():
    eligibility = FakeEligibilityAgent()
    orchestrator = AdaptiveEvidenceOrchestrator(eligibility)
    initial = orchestrator.start(
        {"age": 30}, extract_structured_evidence("Age: 29"), [age_scheme()]
    )
    assert initial["action"]["action"] == "request_clarification"

    result = orchestrator.submit_clarification(initial["workflow_id"], {"age": 31})
    assert result["action"]["action"] == "continue"
    assert result["status"] == "complete"
    assert result["reevaluated_scheme_ids"] == ["age-scheme"]
    assert eligibility.calls[0][0]["age"] == 31
    age = next(item for item in result["reconciliation"]["attributes"] if item["attribute"] == "age")
    assert age["status"] == "consistent"
    assert age["confirmed_by_citizen"] is True


def test_confirmation_matching_original_profile_value_continues():
    eligibility = FakeEligibilityAgent()
    orchestrator = AdaptiveEvidenceOrchestrator(eligibility)
    initial = orchestrator.start(
        {"age": 30}, extract_structured_evidence("Age: 29"), [age_scheme()]
    )

    result = orchestrator.submit_clarification(initial["workflow_id"], {"age": 30})
    assert result["action"]["action"] == "continue"
    assert result["status"] == "complete"
    assert result["reevaluation"]["unresolved_schemes"] == []
    assert eligibility.calls[0][0]["age"] == 30


def test_matching_document_does_not_require_clarification_or_review():
    orchestrator = AdaptiveEvidenceOrchestrator(FakeEligibilityAgent())
    initial = orchestrator.start(
        {"age": 30}, extract_structured_evidence("Age: 30"), [age_scheme()]
    )
    assert initial["action"]["action"] == "continue"
    assert initial["status"] == "ready"


def test_document_upload_conflict_then_confirmation_reaches_complete():
    eligibility = FakeEligibilityAgent()
    orchestrator = AdaptiveEvidenceOrchestrator(eligibility)
    started = orchestrator.start({"age": 30}, [], [age_scheme()])
    uploaded = orchestrator.add_document_evidence(
        started["workflow_id"], extract_structured_evidence("Age: 29")
    )
    assert uploaded["action"]["action"] == "request_clarification"
    assert uploaded["status"] == "awaiting_input"

    finished = orchestrator.submit_clarification(started["workflow_id"], {"age": 29})
    assert finished["action"]["action"] == "continue"
    assert finished["status"] == "complete"
    assert finished["reevaluation"]["unresolved_schemes"] == []


def test_unavailable_rules_are_reported_without_blocking_completion():
    eligibility = FakeEligibilityAgent()
    orchestrator = AdaptiveEvidenceOrchestrator(eligibility)
    initial = orchestrator.start(
        {"age": 30}, extract_structured_evidence("Age: 29"), [age_scheme()]
    )
    # Simulate a scheme whose structured rules could not be loaded.
    orchestrator.workflows[initial["workflow_id"]]["schemes"][0].pop("canonical_rules")

    result = orchestrator.submit_clarification(initial["workflow_id"], {"age": 29})
    assert result["status"] == "complete"
    assert result["action"]["action"] == "continue"
    assert [item["scheme_id"] for item in result["reevaluation"]["unresolved_schemes"]] == [
        "age-scheme"
    ]


def test_dob_only_document_matching_profile_age_advances():
    from datetime import date

    dob = date(date.today().year - 30, 1, 1)
    evidence = [{
        "attribute": "dob",
        "original_value": dob.strftime("%d/%m/%Y"),
        "normalized_value": dob.isoformat(),
        "extraction_status": "confirmed",
        "unit": None,
        "source": {"kind": "document_ocr", "file_path": "aadhaar.png"},
        "timestamp": "2025-01-01T00:00:00Z",
        "confidence": 0.9,
    }]
    orchestrator = AdaptiveEvidenceOrchestrator(FakeEligibilityAgent())
    initial = orchestrator.start({"age": 30}, evidence, [age_scheme()])
    assert initial["action"]["action"] == "continue"
    age = next(item for item in initial["reconciliation"]["attributes"] if item["attribute"] == "age")
    assert age["status"] == "consistent"
    assert age["document_evidence"]["derived_from"] == "dob"


def test_multiple_documents_with_conflicting_age_then_confirmation_reaches_complete():
    eligibility = FakeEligibilityAgent()
    orchestrator = AdaptiveEvidenceOrchestrator(eligibility)
    started = orchestrator.start({"age": 35}, [], [age_scheme()])
    assert started["action"]["action"] == "continue"

    first = orchestrator.add_document_evidence(
        started["workflow_id"], extract_structured_evidence("Age: 21")
    )
    assert first["action"]["action"] == "request_clarification"
    assert first["action"]["attributes"] == ["age"]

    second = orchestrator.add_document_evidence(
        started["workflow_id"], extract_structured_evidence("Age: 35")
    )
    assert second["action"]["action"] == "request_clarification"

    finished = orchestrator.submit_clarification(started["workflow_id"], {"age": 35})
    assert finished["action"]["action"] == "continue"
    assert finished["status"] == "complete"
    assert finished["reevaluation"]["unresolved_schemes"] == []
    age = next(item for item in finished["reconciliation"]["attributes"] if item["attribute"] == "age")
    assert age["status"] == "consistent"
    assert age["confirmed_by_citizen"] is True


def test_parent_income_certificate_requests_personal_income_then_continues():
    eligibility = FakeEligibilityAgent()
    orchestrator = AdaptiveEvidenceOrchestrator(eligibility)
    scheme = {
        "_id": "income-scheme",
        "canonical_rules": {"logic": "AND", "rules": [
            {"field": "annual_income", "op": "lte", "value": 300000, "required": True}
        ]},
    }
    evidence = [{
        "attribute": "income",
        "original_value": "6,00,000",
        "normalized_value": 600000.0,
        "unit": "annual",
        "income_scope": "parent_guardian",
        "temporal_scope": "historical_financial_year",
        "financial_year": "FY 2020-21",
        "extraction_status": "confirmed",
        "source": {"kind": "document_ocr", "file_path": "income.png"},
        "timestamp": "2025-01-01T00:00:00Z",
        "confidence": 0.86,
    }]
    started = orchestrator.start({"monthly_income": 25000}, evidence, [scheme])
    assert started["action"]["action"] == "request_clarification"
    assert started["action"]["attributes"] == ["income"]

    finished = orchestrator.submit_clarification(started["workflow_id"], {"income": 10000})
    assert finished["action"]["action"] == "continue"
    assert finished["status"] == "complete"
    assert finished["current_profile"]["monthly_income"] == 10000
    assert finished["reevaluation"]["unresolved_schemes"] == []


def test_missing_rule_input_requests_information_and_selectively_reruns():
    eligibility = FakeEligibilityAgent()
    orchestrator = AdaptiveEvidenceOrchestrator(eligibility)
    scheme = age_scheme("critical-age")
    initial = orchestrator.start({"age": None}, [], [scheme, age_scheme("unrelated-age")])
    assert initial["action"]["action"] == "request_missing_information"
    assert initial["action"]["attributes"] == ["age"]
    assert initial["action"]["scheme_ids"] == ["critical-age", "unrelated-age"]

    result = orchestrator.submit_clarification(initial["workflow_id"], {"age": 35})
    assert result["action"]["action"] == "continue"
    assert result["reevaluated_scheme_ids"] == ["critical-age", "unrelated-age"]
    assert eligibility.calls[0][1] == ["critical-age", "unrelated-age"]
    assert result["original_profile"]["age"] is None
    assert result["current_profile"]["age"] == 35
    assert any(event.get("source", {}).get("kind") == "citizen_clarification" for event in result["evidence_history"])
