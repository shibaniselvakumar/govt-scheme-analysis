# agents/ranking_eval.py
"""
Evaluation harness for completion_ranker.py / application_burden.py /
readiness_recommendations.py.

Runs three kinds of evaluation:
1. Burden distribution — average burden of top-K vs. the full candidate set.
2. Ablation — baseline (existing suitability only) vs. partial vs. full
   extended model, per Task 6.
3. Sensitivity — ranking stability (top-K overlap) across alpha/beta weight
   configurations.

Precision@K / NDCG@K require a team-annotated relevance dataset (Task 8),
which does not exist yet. `precision_at_k`/`ndcg_at_k` are implemented and
unit-testable now, but `run_ranking_quality` only runs if `relevance_labels`
is supplied — it is skipped (not faked) otherwise.

The offline command refuses to report ranking metrics without genuine query
scores and human relevance annotations. The metric functions accept actual
rankings and labels so a versioned evaluation runner can call them when these
inputs exist.
"""

import math
import hashlib
import json
import time
from collections import defaultdict

from .application_burden import compute_application_burden, required_documents_from_agent, submitted_keys_from_agent
from .completion_ranker import (
    EXISTING_SCORE_CEILING,
    ConflictSignal,
    RankingCandidate,
    compute_readiness_contribution,
    default_conflict_lookup,
    rank_schemes,
)
from .document_validation_agent import DocumentValidationAgent
from pymongo import MongoClient

FIVE_RANKING_FACTORS = (
    "relevance", "profile_alignment", "eligibility", "document_trust", "completion_readiness"
)


