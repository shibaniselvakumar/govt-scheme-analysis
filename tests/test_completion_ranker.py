# tests/test_completion_ranker.py
"""
Phase 2 correctness regression tests for completion_ranker.py / application_burden.py.
"""

import math

import pytest

from agents.application_burden import compute_application_burden
from agents.completion_ranker import (
    EXISTING_SCORE_CEILING,
    ConflictSignal,
    RankingCandidate,
    compute_readiness_contribution,
    default_conflict_lookup,
    normalize_existing_score,
    rank_schemes,
)

SCHEME = {
    "scheme_id": "S1",
    "description": "Assistance for farmers.",
    "eligibility_text": "",
    "documents_required_text": "",
    "benefits_text": "",
}
REQUIRED_DOCS = {
    "aadhaar": {"mandatory": True, "description": "Aadhaar Card"},
    "income_certificate": {"mandatory": True, "description": "Income Certificate"},
}


def test_all_mandatory_documents_submitted_lowers_burden_and_raises_readiness():
    """Scenario 1."""
    burden_complete = compute_application_burden(SCHEME, REQUIRED_DOCS, {"aadhaar", "income_certificate"})
    burden_missing = compute_application_burden(SCHEME, REQUIRED_DOCS, set())

    assert burden_complete.missing_mandatory_documents == 0
    assert burden_missing.missing_mandatory_documents == 2
    assert burden_complete.missing_document_severity < burden_missing.missing_document_severity

    conflict = ConflictSignal(unresolved_conflict=False)
    assert compute_readiness_contribution(burden_complete, conflict) > compute_readiness_contribution(burden_missing, conflict)


def test_several_missing_documents_increase_burden_without_touching_eligibility():
    """Scenario 2: burden must never remove a scheme from the ranked list — eligibility is a separate upstream gate."""
    candidates = [RankingCandidate(scheme_id="S1", scheme=SCHEME, existing_score=1.5)]

    ranked = rank_schemes(candidates, burden_lookup=lambda s: compute_application_burden(s, REQUIRED_DOCS, set()))
    assert len(ranked) == 1
    assert ranked[0].scheme_id == "S1"
    assert ranked[0].burden.missing_mandatory_documents == 2


def test_no_eligible_schemes_returns_empty_list_not_an_error():
    """Scenario 4: an empty candidate list must produce an empty ranked list, not an exception."""
    ranked = rank_schemes([], burden_lookup=lambda s: compute_application_burden(s))
    assert ranked == []


def test_ranking_pipeline_failure_surfaces_as_an_exception():
    """
    Scenario 5: completion_ranker itself does not swallow errors — backend/app.py
    wraps this call in try/except and falls back to empty completion_ranking.
    """
    def failing_lookup(scheme):
        raise RuntimeError("simulated burden computation failure")

    candidates = [RankingCandidate(scheme_id="S1", scheme=SCHEME, existing_score=1.0)]
    with pytest.raises(RuntimeError):
        rank_schemes(candidates, burden_lookup=failing_lookup)


def test_scores_stay_in_range_with_no_nan_or_inf():
    burden = compute_application_burden(SCHEME, REQUIRED_DOCS, set())
    conflict = ConflictSignal(unresolved_conflict=False)
    readiness = compute_readiness_contribution(burden, conflict)

    assert 0.0 <= readiness <= 1.0
    assert not math.isnan(readiness) and not math.isinf(readiness)

    assert normalize_existing_score(None) == 0.0
    assert normalize_existing_score(-5) == 0.0
    assert normalize_existing_score(EXISTING_SCORE_CEILING * 10) == 1.0
    assert normalize_existing_score(float("nan")) == 0.0


def test_ranking_rejects_non_normalized_weight_vectors():
    candidate = RankingCandidate(scheme_id="S1", scheme=SCHEME, existing_score=1.0)
    with pytest.raises(ValueError, match="sum to 1"):
        rank_schemes([candidate], lambda _: compute_application_burden(SCHEME, REQUIRED_DOCS), alpha=.8, beta=.3)


def test_unknown_readiness_is_not_exposed_as_zero():
    burden = compute_application_burden(SCHEME, None)
    candidates = [RankingCandidate(scheme_id="S1", scheme=SCHEME, existing_score=1.2)]
    ranked = rank_schemes(candidates, burden_lookup=lambda _: burden)
    assert ranked[0].readiness_score is None
    assert ranked[0].extended_score == ranked[0].normalized_suitability


def test_tie_breaking_is_deterministic_for_equal_scores():
    scheme_b = {**SCHEME, "scheme_id": "S0"}
    candidates = [
        RankingCandidate(scheme_id="S1", scheme=SCHEME, existing_score=1.0),
        RankingCandidate(scheme_id="S0", scheme=scheme_b, existing_score=1.0),
    ]
    ranked = rank_schemes(candidates, burden_lookup=lambda s: compute_application_burden(s, REQUIRED_DOCS, set()))
    assert [r.scheme_id for r in ranked] == ["S0", "S1"]


def test_default_conflict_lookup_is_unknown_without_member_one_data():
    """Unavailable Member 1 evidence must not be represented as no conflict."""
    signal = default_conflict_lookup("any_scheme_id")
    assert signal.unresolved_conflict is None
    assert signal.status == "unknown"


def test_member_one_adapter_validates_identity_and_unknown_is_not_clear():
    from agents.member1_conflict_adapter import adapt_member1_response

    payload = {
        "citizen_id": "C1", "scheme_id": "S1", "conflict_status": "clear",
        "affected_attributes": [], "eligibility_may_be_affected": False,
        "reconciliation_status": "consistent", "registration_status": "unknown",
        "source": "fixture",
    }
    assert adapt_member1_response(payload, "C1", "S1").unresolved_conflict is False
    assert adapt_member1_response(payload, "C2", "S1").unresolved_conflict is None
    payload["conflict_status"] = "bogus"
    assert adapt_member1_response(payload, "C1", "S1").status == "unknown"


def test_completion_ranking_is_json_serializable():
    import json

    candidates = [RankingCandidate(scheme_id="S1", scheme=SCHEME, existing_score=1.2)]
    ranked = rank_schemes(candidates, burden_lookup=lambda s: compute_application_burden(s, REQUIRED_DOCS, set()))
    payload = [
        {
            "scheme_id": r.scheme_id,
            "normalized_suitability": r.normalized_suitability,
            "readiness_score": r.readiness_score,
            "extended_score": r.extended_score,
            "burden": r.burden.to_dict(),
        }
        for r in ranked
    ]
    json.dumps(payload)  # raises if not serializable
