from agents.document_trust import score_document_trust


def test_document_trust_explains_measured_signals_without_claiming_authenticity():
    result = score_document_trust(
        validation_status="PASS", validation_confidence=0.8,
        source_kind="document_upload", source_timestamp="2026-12-14T00:00:00Z",
        source_reference_present=True,
        extracted_evidence=[{"attribute": "state", "confidence": 0.9}],
        reconciliation={"attributes": [{"attribute": "state", "status": "consistent"}]},
    )

    assert result["status"] == "measured_heuristic"
    assert result["score"] == 0.925
    assert result["ocr_confidence"] == 0.8
    assert result["authenticity_verified"] is False
    assert result["components"]["document_quality"]["score"] is None
    assert result["components"]["document_set_completeness"]["score"] is None


def test_document_trust_preserves_missing_and_invalid_signals_as_unavailable():
    result = score_document_trust(
        validation_status=None, validation_confidence=float("nan"),
        extracted_evidence=[], reconciliation={},
    )

    assert result["score"] is None
    assert result["status"] == "unavailable"
    assert result["ocr_confidence"] is None
    assert result["authenticity_status"] == "unknown"


def test_document_conflict_lowers_consistency_component_without_changing_eligibility():
    result = score_document_trust(
        validation_status="PASS", validation_confidence=0.95,
        source_kind="document_upload", source_timestamp="2026-12-14T00:00:00Z",
        source_reference_present=True,
        reconciliation={"attributes": [{"attribute": "income", "status": "conflicting"}]},
    )

    assert result["components"]["internal_consistency"]["score"] == 0.0
    assert "eligibility" not in result


def test_caller_cannot_claim_document_authenticity_without_verifier():
    result = score_document_trust(validation_status="PASS", authenticity_status="verified")
    assert result["authenticity_verified"] is False
    assert result["authenticity_status"] == "unknown"
