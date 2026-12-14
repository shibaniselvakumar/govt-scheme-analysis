import pytest

from evaluation.run_evaluation import _validate_annotations
from evaluation.validate_annotations import validate_annotation_rows


def _candidate():
    return {"query_id": "Q1", "scheme_id": "S1", "query_text": "Need farm help", "split": "train"}


def _annotation():
    return {
        "query_id": "Q1", "query_text": "Need farm help", "scheme_id": "S1",
        "relevance": 2, "eligibility": "unknown", "evidence_fields": ["description"],
        "annotator_id": "ann-a", "annotation_date": "2026-12-08", "split": "train",
        "annotation_status": "annotated", "adjudication_status": "pending",
    }


def test_annotation_validation_accepts_independent_pending_adjudication():
    assert validate_annotation_rows([_candidate()], [_annotation()])["pending_candidate_pairs"] == 1


def test_annotation_validation_rejects_rows_not_in_candidate_pool():
    row = _annotation()
    row["scheme_id"] = "S2"
    with pytest.raises(ValueError, match="does not match"):
        validate_annotation_rows([_candidate()], [row])


def test_annotation_validation_rejects_duplicate_annotator_rows():
    with pytest.raises(ValueError, match="Duplicate annotator"):
        validate_annotation_rows([_candidate()], [_annotation(), _annotation()])


def test_quality_metrics_use_adjudicated_label_not_first_annotators_label():
    row = _annotation()
    row.update({
        "annotation_status": "adjudicated", "adjudication_status": "resolved",
        "adjudication": {"label": 0, "adjudicator_id": "chief-reviewer", "rationale": "not related"},
    })
    assert _validate_annotations([row]) == {("Q1", "S1"): 0}
