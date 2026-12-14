import csv
import json

import pytest

from evaluation import annotation_review


def _write_jsonl(path, rows):
    path.write_text("".join(json.dumps(row) + "\n" for row in rows), encoding="utf-8")


def test_template_exports_blank_human_fields_and_context_only_machine_suggestions(tmp_path, monkeypatch):
    eval_dir = tmp_path / "evaluation"
    eval_dir.mkdir()
    _write_jsonl(eval_dir / "annotation_candidates.jsonl", [{
        "query_id": "Q1", "query_text": "Need farm help", "scheme_id": "S1",
        "scheme_name": "Farm support", "split": "train", "profile_scenario": {"state": "X"},
        "retrieval_rank": 1, "raw_retrieval_score": 0.8,
    }])
    _write_jsonl(eval_dir / "automated_annotation_suggestions.jsonl", [{
        "query_id": "Q1", "scheme_id": "S1", "suggested_relevance": 2,
        "suggested_eligibility": "unknown", "confidence": "low", "reason": "Needs review",
        "supporting_evidence": [{"field": "description", "value": "text"}],
        "contradicting_or_cautionary_evidence": [],
    }])
    monkeypatch.setattr(annotation_review, "EVAL", eval_dir)
    output = tmp_path / "review.csv"

    result = annotation_review.export_template(output)

    with output.open(encoding="utf-8", newline="") as stream:
        row = next(csv.DictReader(stream))
    assert result["candidate_rows"] == 1
    assert row["human_relevance"] == row["human_eligibility"] == ""
    assert row["suggested_relevance_context_only"] == "2"
    assert row["retrieval_score_context_only"] == "0.8"


def test_csv_import_creates_review_import_without_touching_ground_truth(tmp_path, monkeypatch):
    eval_dir = tmp_path / "evaluation"
    eval_dir.mkdir()
    _write_jsonl(eval_dir / "annotation_candidates.jsonl", [{
        "query_id": "Q1", "query_text": "Need farm help", "scheme_id": "S1", "split": "train",
    }])
    ground_truth = eval_dir / "annotations.jsonl"
    ground_truth.write_text("", encoding="utf-8")
    monkeypatch.setattr(annotation_review, "EVAL", eval_dir)
    input_csv = tmp_path / "completed.csv"
    with input_csv.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=annotation_review.CSV_FIELDS)
        writer.writeheader()
        writer.writerow({
            "query_id": "Q1", "query_text": "Need farm help", "scheme_id": "S1", "split": "train",
            "human_relevance": "2", "human_eligibility": "unknown", "evidence_fields": "description; benefits_text",
            "annotator_id": "reviewer-1", "annotation_date": "2026-12-14",
        })
    output = tmp_path / "import.jsonl"

    result = annotation_review.import_csv(input_csv, output)

    imported = json.loads(output.read_text(encoding="utf-8"))
    assert result["import_rows"] == 1
    assert imported["annotation_status"] == "annotated"
    assert imported["evidence_fields"] == ["description", "benefits_text"]
    assert ground_truth.read_text(encoding="utf-8") == ""


def test_import_refuses_annotations_jsonl_and_disagreement_report_flags_conflict(tmp_path, monkeypatch):
    eval_dir = tmp_path / "evaluation"
    eval_dir.mkdir()
    _write_jsonl(eval_dir / "annotation_candidates.jsonl", [{
        "query_id": "Q1", "query_text": "Need farm help", "scheme_id": "S1", "split": "train",
    }])
    monkeypatch.setattr(annotation_review, "EVAL", eval_dir)
    input_csv = tmp_path / "empty.csv"
    with input_csv.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=annotation_review.CSV_FIELDS)
        writer.writeheader()
    with pytest.raises(ValueError, match="Refusing to write directly"):
        annotation_review.import_csv(input_csv, eval_dir / "annotations.jsonl")

    records = [
        {"query_id": "Q1", "scheme_id": "S1", "annotator_id": "A", "annotation_status": "annotated", "relevance": 0, "eligibility": "unknown"},
        {"query_id": "Q1", "scheme_id": "S1", "annotator_id": "B", "annotation_status": "annotated", "relevance": 2, "eligibility": "eligible"},
    ]
    path = tmp_path / "annotations.jsonl"
    _write_jsonl(path, records)
    report = annotation_review.disagreement_report(path)
    assert len(report["disagreements"]) == 1
    assert report["disagreements"][0]["status"] == "requires_adjudication"


def test_progress_reports_annotated_and_adjudicated_pairs_separately(tmp_path, monkeypatch):
    eval_dir = tmp_path / "evaluation"
    eval_dir.mkdir()
    _write_jsonl(eval_dir / "annotation_candidates.jsonl", [
        {"query_id": "Q1", "query_text": "Need help", "scheme_id": f"S{i}", "split": "train"}
        for i in range(2)
    ])
    monkeypatch.setattr(annotation_review, "EVAL", eval_dir)
    annotations_path = tmp_path / "reviewer.jsonl"
    _write_jsonl(annotations_path, [{
        "query_id": "Q1", "scheme_id": "S0", "annotator_id": "A",
        "annotation_status": "annotated", "adjudication_status": "pending",
    }])

    report = annotation_review.progress_report(annotations_path)

    assert report["candidate_pairs"] == 2
    assert report["annotated_pairs"] == 1
    assert report["adjudicated_pairs"] == 0
    assert report["annotation_pending_pairs"] == 1
    assert report["adjudication_pending_pairs"] == 2


def test_csv_import_rejects_non_iso_annotation_date(tmp_path, monkeypatch):
    eval_dir = tmp_path / "evaluation"
    eval_dir.mkdir()
    _write_jsonl(eval_dir / "annotation_candidates.jsonl", [{
        "query_id": "Q1", "query_text": "Need farm help", "scheme_id": "S1", "split": "train",
    }])
    monkeypatch.setattr(annotation_review, "EVAL", eval_dir)
    input_csv = tmp_path / "invalid.csv"
    with input_csv.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=annotation_review.CSV_FIELDS)
        writer.writeheader()
        writer.writerow({
            "query_id": "Q1", "query_text": "Need farm help", "scheme_id": "S1", "split": "train",
            "human_relevance": "1", "human_eligibility": "unknown", "evidence_fields": "description",
            "annotator_id": "reviewer-1", "annotation_date": "14/12/2026",
        })
    with pytest.raises(ValueError, match="ISO YYYY-MM-DD"):
        annotation_review.import_csv(input_csv, tmp_path / "import.jsonl")
