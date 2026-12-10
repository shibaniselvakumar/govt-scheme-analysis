"""Validate candidate/annotation joins, schema fields, duplicates and splits."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EVAL = ROOT / "evaluation"
RELEVANCE = {0, 1, 2, None}
ELIGIBILITY = {"eligible", "ineligible", "unknown"}
SPLITS = {"train", "dev", "test"}
STATUSES = {"pending_human_review", "annotated", "adjudicated"}


def validate_annotation_rows(candidates, annotations):
    candidates_by_pair = {(row["query_id"], row["scheme_id"]): row for row in candidates}
    seen_annotators, seen_adjudicated = set(), set()
    for row in annotations:
        required = {"query_id", "query_text", "scheme_id", "relevance", "eligibility", "evidence_fields", "annotator_id", "annotation_date", "split", "annotation_status", "adjudication_status"}
        missing = required - row.keys()
        if missing:
            raise ValueError(f"Annotation missing fields: {sorted(missing)}")
        pair = (row["query_id"], row["scheme_id"])
        candidate = candidates_by_pair.get(pair)
        if candidate is None:
            raise ValueError(f"Annotation does not match a retrieved candidate: {pair}")
        if row["query_text"] != candidate["query_text"] or row["split"] != candidate["split"]:
            raise ValueError(f"Annotation query text/split mismatch: {pair}")
        if row["split"] not in SPLITS or row["eligibility"] not in ELIGIBILITY or row["relevance"] not in RELEVANCE:
            raise ValueError(f"Invalid enum/relevance value: {row}")
        if row["annotation_status"] not in STATUSES or row["adjudication_status"] not in {"pending", "resolved"}:
            raise ValueError(f"Invalid annotation status: {row}")
        if not isinstance(row["evidence_fields"], list) or any(not isinstance(x, str) for x in row["evidence_fields"]):
            raise ValueError(f"Invalid evidence_fields: {row}")
        if row["annotation_status"] in {"annotated", "adjudicated"} and (row["relevance"] is None or not row["annotator_id"]):
            raise ValueError(f"Completed annotation requires label and annotator: {pair}")
        annotator_key = (*pair, row["annotator_id"])
        if annotator_key in seen_annotators:
            raise ValueError(f"Duplicate annotator annotation: {annotator_key}")
        seen_annotators.add(annotator_key)
        if row["annotation_status"] == "adjudicated" or row["adjudication_status"] == "resolved":
            if row["adjudication_status"] != "resolved" or row["annotation_status"] != "adjudicated":
                raise ValueError(f"Adjudication status/annotation status disagree: {pair}")
            if pair in seen_adjudicated:
                raise ValueError(f"Duplicate adjudicated ground truth: {pair}")
            if not isinstance(row.get("adjudication"), dict) or not row["adjudication"].get("adjudicator_id") or row["adjudication"].get("label") not in {0, 1, 2}:
                raise ValueError(f"Resolved adjudication requires adjudicator and label: {pair}")
            seen_adjudicated.add(pair)
    return {
        "annotation_rows": len(annotations),
        "annotator_rows": len(seen_annotators),
        "adjudicated_query_scheme_pairs": len(seen_adjudicated),
        "pending_candidate_pairs": len(candidates_by_pair) - len(seen_adjudicated),
    }


def main():
    candidates = [json.loads(line) for line in (EVAL / "annotation_candidates.jsonl").read_text(encoding="utf-8").splitlines() if line.strip()]
    path = EVAL / "annotations.jsonl"
    annotations = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()] if path.exists() else []
    print(json.dumps(validate_annotation_rows(candidates, annotations), indent=2))


if __name__ == "__main__":
    main()
