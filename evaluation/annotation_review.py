"""Human-review CSV workflow; never writes to annotations.jsonl by default.

Usage from the repository root:
  python -m evaluation.annotation_review export-template
  python -m evaluation.annotation_review import-csv evaluation/annotation_review_template.csv
  python -m evaluation.annotation_review disagreements evaluation/human_annotations_import.jsonl
"""

import argparse
import csv
import json
from collections import defaultdict
from datetime import date
from pathlib import Path

from evaluation.validate_annotations import validate_annotation_rows

ROOT = Path(__file__).resolve().parents[1]
EVAL = ROOT / "evaluation"
TEMPLATE = EVAL / "annotation_review_template.csv"
IMPORT_OUTPUT = EVAL / "human_annotations_import.jsonl"
CSV_FIELDS = [
    "query_id", "query_text", "scheme_id", "scheme_name", "split",
    "profile_scenario", "retrieval_rank_context_only", "retrieval_score_context_only",
    "suggested_relevance_context_only", "suggested_eligibility_context_only",
    "suggestion_confidence_context_only", "suggestion_evidence_fields_context_only",
    "suggestion_reason_context_only", "human_relevance", "human_eligibility",
    "evidence_fields", "reviewer_notes", "annotator_id", "annotation_date",
    "adjudicated_relevance", "adjudicator_id", "adjudication_rationale",
]


def _load_jsonl(path: Path) -> list[dict]:
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def export_template(output: Path = TEMPLATE) -> dict:
    candidates = _load_jsonl(EVAL / "annotation_candidates.jsonl")
    suggestions_path = EVAL / "automated_annotation_suggestions.jsonl"
    suggestions = _load_jsonl(suggestions_path) if suggestions_path.exists() else []
    by_pair = {(row.get("query_id"), row.get("scheme_id")): row for row in suggestions}
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=CSV_FIELDS)
        writer.writeheader()
        for candidate in candidates:
            suggestion = by_pair.get((candidate["query_id"], candidate["scheme_id"]), {})
            writer.writerow({
                "query_id": candidate["query_id"],
                "query_text": candidate["query_text"],
                "scheme_id": candidate["scheme_id"],
                "scheme_name": candidate.get("scheme_name", ""),
                "split": candidate["split"],
                "profile_scenario": json.dumps(candidate.get("profile_scenario", {}), ensure_ascii=False),
                "retrieval_rank_context_only": candidate.get("retrieval_rank", ""),
                "retrieval_score_context_only": candidate.get("raw_retrieval_score", ""),
                "suggested_relevance_context_only": suggestion.get("suggested_relevance", ""),
                "suggested_eligibility_context_only": suggestion.get("suggested_eligibility", ""),
                "suggestion_confidence_context_only": suggestion.get("confidence", ""),
                "suggestion_evidence_fields_context_only": ";".join(
                    dict.fromkeys(item.get("field", "") for item in suggestion.get("supporting_evidence", [])
                                  + suggestion.get("contradicting_or_cautionary_evidence", []) if item.get("field"))
                ),
                "suggestion_reason_context_only": suggestion.get("reason", ""),
                "human_relevance": "", "human_eligibility": "", "evidence_fields": "",
                "reviewer_notes": "", "annotator_id": "", "annotation_date": "",
                "adjudicated_relevance": "", "adjudicator_id": "", "adjudication_rationale": "",
            })
    return {"candidate_rows": len(candidates), "output": str(output), "ground_truth_modified": False}


