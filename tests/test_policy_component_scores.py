import pytest

from agents.policy_retriever_agent import decompose_hybrid_score


def test_hybrid_score_decomposition_reconstructs_existing_score():
    components = decompose_hybrid_score(
        query_semantic=.52, profile_semantic=.12, query_overlap=.4,
        occupation_overlap=.6, profile_score=.75, state_boost=.1,
        occupation_candidate_boost=.22, occupation_boost=.12, explicit_state_boost=.08,
    )
    expected = (.60 * (.52 + .12)) + (.20 * .4) + (.20 * .6) + (.55 * .75) + .1 + .22 + .12 + .08
    assert components["raw_score_reconstructed"] == pytest.approx(expected)
    assert components["relevance"]["score"] == pytest.approx((.60 * .52 + .20 * .4) / .8)
    assert components["profile_alignment"]["score"] == pytest.approx((.60 * .12 + .20 * .6 + .55 * .75 + .1 + .22 + .12 + .08) / 1.61)


def test_hybrid_component_scores_are_clipped_to_unit_interval():
    components = decompose_hybrid_score(4, 5, 3, 2, 7)
    assert components["relevance"]["score"] == 1.0
    assert components["profile_alignment"]["score"] == 1.0
