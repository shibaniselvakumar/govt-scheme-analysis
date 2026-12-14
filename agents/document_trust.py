"""Explainable evidence-quality scoring for one uploaded document.

This score measures the quality and traceability of the processing evidence.
It does not verify who issued a document and is not an authenticity decision,
OCR confidence, eligibility result, or scheme-completion score. Only observed
signals are scored; missing signals remain unavailable and are excluded from
the equal-weight mean.
"""

from __future__ import annotations

import math
from typing import Any


def _bounded_confidence(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    value = float(value)
    if not math.isfinite(value):
        return None
    return min(1.0, max(0.0, value))


def score_document_trust(
    *,
    validation_status: str | None,
    validation_confidence: Any = None,
    source_kind: str | None = None,
    source_timestamp: str | None = None,
    source_reference_present: bool = False,
    extracted_evidence: list[dict] | None = None,
    reconciliation: dict | None = None,
    authenticity_status: str | None = None,
) -> dict:
    """Score observed processing evidence, exposing each signal and its source.

    The validator's confidence is combined with its type-recognition result as
    one component, avoiding double counting. ``ocr_confidence`` is also
    returned separately for interpretation. No identity, issuer verification,
    image-quality, or document-set completeness signal is assumed from OCR.
    """
    components: dict[str, dict] = {
        "document_quality": {"score": None, "status": "unavailable", "reason": "No image/document quality metric is implemented."},
        "document_set_completeness": {"score": None, "status": "unavailable", "reason": "Required document-set completeness is not independently measured by the per-upload scorer."},
        "authenticity": {"score": None, "status": "unavailable", "reason": "Issuer or cryptographic verification is not available."},
    }

    validation_confidence_value = _bounded_confidence(validation_confidence)
    if validation_status == "PASS":
        validation_score = validation_confidence_value if validation_confidence_value is not None else 1.0
        components["type_validation"] = {
            "score": validation_score,
            "status": "measured",
            "recognizer_confidence": validation_confidence_value,
            "reason": "Document type/content recognition and its confidence; this is not issuer authenticity.",
        }
    elif validation_status == "FAIL":
        components["type_validation"] = {
            "score": 0.0, "status": "measured", "recognizer_confidence": validation_confidence_value,
            "reason": "Document type/content recognition failed; this is not issuer authenticity.",
        }
    else:
        components["type_validation"] = {"score": None, "status": "unavailable", "reason": "No recognized validation result."}

    if source_kind == "document_upload" and source_timestamp and source_reference_present:
        components["upload_provenance"] = {
            "score": 1.0,
            "status": "measured",
            "reason": "File was received and referenced by this application at the recorded time; issuer is not verified.",
        }
    else:
        components["upload_provenance"] = {
            "score": None,
            "status": "unavailable",
            "reason": "A server-recorded upload source, timestamp, and file reference are required.",
        }

    evidence = extracted_evidence if isinstance(extracted_evidence, list) else []
    extraction_scores = [
        value for item in evidence if isinstance(item, dict)
        if (value := _bounded_confidence(item.get("confidence"))) is not None
    ]
    components["structured_extraction"] = {
        "score": round(sum(extraction_scores) / len(extraction_scores), 4) if extraction_scores else None,
        "status": "measured" if extraction_scores else "unavailable",
        "reason": "Mean parser confidence for extracted structured values; unavailable when no values were extracted.",
    }

    attrs = (reconciliation or {}).get("attributes", []) if isinstance(reconciliation, dict) else []
    consistency_values = []
    state_score = {"consistent": 1.0, "benign": 1.0, "conflicting": 0.0}
    for item in attrs:
        if isinstance(item, dict) and item.get("status") in state_score:
            consistency_values.append(state_score[item["status"]])
    components["internal_consistency"] = {
        "score": round(sum(consistency_values) / len(consistency_values), 4) if consistency_values else None,
        "status": "measured" if consistency_values else "unavailable",
        "reason": "Compared extracted attributes against profile values; missing and non-comparable attributes are not scored.",
    }

    available = [item["score"] for item in components.values() if isinstance(item.get("score"), (int, float))]
    return {
        "score": round(sum(available) / len(available), 4) if available else None,
        "status": "measured_heuristic" if available else "unavailable",
        "components": components,
        "ocr_confidence": validation_confidence_value,
        # No issuer-backed verification mechanism currently exists; a caller
        # supplied string cannot promote a document to authentic.
        "authenticity_verified": False,
        "authenticity_status": "not_verified" if authenticity_status == "not_verified" else "unknown",
        "interpretation": "Evidence-processing quality and provenance only; not proof of authenticity, eligibility, or completion readiness.",
        "aggregation": "Equal-weight mean of measured components only; unavailable signals are omitted.",
    }
