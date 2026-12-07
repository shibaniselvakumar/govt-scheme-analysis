from agents.evidence_reconciliation import (
    extract_structured_evidence,
    normalize_value,
    reconcile_profile_evidence,
)


def _status(profile, text, *, document_type="", evaluated_at="2025-01-01T00:00:00Z"):
    evidence = extract_structured_evidence(text, document_type=document_type, extracted_at=evaluated_at)
    result = reconcile_profile_evidence(profile, evidence, evaluated_at=evaluated_at)
    return {item["attribute"]: item for item in result["attributes"]}, evidence


def test_monthly_profile_and_annual_document_income_compare_in_same_unit():
    result, _ = _status({"monthly_income": 10000}, "Applicant annual income: 120000")
    assert result["income"]["status"] == "consistent"
    assert result["income"]["normalized_values"] == {"profile": 120000, "document": 120000.0}


def test_benign_age_discrepancy_near_threshold_remains_distinct():
    result, _ = _status({"age": 29}, "Age: 30")
    assert result["age"]["status"] == "benign"
    assert result["age"]["normalized_values"] == {"profile": 29, "document": 30}


def test_dob_is_compared_to_profile_age_using_document_date():
    result, evidence = _status({"age": 30}, "DOB: 01/01/1990")
    assert result["age"]["status"] == "conflicting"
    assert any(item["attribute"] == "dob" for item in evidence)


def test_state_aliases_normalize_to_same_state():
    assert normalize_value("state", "Orissa") == normalize_value("state", "Odisha")
    result, _ = _status({"state": "Orissa"}, "State: Odisha")
    assert result["state"]["status"] == "consistent"


def test_missing_invalid_and_ambiguous_extractions_are_not_confirmed_conflicts():
    missing, _ = _status({"age": 30}, "No labelled attribute")
    assert missing["age"]["status"] == "missing"
    invalid, invalid_values = _status({"dob": "1990-01-01"}, "DOB: 31/02/1990")
    assert invalid["dob"]["status"] == "missing"
    assert invalid_values[0]["extraction_status"] == "invalid"
    ambiguous, ambiguous_values = _status({"age": 30}, "Age: 29\nAge: 40")
    assert ambiguous["age"]["status"] == "missing"
    assert all(item["extraction_status"] == "ambiguous" for item in ambiguous_values)


def test_low_confidence_extraction_is_missing_not_conflicting():
    evidence = [{
        "attribute": "age", "original_value": "45", "normalized_value": 45,
        "extraction_status": "low_confidence", "confidence": 0.2,
        "source": {"kind": "document_ocr"}, "timestamp": "2025-01-01T00:00:00Z",
    }]
    result = reconcile_profile_evidence({"age": 20}, evidence, evaluated_at="2025-01-01T00:00:00Z")
    age = next(item for item in result["attributes"] if item["attribute"] == "age")
    assert age["status"] == "missing"

