from datetime import date
from pathlib import Path
import shutil

from agents.evidence_reconciliation import (
    age_on,
    assess_decision_relevance,
    extract_structured_evidence,
    normalize_value,
    reconcile_profile_evidence,
)
from agents.adaptive_orchestrator import choose_workflow_action


def test_extracts_labeled_income_dob_age_and_state_with_provenance():
    evidence = extract_structured_evidence(
        "Income Certificate\nAnnual Income: Rs. 1,20,000\nDOB: 15/04/1990\nState: Tamil Nadu",
        document_type="income_certificate",
        source="uploads/income.png",
        extracted_at="2025-06-01T12:00:00Z",
    )

    by_attribute = {item["attribute"]: item for item in evidence}
    assert by_attribute["income"]["original_value"] == "1,20,000"
    assert by_attribute["income"]["normalized_value"] == 120000.0
    assert by_attribute["dob"]["normalized_value"] == "1990-04-15"
    assert by_attribute["dob"]["original_value"] == "15/04/1990"
    assert by_attribute["age"]["normalized_value"] == age_on(date(1990, 4, 15), date(2025, 6, 1))
    assert by_attribute["state"]["normalized_value"] == "Tamil Nadu"
    assert by_attribute["income"]["source"]["file_path"] == "uploads/income.png"
    assert by_attribute["income"]["timestamp"] == "2025-06-01T12:00:00Z"
    assert 0 < by_attribute["income"]["confidence"] <= 1


def test_normalizes_income_units_dates_and_state_aliases():
    assert normalize_value("income", "10,000", unit="monthly") == 120000
    assert normalize_value("income", 120000, unit="annual") == 120000
    assert normalize_value("dob", "15/04/1990") == "1990-04-15"
    assert normalize_value("state", "Pondicherry") == "Puducherry"
    assert normalize_value("age", "not an age") is None


def test_monthly_profile_income_matches_annual_document_income():
    evidence = extract_structured_evidence(
        "Applicant Monthly Income: Rs 10,000", document_type="income_certificate"
    )
    assert evidence[0]["unit"] == "monthly"
    assert evidence[0]["normalized_value"] == 120000
    result = reconcile_profile_evidence(
        {"monthly_income": 10000}, evidence, evaluated_at="2025-06-01T00:00:00Z"
    )
    income = next(item for item in result["attributes"] if item["attribute"] == "income")
    assert income["status"] == "consistent"
    assert income["normalized_values"] == {"profile": 120000, "document": 120000}


def test_benign_age_difference_near_rule_threshold_is_decision_relevant():
    evidence = extract_structured_evidence("Age: 29", extracted_at="2025-06-01T00:00:00Z")
    reconciliation = reconcile_profile_evidence(
        {"age": 30}, evidence, evaluated_at="2025-06-01T00:00:00Z"
    )
    age = next(item for item in reconciliation["attributes"] if item["attribute"] == "age")
    assert age["status"] == "benign"
    relevance = assess_decision_relevance(
        reconciliation,
        {"age": 30},
        [{"_id": "scheme-age", "canonical_rules": {"logic": "AND", "rules": [
            {"field": "age", "op": "gte", "value": 30, "required": True}
        ]}}],
    )
    assert relevance["affected_scheme_ids"] == ["scheme-age"]
    assert relevance["review_required_scheme_ids"] == ["scheme-age"]


def test_dob_extracted_age_compares_to_declared_profile_age():
    evidence = extract_structured_evidence(
        "Date of Birth: 01/06/1990", extracted_at="2025-01-01T00:00:00Z"
    )
    result = reconcile_profile_evidence(
        {"age": 34}, evidence, evaluated_at="2025-01-01T00:00:00Z"
    )
    age = next(item for item in result["attributes"] if item["attribute"] == "age")
    dob = next(item for item in result["attributes"] if item["attribute"] == "dob")
    assert age["normalized_values"] == {"profile": 34, "document": 34}
    assert age["status"] == "consistent"
    assert dob["status"] == "missing"  # profile has age, not a declared DOB