def import_csv(input_path: Path, output_path: Path = IMPORT_OUTPUT) -> dict:
    if output_path.resolve() == (EVAL / "annotations.jsonl").resolve():
        raise ValueError("Refusing to write directly to annotations.jsonl; review and merge the import file explicitly.")
    candidates = _load_jsonl(EVAL / "annotation_candidates.jsonl")
    rows = []
    with input_path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        required_headers = {"query_id", "query_text", "scheme_id", "split", "human_relevance", "human_eligibility", "evidence_fields", "annotator_id", "annotation_date"}
        missing = required_headers - set(reader.fieldnames or [])
        if missing:
            raise ValueError(f"Review CSV missing columns: {sorted(missing)}")
        for line_number, row in enumerate(reader, start=2):
            relevance_text = (row.get("human_relevance") or "").strip()
            eligibility = (row.get("human_eligibility") or "").strip()
            if not relevance_text and not eligibility:
                continue
            if not relevance_text or not eligibility:
                raise ValueError(f"Row {line_number}: enter both human_relevance and human_eligibility, or leave both blank.")
            try:
                relevance = int(relevance_text)
            except ValueError as exc:
                raise ValueError(f"Row {line_number}: human_relevance must be 0, 1, or 2.") from exc
            if relevance not in {0, 1, 2}:
                raise ValueError(f"Row {line_number}: human_relevance must be 0, 1, or 2.")
            evidence_fields = [value.strip() for value in (row.get("evidence_fields") or "").split(";") if value.strip()]
            if not evidence_fields:
                raise ValueError(f"Row {line_number}: cite one or more source evidence_fields separated by semicolons.")
            annotator_id = (row.get("annotator_id") or "").strip()
            annotation_date = (row.get("annotation_date") or "").strip()
            if not annotator_id or not annotation_date:
                raise ValueError(f"Row {line_number}: annotator_id and annotation_date are required.")
            try:
                date.fromisoformat(annotation_date)
            except ValueError as exc:
                raise ValueError(f"Row {line_number}: annotation_date must use ISO YYYY-MM-DD format.") from exc
            annotation = {
                "query_id": row["query_id"].strip(), "query_text": row["query_text"].strip(),
                "scheme_id": row["scheme_id"].strip(), "relevance": relevance,
                "eligibility": eligibility, "evidence_fields": evidence_fields,
                "annotator_id": annotator_id, "annotation_date": annotation_date,
                "split": row["split"].strip(), "annotation_status": "annotated",
                "adjudication_status": "pending", "reviewer_notes": (row.get("reviewer_notes") or "").strip() or None,
            }
            adjudicated_text = (row.get("adjudicated_relevance") or "").strip()
            adjudicator_id = (row.get("adjudicator_id") or "").strip()
            rationale = (row.get("adjudication_rationale") or "").strip()
            if any((adjudicated_text, adjudicator_id, rationale)):
                if adjudicated_text not in {"0", "1", "2"} or not adjudicator_id or not rationale:
                    raise ValueError(f"Row {line_number}: adjudication needs label 0/1/2, adjudicator_id, and rationale.")
                annotation["annotation_status"] = "adjudicated"
                annotation["adjudication_status"] = "resolved"
                annotation["adjudication"] = {
                    "label": int(adjudicated_text), "adjudicator_id": adjudicator_id,
                    "rationale": rationale,
                }
            rows.append(annotation)
    validation = validate_annotation_rows(candidates, rows)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text("".join(json.dumps(row, ensure_ascii=False) + "\n" for row in rows), encoding="utf-8")
    return {**validation, "import_rows": len(rows), "output": str(output_path), "annotations_jsonl_modified": False}


def disagreement_report(input_path: Path) -> dict:
    rows = _load_jsonl(input_path)
    by_pair = defaultdict(list)
    for row in rows:
        if row.get("annotation_status") != "adjudicated":
            by_pair[(row.get("query_id"), row.get("scheme_id"))].append(row)
    disagreements = []
    for (query_id, scheme_id), items in sorted(by_pair.items()):
        labels = {row.get("relevance") for row in items if row.get("annotator_id")}
        eligibilities = {row.get("eligibility") for row in items if row.get("annotator_id")}
        if len(labels) > 1 or len(eligibilities) > 1:
            disagreements.append({
                "query_id": query_id, "scheme_id": scheme_id,
                "annotators": [row.get("annotator_id") for row in items],
                "relevance_labels": sorted(labels), "eligibility_labels": sorted(eligibilities),
                "status": "requires_adjudication",
            })
    return {"annotation_rows": len(rows), "annotated_pairs": len(by_pair), "disagreements": disagreements}


def progress_report(input_path: Path = EVAL / "annotations.jsonl") -> dict:
    candidates = _load_jsonl(EVAL / "annotation_candidates.jsonl")
    annotations = _load_jsonl(input_path) if input_path.exists() else []
    candidate_pairs = {(row["query_id"], row["scheme_id"]) for row in candidates}
    annotated_pairs = {
        (row["query_id"], row["scheme_id"]) for row in annotations
        if row.get("annotation_status") in {"annotated", "adjudicated"}
    }
    adjudicated_pairs = {
        (row["query_id"], row["scheme_id"]) for row in annotations
        if row.get("annotation_status") == "adjudicated" and row.get("adjudication_status") == "resolved"
    }
    disagreements = disagreement_report(input_path)["disagreements"] if input_path.exists() else []
    return {
        "candidate_pairs": len(candidate_pairs),
        "annotated_pairs": len(annotated_pairs),
        "adjudicated_pairs": len(adjudicated_pairs),
        "annotation_pending_pairs": len(candidate_pairs - annotated_pairs),
        "adjudication_pending_pairs": len(candidate_pairs - adjudicated_pairs),
        "disagreement_pairs": len(disagreements),
        "annotation_rows": len(annotations),
        "source": str(input_path),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    subparsers = parser.add_subparsers(dest="command", required=True)
    export_parser = subparsers.add_parser("export-template")
    export_parser.add_argument("--output", type=Path, default=TEMPLATE)
    import_parser = subparsers.add_parser("import-csv")
    import_parser.add_argument("input", type=Path)
    import_parser.add_argument("--output", type=Path, default=IMPORT_OUTPUT)
    disagreements_parser = subparsers.add_parser("disagreements")
    disagreements_parser.add_argument("input", type=Path, nargs="?", default=IMPORT_OUTPUT)
    progress_parser = subparsers.add_parser("progress")
    progress_parser.add_argument("input", type=Path, nargs="?", default=EVAL / "annotations.jsonl")
    args = parser.parse_args()
    if args.command == "export-template":
        result = export_template(args.output)
    elif args.command == "import-csv":
        result = import_csv(args.input, args.output)
    elif args.command == "disagreements":
        result = disagreement_report(args.input)
    else:
        result = progress_report(args.input)
    print(json.dumps(result, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