def benchmark_ranking(rank_fn, *, warmups: int = 1, repeats: int = 10) -> dict:
    """Measure a caller-supplied ranking function and check output stability.

    Timings include only the supplied function. The result is descriptive,
    machine-specific and must not be treated as a quality metric. Unit tests
    may use synthetic fixtures; real timings require a real caller and inputs.
    """
    if isinstance(warmups, bool) or not isinstance(warmups, int) or warmups < 0:
        raise ValueError("warmups must be a nonnegative integer")
    if isinstance(repeats, bool) or not isinstance(repeats, int) or repeats < 1:
        raise ValueError("repeats must be a positive integer")
    for _ in range(warmups):
        rank_fn()

    durations_ms = []
    signatures = []
    result_count = None
    for _ in range(repeats):
        started = time.perf_counter_ns()
        result = rank_fn()
        durations_ms.append((time.perf_counter_ns() - started) / 1_000_000)
        if isinstance(result, (list, tuple)):
            sequence = list(result)
            identifiers = [getattr(item, "scheme_id", None) for item in sequence]
            payload = identifiers if all(isinstance(value, (str, int)) for value in identifiers) else sequence
            result_count = len(sequence)
        else:
            payload = result
            result_count = None
        try:
            encoded = json.dumps(payload, sort_keys=True, ensure_ascii=False, default=lambda value: getattr(value, "__dict__", repr(value)))
        except (TypeError, ValueError):
            encoded = repr(payload)
        signatures.append(hashlib.sha256(encoded.encode("utf-8")).hexdigest())

    ordered = sorted(durations_ms)
    p95_index = max(0, math.ceil(0.95 * len(ordered)) - 1)
    return {
        "repeats": repeats,
        "warmups": warmups,
        "result_count": result_count,
        "latency_ms": {
            "min": round(ordered[0], 4),
            "median": round(ordered[len(ordered) // 2], 4),
            "p95": round(ordered[p95_index], 4),
            "max": round(ordered[-1], 4),
        },
        "output_fingerprint": signatures[0],
        "reproducible_order": len(set(signatures)) == 1,
        "interpretation": "Descriptive runtime measurement for the supplied inputs; not ranking-quality evidence.",
    }


def load_sample_schemes(limit: int | None = None) -> list[dict]:
    """Load authoritative scheme text from MongoDB, never the known-mismatched precompute file."""
    client = MongoClient("mongodb://localhost:27017/", serverSelectionTimeoutMS=2000)
    try:
        collection = client["policy_db"]["schemes"]
        projection = {field: 1 for field in (
            "scheme_name", "description", "eligibility_text", "benefits_text",
            "documents_required_text", "application_steps_text",
        )}
        cursor = collection.find({}, projection).sort("_id", 1)
        if limit:
            cursor = cursor.limit(limit)
        return [{"scheme_id": str(row.get("_id")), **{k: v for k, v in row.items() if k != "_id"}} for row in cursor]
    finally:
        client.close()


def build_candidates(schemes: list[dict], existing_scores: dict | None = None) -> list[RankingCandidate]:
    existing_scores = existing_scores or {}
    return [
        RankingCandidate(
            scheme_id=scheme["scheme_id"],
            scheme=scheme,
            existing_score=existing_scores.get(scheme["scheme_id"], 0.0),
        )
        for scheme in schemes
    ]


def _burden_lookup_factory(doc_agent: DocumentValidationAgent):
    def _lookup(scheme: dict):
        scheme_id = scheme["scheme_id"]
        required_documents = required_documents_from_agent(doc_agent, scheme_id, scheme.get("documents_required_text", ""))
        # single synthetic citizen (citizen_id=None) for this offline eval harness
        submitted = submitted_keys_from_agent(doc_agent, scheme_id)
        return compute_application_burden(scheme, required_documents, submitted)
    return _lookup


# ---------------------------------------------------------------------------
# 1. Burden distribution
# ---------------------------------------------------------------------------

def burden_distribution(ranked: list, top_k: int) -> dict:
    def _avg(values):
        known = [value for value in values if isinstance(value, (int, float))]
        return round(sum(known) / len(known), 4) if known else None

    top = ranked[:top_k]
    return {
        "top_k": top_k,
        "count": len(top),
        "avg_missing_mandatory_documents": _avg([r.burden.missing_mandatory_documents for r in top]),
        "avg_missing_optional_documents": _avg([r.burden.missing_optional_documents for r in top]),
        "avg_known_remaining_document_actions": _avg([r.burden.known_remaining_document_actions for r in top]),
        "avg_total_application_steps_listed": _avg([r.burden.application_step_count for r in top]),
        "avg_remaining_steps": _avg([r.burden.remaining_steps for r in top]),
        "unknown_requirements_count": sum(r.burden.requirements_status != "known" for r in top),
        "unknown_remaining_steps_count": sum(r.burden.remaining_steps_status == "unknown" for r in top),
        "avg_readiness_score": _avg([r.readiness_score for r in top]),
        "avg_readiness_score_full_set": _avg([r.readiness_score for r in ranked]),
    }


# ---------------------------------------------------------------------------
# 2. Ablation (Task 6)
# ---------------------------------------------------------------------------

# weights=None means "use completion_ranker.READINESS_WEIGHTS unchanged".
ABLATION_VARIANTS = {
    "baseline_existing_only": {"alpha": 1.0, "beta": 0.0, "weights": None},
    "plus_document_burden": {"alpha": 0.7, "beta": 0.3, "weights": {"documents": 1.0, "effort": 0.0, "registration": 0.0, "conflict": 0.0}},
    "plus_step_burden": {"alpha": 0.7, "beta": 0.3, "weights": {"documents": 0.0, "effort": 1.0, "registration": 0.0, "conflict": 0.0}},
    "plus_all_burden": {"alpha": 0.7, "beta": 0.3, "weights": {"documents": 0.45, "effort": 0.25, "registration": 0.30, "conflict": 0.0}},
    "full_extended_model": {"alpha": 0.7, "beta": 0.3, "weights": None},
}


def _rank_order(ranked: list) -> list[str]:
    return [r.scheme_id for r in ranked]


def _overlap_at_k(order_a: list[str], order_b: list[str], k: int) -> float:
    set_a, set_b = set(order_a[:k]), set(order_b[:k])
    if not set_a:
        return 1.0
    return round(len(set_a & set_b) / len(set_a), 4)


def run_ablation(candidates: list[RankingCandidate], doc_agent: DocumentValidationAgent, top_k: int = 10) -> dict:
    burden_lookup = _burden_lookup_factory(doc_agent)
    results = {}
    baseline_order = None

    for name, config in ABLATION_VARIANTS.items():
        ranked = rank_schemes(
            candidates,
            burden_lookup=burden_lookup,
            conflict_lookup=default_conflict_lookup,
            alpha=config["alpha"],
            beta=config["beta"],
        )

        # rank_schemes always scores readiness with the module-default
        # READINESS_WEIGHTS; re-score variants that zero out components.
        if config["weights"] is not None:
            weights = config["weights"]
            for r in ranked:
                score = compute_readiness_contribution(r.burden, ConflictSignal(), weights)
                r.readiness_score = round(score, 4) if score is not None else None
                r.extended_score = round(config["alpha"] * r.normalized_suitability + config["beta"] * score, 4) if score is not None else r.normalized_suitability
            ranked.sort(key=lambda r: (-r.extended_score, -r.normalized_suitability, r.scheme_id))

        order = _rank_order(ranked)
        if baseline_order is None:
            baseline_order = order

        results[name] = {
            "top_k_scheme_ids": order[:top_k],
            "overlap_with_baseline_at_k": _overlap_at_k(baseline_order, order, top_k),
            "burden_distribution": burden_distribution(ranked, top_k),
        }

    return results


# ---------------------------------------------------------------------------
# 3. Weight sensitivity
# ---------------------------------------------------------------------------

def run_sensitivity(
    candidates: list[RankingCandidate],
    doc_agent: DocumentValidationAgent,
    alphas: tuple[float, ...] = (0.5, 0.6, 0.7, 0.8, 0.9),
    top_k: int = 10,
) -> dict:
    burden_lookup = _burden_lookup_factory(doc_agent)
    results = {}
    reference_order = None

    for alpha in alphas:
        beta = round(1.0 - alpha, 4)
        ranked = rank_schemes(candidates, burden_lookup=burden_lookup, alpha=alpha, beta=beta)
        order = _rank_order(ranked)
        if reference_order is None:
            reference_order = order

        results[f"alpha={alpha}_beta={beta}"] = {
            "top_k_scheme_ids": order[:top_k],
            "overlap_with_first_config_at_k": _overlap_at_k(reference_order, order, top_k),
        }

    return results


# ---------------------------------------------------------------------------
# 4. Ranking quality (requires Task 8 labeled dataset — skipped if absent)
# ---------------------------------------------------------------------------

def precision_at_k(ranked_scheme_ids: list[str], relevance_labels: dict, k: int) -> float:
    top = ranked_scheme_ids[:k]
    relevant = sum(1 for sid in top if relevance_labels.get(sid, 0) > 0)
    return round(relevant / len(top), 4) if top else 0.0


def ndcg_at_k(ranked_scheme_ids: list[str], relevance_labels: dict, k: int) -> float:
    def _dcg(ids):
        return sum(
            ((2 ** relevance_labels.get(sid, 0)) - 1) / math.log2(idx + 2)
            for idx, sid in enumerate(ids[:k])
        )

    dcg = _dcg(ranked_scheme_ids)
    ideal_order = sorted(relevance_labels, key=lambda sid: relevance_labels[sid], reverse=True)
    idcg = _dcg(ideal_order)
    return round(dcg / idcg, 4) if idcg else 0.0


def run_ranking_quality(ranked: list, relevance_labels: dict | None, k_values: tuple[int, ...] = (5, 10)) -> dict | None:
    if not relevance_labels:
        return None
    order = _rank_order(ranked)
    result = {f"precision@{k}": precision_at_k(order, relevance_labels, k) for k in k_values}
    result.update({f"ndcg@{k}": ndcg_at_k(order, relevance_labels, k) for k in k_values})
    return result


def run_five_factor_leave_one_out(
    candidate_rows: list[dict],
    factor_weights: dict | None,
    adjudicated_labels: dict | None = None,
    k_values: tuple[int, ...] = (1, 3, 5, 10),
) -> dict:
    """Run full and one-factor-removed rankings when independent scores exist.

    Eligibility remains a hard pre-filter in every variant. Its binary PASS
    score can be ablated from the utility formula among already-eligible rows,
    without allowing an ineligible scheme through. Missing component scores
    block the experiment rather than being replaced with the hybrid score.
    """
    unavailable = set()
    for factor in FIVE_RANKING_FACTORS:
        for row in candidate_rows:
            component = row.get("component_scores", {}).get(factor)
            score = component.get("score") if isinstance(component, dict) else component
            status = component.get("status") if isinstance(component, dict) else None
            if not isinstance(score, (int, float)) or not math.isfinite(score) or not 0 <= score <= 1 or status in {"unavailable", "unknown", "not_computed", "not_evaluated"}:
                unavailable.add(factor)
                break
    if not factor_weights or set(factor_weights) != set(FIVE_RANKING_FACTORS):
        return {
            "status": "blocked",
            "reason": "An explicit validated weight for each factor is required; current factors are not independently measurable.",
            "unavailable_factors": [factor for factor in FIVE_RANKING_FACTORS if factor in unavailable],
            "weights_configured": False,
        }
    values = list(factor_weights.values())
    if any(not isinstance(v, (int, float)) or not math.isfinite(v) or v < 0 for v in values) or not math.isclose(sum(values), 1.0, abs_tol=1e-9):
        raise ValueError("Five-factor weights must be finite, nonnegative, and sum to 1")

    eligible_rows = [row for row in candidate_rows if row.get("component_scores", {}).get("eligibility", {}).get("status") == "eligible"]
    unavailable = set()
    for factor in FIVE_RANKING_FACTORS:
        for row in eligible_rows:
            component = row.get("component_scores", {}).get(factor)
            score = component.get("score") if isinstance(component, dict) else component
            if not isinstance(score, (int, float)) or not math.isfinite(score) or not 0 <= score <= 1:
                unavailable.add(factor)
                break
    if unavailable:
        return {
            "status": "blocked",
            "reason": "Independent normalized factor scores are missing or unknown; no substitution is permitted.",
            "unavailable_factors": [factor for factor in FIVE_RANKING_FACTORS if factor in unavailable],
            "eligible_candidate_count": len(eligible_rows),
        }
    if not eligible_rows:
        return {"status": "blocked", "reason": "No eligible candidates have component scores.", "unavailable_factors": []}

    variants = {"full_five_factor": None}
    variants.update({f"without_{factor}": factor for factor in FIVE_RANKING_FACTORS})
    outputs = {}
    for name, omitted in variants.items():
        active = {factor: weight for factor, weight in factor_weights.items() if factor != omitted}
        total = sum(active.values())
        if total <= 0:
            raise ValueError(f"Cannot renormalize weights after removing {omitted}")
        active = {factor: weight / total for factor, weight in active.items()}
        by_query = defaultdict(list)
        for row in eligible_rows:
            raw_score = 0.0
            for factor, weight in active.items():
                component = row["component_scores"][factor]
                score = component.get("score") if isinstance(component, dict) else component
                raw_score += weight * score
            by_query[row["query_id"]].append((row["scheme_id"], raw_score))
        ranked = {qid: [sid for sid, _ in sorted(items, key=lambda pair: (-pair[1], pair[0]))] for qid, items in by_query.items()}
        metrics = None
        if adjudicated_labels:
            query_metrics = []
            for qid, order in ranked.items():
                labels = adjudicated_labels.get(qid, {})
                if not labels:
                    continue
                query_metrics.append({
                    **{f"precision@{k}": precision_at_k(order, labels, k) for k in k_values if len(order) >= k},
                    **{f"ndcg@{k}": ndcg_at_k(order, labels, k) for k in k_values if len(order) >= k},
                })
            metric_names = set().union(*(item.keys() for item in query_metrics)) if query_metrics else set()
            metrics = {key: round(sum(item[key] for item in query_metrics if key in item) / sum(key in item for item in query_metrics), 4) for key in sorted(metric_names)} if metric_names else None
        outputs[name] = {
            "omitted_factor": omitted,
            "renormalized_weights": active,
            "top_ids_by_query": {qid: order[:max(k_values)] for qid, order in ranked.items()},
            "quality_metrics": metrics,
        }
    return {"status": "completed", "eligible_candidate_count": len(eligible_rows), "variants": outputs}


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

def main(sample_size: int = 50, top_k: int = 10):
    print("Evaluation not run: query-specific production ranking scores and genuine team relevance labels are not yet available.")
    print("See evaluation/README.md for the annotation rubric, split rules, and required inputs.")


if __name__ == "__main__":
    main()
