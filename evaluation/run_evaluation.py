"""Run available relevance, burden, ablation and sensitivity evaluations.

Human metrics are calculated only for rows marked adjudicated in annotations.jsonl.
Run from repository root with local MongoDB available:
`venv/bin/python -m evaluation.run_evaluation`.
"""

import json
import math
from collections import defaultdict
from pathlib import Path

from pymongo import MongoClient

from agents.application_burden import compute_application_burden, required_documents_from_agent
from agents.completion_ranker import ConflictSignal, RankingCandidate, compute_readiness_contribution, rank_schemes
from agents.document_validation_agent import DocumentValidationAgent
from agents.ranking_eval import ABLATION_VARIANTS, benchmark_ranking, burden_distribution, ndcg_at_k, precision_at_k, run_five_factor_leave_one_out
from evaluation.validate_annotations import validate_annotation_rows

ROOT = Path(__file__).resolve().parents[1]
EVAL = ROOT / "evaluation"
K_VALUES = (1, 3, 5, 10)


def _load_jsonl(path):
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def _validate_annotations(rows):
    adjudicated = {}
    for row in rows:
        if row.get("annotation_status") != "adjudicated" or row.get("adjudication_status") != "resolved":
            continue
        relevance = (row.get("adjudication") or {}).get("label")
        if relevance not in (0, 1, 2):
            raise ValueError(f"Adjudicated row has invalid relevance: {row}")
        key = (row.get("query_id"), row.get("scheme_id"))
        if key in adjudicated:
            raise ValueError(f"Duplicate adjudicated annotation for {key}")
        adjudicated[key] = relevance
    return adjudicated


def _avg(values):
    values = [value for value in values if value is not None and math.isfinite(value)]
    return round(sum(values) / len(values), 4) if values else None


