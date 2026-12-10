import pytest

from agents.ranking_eval import FIVE_RANKING_FACTORS, run_five_factor_leave_one_out


def _row(scheme_id, scores):
    components = {name: {"score": scores[name], "status": "measured"} for name in FIVE_RANKING_FACTORS}
    components["eligibility"]["status"] = "eligible"
    return {"query_id": "Q1", "scheme_id": scheme_id, "component_scores": components}


def test_leave_one_out_removes_exactly_one_factor_and_renormalizes():
    rows = [
        _row("A", {"relevance": .9, "profile_alignment": .2, "eligibility": 1, "document_trust": .3, "completion_readiness": .2}),
        _row("B", {"relevance": .2, "profile_alignment": .9, "eligibility": 1, "document_trust": .8, "completion_readiness": .9}),
    ]
    weights = {factor: .2 for factor in FIVE_RANKING_FACTORS}
    result = run_five_factor_leave_one_out(rows, weights)
    assert result["status"] == "completed"
    assert set(result["variants"]) == {"full_five_factor", *(f"without_{factor}" for factor in FIVE_RANKING_FACTORS)}
    for factor in FIVE_RANKING_FACTORS:
        variant = result["variants"][f"without_{factor}"]
        assert factor not in variant["renormalized_weights"]
        assert len(variant["renormalized_weights"]) == 4
        assert sum(variant["renormalized_weights"].values()) == pytest.approx(1)


def test_leave_one_out_blocks_unavailable_factors_instead_of_using_hybrid_score():
    row = _row("A", {"relevance": .8, "profile_alignment": .7, "eligibility": 1, "document_trust": None, "completion_readiness": .4})
    result = run_five_factor_leave_one_out([row], {factor: .2 for factor in FIVE_RANKING_FACTORS})
    assert result["status"] == "blocked"
    assert result["unavailable_factors"] == ["document_trust"]


def test_leave_one_out_blocks_when_factor_scores_are_unknown():
    row = _row("A", {"relevance": .8, "profile_alignment": .7, "eligibility": 1, "document_trust": None, "completion_readiness": .4})
    result = run_five_factor_leave_one_out([row], None)
    assert set(result["unavailable_factors"]) == {"document_trust"}


def test_leave_one_out_requires_explicit_weights():
    result = run_five_factor_leave_one_out([], None)
    assert result["status"] == "blocked"
    with pytest.raises(ValueError, match="sum to 1"):
        run_five_factor_leave_one_out([], {factor: .1 for factor in FIVE_RANKING_FACTORS})