def test_state_aliases_reconcile_consistently():
    evidence = extract_structured_evidence("State: Orissa")
    result = reconcile_profile_evidence(
        {"state": "Odisha"}, evidence, evaluated_at="2025-06-01T00:00:00Z"
    )
    state = next(item for item in result["attributes"] if item["attribute"] == "state")
    assert state["status"] == "consistent"
    assert state["normalized_values"] == {"profile": "Odisha", "document": "Odisha"}


def test_missing_invalid_and_ambiguous_values_are_not_conflicts():
    ambiguous = extract_structured_evidence(
        "Annual Income: 100000\nAnnual Income: 200000"
    )
    assert len(ambiguous) == 2
    assert all(item["extraction_status"] == "ambiguous" for item in ambiguous)
    result = reconcile_profile_evidence({"monthly_income": 10000}, ambiguous)
    income = next(item for item in result["attributes"] if item["attribute"] == "income")
    assert income["status"] == "missing"
    assert "ambiguous" in income["reason"].lower()

    invalid = extract_structured_evidence("DOB: 31/02/1990\nState: Atlantis")
    result = reconcile_profile_evidence(
        {"age": 40, "state": "Tamil Nadu"}, invalid
    )
    statuses = {item["attribute"]: item["status"] for item in result["attributes"]}
    assert statuses["dob"] == "missing"
    assert statuses["state"] == "missing"
    assert all(status != "conflicting" for status in statuses.values())


def test_low_confidence_value_is_preserved_but_not_compared_as_conflict():
    evidence = [{
        "attribute": "age", "original_value": "80", "normalized_value": 80,
        "extraction_status": "low_confidence", "confidence": 0.2,
        "source": {"kind": "document_ocr"}, "timestamp": "2025-06-01T00:00:00Z",
    }]
    result = reconcile_profile_evidence({"age": 30}, evidence)
    age = next(item for item in result["attributes"] if item["attribute"] == "age")
    assert age["status"] == "missing"
    assert age["document_evidence"]["original_value"] == "80"


def test_classifies_consistent_benign_conflicting_and_missing_attributes():
    extracted = [
            {"attribute": "income", "original_value": 120500, "normalized_value": 120500, "unit": "annual", "income_scope": "applicant_personal", "confidence": 0.9, "source": {"kind": "document_ocr"}, "timestamp": "2025-06-01T12:00:00Z"},
        {"attribute": "age", "original_value": 30, "normalized_value": 30, "confidence": 0.9, "source": {"kind": "document_ocr"}, "timestamp": "2025-06-01T12:00:00Z"},
        {"attribute": "state", "original_value": "Pondicherry", "normalized_value": "Puducherry", "confidence": 0.9, "source": {"kind": "document_ocr"}, "timestamp": "2025-06-01T12:00:00Z"},
    ]
    result = reconcile_profile_evidence(
        {"monthly_income": 10000, "age": 31, "state": "Puducherry", "dob": "1994-02-01"},
        extracted,
        evaluated_at="2025-06-01T12:00:00Z",
    )
    statuses = {item["attribute"]: item["status"] for item in result["attributes"]}
    assert statuses == {"income": "benign", "age": "benign", "dob": "missing", "state": "consistent"}
    income = next(item for item in result["attributes"] if item["attribute"] == "income")
    assert income["profile_evidence"]["original_value"] == 10000
    assert income["profile_evidence"]["normalized_value"] == 120000
    assert income["profile_evidence"]["source"]["kind"] == "citizen_profile"

    conflict = reconcile_profile_evidence(
        {"monthly_income": 10000, "age": 40, "state": "Tamil Nadu"},
        [{"attribute": "income", "original_value": 180000, "normalized_value": 180000, "income_scope": "applicant_personal", "confidence": 0.9}],
        evaluated_at="2025-06-01T12:00:00Z",
    )
    conflict_statuses = {item["attribute"]: item["status"] for item in conflict["attributes"]}
    assert conflict_statuses["income"] == "conflicting"
    assert conflict_statuses["age"] == "missing"
    assert conflict_statuses["state"] == "missing"