def main():
    candidate_rows = _load_jsonl(EVAL / "annotation_candidates.jsonl")
    annotation_path = EVAL / "annotations.jsonl"
    annotation_rows = _load_jsonl(annotation_path) if annotation_path.exists() else []
    annotation_validation = validate_annotation_rows(candidate_rows, annotation_rows)
    labels = _validate_annotations(annotation_rows)
    five_factor_ablation = run_five_factor_leave_one_out(candidate_rows, factor_weights=None)
    by_query = defaultdict(list)
    for row in candidate_rows:
        by_query[row["query_id"]].append(row)

    scheme_ids = sorted({row["scheme_id"] for row in candidate_rows})
    client = MongoClient("mongodb://localhost:27017/", serverSelectionTimeoutMS=3000)
    try:
        collection = client["policy_db"]["schemes"]
        scheme_by_id = {row["_id"]: row for row in collection.find({"_id": {"$in": scheme_ids}})}
    finally:
        client.close()
    doc_agent = DocumentValidationAgent(llm=None)
    schemes_by_string_id = {str(scheme_id): scheme for scheme_id, scheme in scheme_by_id.items()}
    benchmark_query_id = sorted(by_query)[0] if by_query else None
    benchmark_rows = [
        row for row in by_query.get(benchmark_query_id, [])
        if row["scheme_id"] in schemes_by_string_id
    ]
    burden_lookup = _burden_lookup_factory(doc_agent)

    def benchmark_sample_ranking():
        candidates = [
            RankingCandidate(
                scheme_id=row["scheme_id"],
                scheme={"scheme_id": row["scheme_id"], **schemes_by_string_id[row["scheme_id"]]},
                existing_score=float(row["raw_retrieval_score"]),
            )
            for row in benchmark_rows
        ]
        return rank_schemes(candidates, burden_lookup=burden_lookup)

    ranking_performance = benchmark_ranking(benchmark_sample_ranking, warmups=1, repeats=10) if benchmark_rows else {
        "status": "unavailable", "reason": "No benchmark query candidates joined to MongoDB scheme records."
    }
    ranking_performance.update({
        "query_id": benchmark_query_id,
        "candidate_count": len(benchmark_rows),
        "profile_provenance": "synthetic annotation scenario",
        "data_provenance": "actual stored retrieval candidate scores and MongoDB scheme rows",
    })

    variants_by_query = {}
    burdens_by_query = {}
    sensitivity_overlaps = []
    alpha_grid = (0.5, 0.6, 0.7, 0.8, 0.9)
    burden_weights = (
        {"documents": .45, "effort": .25, "registration": .15, "conflict": .15},
        {"documents": .60, "effort": .20, "registration": .10, "conflict": .10},
        {"documents": .30, "effort": .40, "registration": .15, "conflict": .15},
    )

    for query_id, rows in by_query.items():
        candidates, burden_map = [], {}
        for row in rows:
            scheme = scheme_by_id.get(row["scheme_id"])
            if not scheme:
                continue
            scheme = {**scheme, "scheme_id": row["scheme_id"]}
            docs = required_documents_from_agent(doc_agent, row["scheme_id"], scheme.get("documents_required_text", ""))
            burden = compute_application_burden(scheme, docs, set())
            candidate = RankingCandidate(row["scheme_id"], scheme, float(row["raw_retrieval_score"]))
            candidates.append(candidate)
            burden_map[row["scheme_id"]] = burden

        variants = {}
        for name, config in ABLATION_VARIANTS.items():
            ranked = rank_schemes(candidates, lambda s: burden_map[s["scheme_id"]], alpha=config["alpha"], beta=config["beta"])
            if config["weights"] is not None:
                for item in ranked:
                    score = compute_readiness_contribution(item.burden, ConflictSignal(), config["weights"])
                    item.readiness_score = score
                    item.extended_score = config["alpha"] * item.normalized_suitability + config["beta"] * score if score is not None else item.normalized_suitability
                ranked.sort(key=lambda x: (-x.extended_score, -x.normalized_suitability, x.scheme_id))
            variants[name] = ranked
        variants_by_query[query_id] = variants
        burdens_by_query[query_id] = burden_distribution(variants["full_extended_model"], 10)

        reference = [r.scheme_id for r in variants["full_extended_model"][:10]]
        for alpha in alpha_grid:
            for weights in burden_weights:
                ranked = rank_schemes(candidates, lambda s: burden_map[s["scheme_id"]], alpha=alpha, beta=1-alpha)
                for item in ranked:
                    score = compute_readiness_contribution(item.burden, ConflictSignal(), weights)
                    item.readiness_score = score
                    item.extended_score = alpha * item.normalized_suitability + (1-alpha) * score if score is not None else item.normalized_suitability
                ranked.sort(key=lambda x: (-x.extended_score, -x.normalized_suitability, x.scheme_id))
                top = {r.scheme_id for r in ranked[:10]}
                sensitivity_overlaps.append(len(top & set(reference)) / max(1, len(reference)))

    variant_summary = {}
    for name in ABLATION_VARIANTS:
        variant_summary[name] = {"top10_burden_average": {}, "quality_metrics": None}
        keys = set().union(*(burdens_by_query[q].keys() for q in burdens_by_query)) if burdens_by_query else set()
        for key in keys:
            variant_summary[name]["top10_burden_average"][key] = _avg([burden_distribution(variants_by_query[q][name], 10).get(key) for q in variants_by_query])
        if labels:
            query_metrics = []
            for query_id, variants in variants_by_query.items():
                query_labels = {sid: label for (qid, sid), label in labels.items() if qid == query_id}
                if not query_labels:
                    continue
                order = [r.scheme_id for r in variants[name]]
                query_metrics.append({
                    f"precision@{k}": precision_at_k(order, query_labels, k)
                    for k in K_VALUES if len(order) >= k
                } | {
                    f"ndcg@{k}": ndcg_at_k(order, query_labels, k)
                    for k in K_VALUES if len(order) >= k
                })
            metric_names = sorted(set().union(*(m.keys() for m in query_metrics))) if query_metrics else []
            variant_summary[name]["quality_metrics"] = {metric: _avg([m.get(metric) for m in query_metrics]) for metric in metric_names}

    result = {
        "candidate_query_count": len(by_query),
        "candidate_count": len(candidate_rows),
        "adjudicated_query_scheme_labels": len(labels),
        "annotation_validation": annotation_validation,
        "queries_with_any_adjudicated_label": len({q for q, _ in labels}),
        "five_factor_leave_one_out": five_factor_ablation,
        "ranking_performance": ranking_performance,
        "member1_conflicts": "unknown: no Member 1 workflow snapshots supplied to this evaluation run; the adapter exists but there is no authenticated owner context here",
        "registration_status": "unknown unless scheme text states a requirement; no citizen registration store",
        "ablation_variants": variant_summary,
        "sensitivity": {
            "alpha_values": list(alpha_grid),
            "burden_weight_sets": list(burden_weights),
            "mean_top10_overlap_vs_default": _avg(sensitivity_overlaps),
            "query_variant_comparisons": len(sensitivity_overlaps),
            "interpretation": "stability/descriptive only; not quality evidence without adjudicated labels",
        },
        "evaluation_metrics": "blocked until adjudicated relevance annotations exist" if not labels else "computed above from adjudicated labels",
        "limitations": ["Candidate pool includes retrieval top-25 only", "Queries use synthetic profile scenarios", "No ground-truth relevance labels yet", "Ablation tests available burden components; the five conceptual original factors are not separately scored", "No authenticated Member 1 workflow snapshot or citizen registration progress was supplied to this evaluation run"],
    }
    (EVAL / "evaluation_results.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
