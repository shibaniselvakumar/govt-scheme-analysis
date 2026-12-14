import pytest

from agents.ranking_eval import benchmark_ranking, ndcg_at_k, precision_at_k


def test_precision_at_k_uses_actual_result_count_when_fewer_than_k():
    assert precision_at_k(["A", "B"], {"A": 2, "B": 0}, 5) == 0.5


def test_ndcg_at_k_rewards_graded_relevance_at_top():
    labels = {"A": 2, "B": 1, "C": 0}
    assert ndcg_at_k(["A", "B", "C"], labels, 3) == 1.0
    assert ndcg_at_k(["B", "A", "C"], labels, 3) < 1.0


def test_metrics_handle_empty_inputs():
    assert precision_at_k([], {}, 5) == 0.0
    assert ndcg_at_k([], {}, 5) == 0.0


def test_benchmark_reports_latency_and_reproducible_rank_order():
    result = benchmark_ranking(lambda: ["S1", "S2", "S3"], warmups=1, repeats=3)
    assert result["result_count"] == 3
    assert result["latency_ms"]["p95"] >= result["latency_ms"]["min"]
    assert result["reproducible_order"] is True
    assert len(result["output_fingerprint"]) == 64


def test_benchmark_marks_non_reproducible_results_and_rejects_invalid_runs():
    order = iter((["A"], ["B"], ["A"]))
    result = benchmark_ranking(lambda: next(order), warmups=0, repeats=3)
    assert result["reproducible_order"] is False
    with pytest.raises(ValueError, match="positive integer"):
        benchmark_ranking(lambda: [], repeats=0)