def test_actual_income_certificate_ocr_table_preserves_parent_household_and_fiscal_year_values():
    ocr_text = (Path(__file__).parent / "fixtures" / "sample_income_certificate_ocr.txt").read_text(encoding="utf-8")
    evidence = extract_structured_evidence(
        ocr_text, document_type="income_certificate", source="Sample Income cert.png",
        extracted_at="2026-12-02T00:00:00Z",
    )
    incomes = [item for item in evidence if item["attribute"] == "income"]
    assert len(incomes) == 9
    by_key = {(item["income_scope"], item["person_name"], item["financial_year"]): item for item in incomes}
    assert by_key[("parent_guardian", "Mr A", "FY 2020-21")]["original_value"] == "6,00,000"
    assert by_key[("parent_guardian", "Mr A", "FY 2021-22")]["normalized_value"] == 1200000
    assert by_key[("parent_guardian", "Mr A", "FY 2022-23")]["normalized_value"] == 1800000
    assert by_key[("parent_guardian", "Mrs A", "FY 2020-21")]["normalized_value"] == 300000
    assert by_key[("parent_guardian", "Mrs A", "FY 2021-22")]["normalized_value"] == 600000
    assert by_key[("parent_guardian", "Mrs A", "FY 2022-23")]["normalized_value"] == 600000
    assert by_key[("household_combined", None, "FY 2020-21")]["normalized_value"] == 900000
    assert by_key[("household_combined", None, "FY 2021-22")]["normalized_value"] == 1800000
    assert by_key[("household_combined", None, "FY 2022-23")]["normalized_value"] == 2400000
    assert by_key[("household_combined", None, "FY 2020-21")]["included_people"] == ["Mr A", "Mrs A"]
    mr = by_key[("parent_guardian", "Mr A", "FY 2020-21")]
    assert mr["relationship"] == "father"
    assert mr["applicant_title"] == "Miss"
    assert mr["applicant_name"] is None  # actual OCR separates/mangles the name and title
    assert mr["temporal_scope"] == "historical_financial_year"
    assert mr["certificate_date"] == {"original_value": "11/11/2022", "normalized_value": "2022-11-11"}
    assert mr["unit"] == "annual" and mr["currency"] == "INR"
    assert mr["source"]["matched_text"] == "1 Mr A 6,00,000 12,00,000 18,00,000"
    assert all(item["confidence"] >= 0.70 for item in incomes)
    assert not any("CAD" in item["source"]["matched_text"] for item in incomes)

    reconciled = reconcile_profile_evidence(
        {"monthly_income": 2998}, evidence, evaluated_at="2026-12-02T00:00:00Z"
    )
    income = next(item for item in reconciled["attributes"] if item["attribute"] == "income")
    assert income["status"] == "missing"
    assert income["normalized_values"] == {"profile": 35976, "document": None}
    assert "parent/guardian" in income["reason"]
    assert "not assumed to represent current income" in income["reason"]
    relevance = assess_decision_relevance(
        reconciled, {"monthly_income": 2998},
        [{"scheme_id": "income-scheme", "canonical_rules": {"logic": "AND", "rules": [
            {"field": "annual_income", "op": "lte", "value": 100000, "required": True}
        ]}}],
    )
    assert relevance["schemes"][0]["assessment"] == "indeterminate"
    assert relevance["schemes"][0]["review_required"] is True
    action = choose_workflow_action(reconciled, relevance, [{"scheme_id": "income-scheme", "canonical_rules": {"rules": [{"field": "annual_income", "op": "lte", "value": 100000}]}}])
    assert action["action"] == "request_clarification"
    assert action["attributes"] == ["income"]


