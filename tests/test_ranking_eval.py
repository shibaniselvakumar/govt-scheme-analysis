from agents.ranking_eval import ndcg_at_k, precision_at_k


def test_precision_at_k_uses_actual_result_count_when_fewer_than_k():
    assert precision_at_k(["A", "B"], {"A": 2, "B": 0}, 5) == 0.5


def test_ndcg_at_k_rewards_graded_relevance_at_top():
    labels = {"A": 2, "B": 1, "C": 0}
    assert ndcg_at_k(["A", "B", "C"], labels, 3) == 1.0
    assert ndcg_at_k(["B", "A", "C"], labels, 3) < 1.0


def test_metrics_handle_empty_inputs():
    assert precision_at_k([], {}, 5) == 0.0
    assert ndcg_at_k([], {}, 5) == 0.0
