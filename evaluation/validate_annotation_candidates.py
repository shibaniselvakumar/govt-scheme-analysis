"""Validate retrieval candidates and summarize measured score distributions."""

import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EVAL = ROOT / "evaluation"


def quantiles(values):
    ordered = sorted(values)
    def at(p):
        return ordered[round(p * (len(ordered) - 1))]
    return {"count": len(ordered), "min": ordered[0], "p25": at(.25), "median": at(.5), "p75": at(.75), "p95": at(.95), "max": ordered[-1]}


def main():
    rows = [json.loads(line) for line in (EVAL / "annotation_candidates.jsonl").read_text(encoding="utf-8").splitlines() if line.strip()]
    if not rows:
        raise ValueError("No annotation candidates found")
    pairs = [(r["query_id"], r["scheme_id"]) for r in rows]
    if len(pairs) != len(set(pairs)):
        raise ValueError("Duplicate (query_id, scheme_id) candidate rows")
    query_split = {}
    query_text = {}
    scheme_names = {}
    by_query = {}
    for row in rows:
        for field in ("query_id", "query_text", "scheme_id", "scheme_name", "retrieval_rank", "raw_retrieval_score", "split", "relevance", "eligibility", "annotation_status", "adjudication_status"):
            if field not in row:
                raise ValueError(f"Missing {field} in row {row}")
        if not math.isfinite(float(row["raw_retrieval_score"])):
            raise ValueError(f"Non-finite score for {row['query_id']} {row['scheme_id']}")
        if row["relevance"] is not None or row["eligibility"] != "unknown" or row["annotation_status"] != "pending_human_review" or row["adjudication_status"] != "pending":
            raise ValueError(f"Candidate file must not contain system-generated ground truth: {row['query_id']} {row['scheme_id']}")
        component_scores = row.get("component_scores")
        expected_factors = {"relevance", "profile_alignment", "eligibility", "document_trust", "completion_readiness"}
        if not isinstance(component_scores, dict) or set(component_scores) != expected_factors:
            raise ValueError(f"Candidate lacks the five explicitly-statused factors: {row['query_id']} {row['scheme_id']}")
        for factor in expected_factors:
            component = component_scores[factor]
            if not isinstance(component, dict) or "score" not in component or "status" not in component:
                raise ValueError(f"Malformed component score {factor}: {row['query_id']} {row['scheme_id']}")
            score = component["score"]
            if score is not None and (not isinstance(score, (int, float)) or not math.isfinite(score) or not 0 <= score <= 1):
                raise ValueError(f"Invalid normalized factor value {factor}: {row['query_id']} {row['scheme_id']}")
        relevance_raw = component_scores["relevance"].get("raw_score")
        profile_raw = component_scores["profile_alignment"].get("raw_score")
        if not isinstance(relevance_raw, (int, float)) or not isinstance(profile_raw, (int, float)):
            raise ValueError(f"Measured retrieval components must include raw contributions: {row['query_id']} {row['scheme_id']}")
        if not math.isclose(float(relevance_raw) + float(profile_raw), float(row["raw_retrieval_score"]), rel_tol=1e-9, abs_tol=1e-9):
            raise ValueError(f"Component contributions do not reconstruct retrieval score: {row['query_id']} {row['scheme_id']}")
        qid = row["query_id"]
        if qid in query_split and query_split[qid] != row["split"]:
            raise ValueError(f"Query leakage across splits for {qid}")
        if qid in query_text and query_text[qid] != row["query_text"]:
            raise ValueError(f"Inconsistent query text for {qid}")
        if row["scheme_id"] in scheme_names and scheme_names[row["scheme_id"]] != row["scheme_name"]:
            raise ValueError(f"Inconsistent name for {row['scheme_id']}")
        query_split[qid], query_text[qid] = row["split"], row["query_text"]
        scheme_names[row["scheme_id"]] = row["scheme_name"]
        by_query.setdefault(qid, []).append(row)
    for qid, group in by_query.items():
        ranks = sorted(row["retrieval_rank"] for row in group)
        if ranks != list(range(1, len(group) + 1)):
            raise ValueError(f"Non-contiguous or duplicate ranks for {qid}: {ranks}")

    scores = {field: quantiles([float(row[field]) for row in rows if row.get(field) is not None])
              for field in ("raw_retrieval_score", "semantic_score", "profile_score")}
    scores["raw_retrieval_score"]["fraction_at_or_above_2_4"] = round(sum(float(r["raw_retrieval_score"]) >= 2.4 for r in rows) / len(rows), 4)
    normalized = [max(0.0, min(1.0, float(row["raw_retrieval_score"]) / 2.4)) for row in rows]
    scores["current_normalized_suitability"] = quantiles(normalized)
    result = {
        "dataset": "annotation_candidates.jsonl",
        "query_count": len(by_query),
        "candidate_count": len(rows),
        "unique_scheme_count": len({row["scheme_id"] for row in rows}),
        "split_query_counts": {split: sum(value == split for value in query_split.values()) for split in ("train", "dev", "test")},
        "duplicate_query_scheme_pairs": 0,
        "label_status_counts": {"pending": sum(row["relevance"] is None for row in rows), "labeled": sum(row["relevance"] is not None for row in rows)},
        "score_distributions": scores,
        "provenance": "actual PolicyRetrieverAgent outputs over MongoDB schemes and local FAISS/embedding model; profile inputs are synthetic scenarios",
        "limitations": ["No human relevance or eligibility labels", "Scores cover top-25 retrieval candidates, not all 3,400 schemes", "Composite relevance/profile score is not a calibrated probability", "Only three exposed numeric fields can be summarized; document trust and pathway readiness are not separately scored by the retriever"],
    }
    (EVAL / "score_distribution.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