def test_explicit_applicant_annual_income_is_comparable_but_generic_income_is_not():
    applicant_evidence = extract_structured_evidence(
        "Applicant Annual Income: INR 3,60,000", document_type="income_certificate",
        extracted_at="2026-12-02T00:00:00Z",
    )
    applicant_income = next(item for item in applicant_evidence if item["attribute"] == "income")
    assert applicant_income["income_scope"] == "applicant_personal"
    assert applicant_income["unit"] == "annual"
    result = reconcile_profile_evidence(
        {"monthly_income": 30000}, applicant_evidence,
        evaluated_at="2026-12-02T00:00:00Z",
    )
    assert next(item for item in result["attributes"] if item["attribute"] == "income")["status"] == "consistent"

    generic = extract_structured_evidence("Annual Income: INR 3,60,000", document_type="income_certificate")
    generic_income = next(item for item in generic if item["attribute"] == "income")
    assert generic_income["income_scope"] == "unknown"
    result = reconcile_profile_evidence({"monthly_income": 30000}, generic)
    income = next(item for item in result["attributes"] if item["attribute"] == "income")
    assert income["status"] == "missing"
    assert income["normalized_values"]["document"] is None
    assert "ownership" in income["reason"]


def test_attached_sample_image_runs_through_project_tesseract_and_table_extractor():
    from agents.document_validation_agent import DocumentValidationAgent
    import pytesseract
    import pytest

    command = pytesseract.pytesseract.tesseract_cmd
    if not Path(command).exists() and shutil.which(command) is None:
        pytest.skip("Tesseract is not installed in this environment")
    image = Path(__file__).parent / "fixtures" / "sample_income_certificate.png"
    ocr_text = DocumentValidationAgent()._extract_text_from_image(str(image))
    observations = extract_structured_evidence(
        ocr_text, document_type="income_certificate", source=str(image),
        extracted_at="2026-12-02T00:00:00Z",
    )
    rows = [item for item in observations if item["attribute"] == "income"]
    assert len(rows) == 9
    assert {item["financial_year"] for item in rows} == {"FY 2020-21", "FY 2021-22", "FY 2022-23"}
    assert {item["income_scope"] for item in rows} == {"parent_guardian", "household_combined"}
    assert {item["original_value"] for item in rows} == {
        "6,00,000", "12,00,000", "18,00,000", "3,00,000", "9,00,000", "24,00,000"
    }


def test_document_dob_without_an_explicit_age_field_is_compared_as_age():
    evidence = extract_structured_evidence(
        "Date of Birth: 01/06/1990", extracted_at="2025-01-01T00:00:00Z"
    )
    dob_only = [item for item in evidence if item["attribute"] == "dob"]
    result = reconcile_profile_evidence(
        {"age": 34}, dob_only, evaluated_at="2025-01-01T00:00:00Z"
    )
    age = next(item for item in result["attributes"] if item["attribute"] == "age")
    assert age["status"] == "consistent"
    assert age["normalized_values"] == {"profile": 34, "document": 34}
    assert age["document_evidence"]["derived_from"] == "dob"


def test_citizen_confirmation_supersedes_an_earlier_conflicting_document_value():
    evidence = extract_structured_evidence(
        "Age: 29", extracted_at="2025-06-01T00:00:00Z"
    )
    evidence.append({
        "attribute": "age",
        "original_value": 30,
        "normalized_value": 30,
        "extraction_status": "confirmed",
        "confidence": 1.0,
        "source": {"kind": "citizen_clarification", "workflow_id": "wf-1"},
        "timestamp": "2025-06-02T00:00:00Z",
    })
    result = reconcile_profile_evidence(
        {"age": 30}, evidence, evaluated_at="2025-06-02T00:00:00Z"
    )
    age = next(item for item in result["attributes"] if item["attribute"] == "age")
    assert age["status"] == "consistent"
    assert age["normalized_values"] == {"profile": 30, "document": 30}
    assert age["confirmed_by_citizen"] is True
    assert "supersedes earlier document values" in age["reason"]
