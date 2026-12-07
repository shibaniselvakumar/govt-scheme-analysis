"""Reproducibly generate labeled M1 cases and evaluate the live deterministic pipeline."""
from __future__ import annotations

import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from agents.adaptive_orchestrator import choose_workflow_action
from agents.evidence_reconciliation import (
    assess_decision_relevance,
    extract_structured_evidence,
    reconcile_profile_evidence,
)

DATASET = Path(__file__).with_name("m1_conflict_cases.json")


def cases():
    rows = []
    for index in range(130):
        group = index % 13
        case_id = f"M1-{index + 1:03d}"
        profile = {"age": 30, "state": "Tamil Nadu", "monthly_income": 10000}
        rule = {"field": "age", "op": "gte", "value": 30, "required": True}
        text = "Age: 30"
        category, classification, relevance, action = "matching", "consistent", "not_relevant", "continue"
        rules_available = True
        evidence_override = None
        if group == 1:
            text = "Age: 28"
            category, classification, relevance, action = "age_threshold_conflict", "conflicting", "relevant", "request_clarification"
            rule["value"] = 29
        elif group == 2:
            profile["age"] = 29
            text = "Age: 30"
            category, classification, relevance, action = "benign_age_near_threshold", "benign", "relevant", "request_clarification"
            rule["value"] = 30
        elif group == 3:
            profile["age"] = 30
            text = "DOB: 01/01/1990"
            category, classification, relevance, action = "dob_age_discrepancy", "conflicting", "relevant", "request_clarification"
            rule["value"] = 33
        elif group == 4:
            profile["state"] = "Orissa"
            text = "State: Odisha"
            rule = {"field": "state", "op": "eq", "value": "Odisha", "required": True}
            category, classification, relevance, action = "state_alias", "consistent", "not_relevant", "continue"
        elif group == 5:
            text = "Applicant annual income: 120000"
            rule = {"field": "annual_income", "op": "lte", "value": 120000, "required": True}
            category, classification, relevance, action = "annual_monthly_equivalent", "consistent", "not_relevant", "continue"
        elif group == 6:
            text = "Applicant annual income: 300000"
            rule = {"field": "annual_income", "op": "lte", "value": 150000, "required": True}
            category, classification, relevance, action = "income_conflict", "conflicting", "relevant", "request_clarification"
        elif group == 7:
            text = "Age: 30\nAge: 35"
            category, classification, relevance, action = "ambiguous", "missing", "unknown", "request_missing_information"
        elif group == 8:
            text = "DOB: 31/02/1990"
            profile["age"] = 30
            category, classification, relevance, action = "invalid", "missing", "unknown", "request_missing_information"
            rule = {"field": "dob", "op": "eq", "value": "1990-01-01", "required": True}
            profile["dob"] = None
        elif group == 9:
            text = "Applicant annual income: 500000"
            category, classification, relevance, action = "income_conflict_no_rule", "conflicting", "unknown", "escalate"
            rules_available = False
        elif group == 10:
            text = ""
            profile["state"] = None
            category, classification, relevance, action = "missing", "missing", "unknown", "request_missing_information"
            rule = {"field": "state", "op": "eq", "value": "Tamil Nadu", "required": True}
        elif group == 11:
            text = "Age: 31"
            category, classification, relevance, action = "benign_not_relevant", "benign", "not_relevant", "continue"
            rule["value"] = 0
        elif group == 12:
            text = ""
            evidence_override = [{
                "attribute": "age", "original_value": "45", "normalized_value": 45,
                "extraction_status": "low_confidence", "confidence": 0.2,
                "unit": None, "source": {"kind": "document_ocr", "document_type": "identity"},
                "timestamp": "2025-01-01T00:00:00Z",
            }]
            category, classification, relevance, action = "low_confidence", "missing", "unknown", "request_missing_information"

        scheme = {"scheme_id": "SYN-1", "canonical_rules": {"logic": "AND", "rules": [rule]} if rules_available else {"logic": "AND", "rules": []}}
        unrelated_scheme = {"scheme_id": "SYN-UNRELATED", "canonical_rules": {"logic": "AND", "rules": [{"field": "age", "op": "lte", "value": 200, "required": True}]}}
        rows.append({
            "case_id": case_id, "category": category, "ocr_text": text, "profile": profile,
            "schemes": [scheme, unrelated_scheme], "expected_classification": classification,
            "expected_decision_relevance": relevance, "expected_workflow_action": action,
            "expected_affected_scheme_ids": ["SYN-1"] if relevance == "relevant" else [],
            "structured_rules_available": rules_available,
            "extracted_evidence_override": evidence_override,
        })
    return rows


def score(expected, predicted, labels):
    # Use per-label macro metrics so all classes contribute equally.
    per = {}
    for label in labels:
        true_pos = sum(e == p == label for e, p in zip(expected, predicted))
        false_pos = sum(e != label and p == label for e, p in zip(expected, predicted))
        false_neg = sum(e == label and p != label for e, p in zip(expected, predicted))
        precision = true_pos / (true_pos + false_pos) if true_pos + false_pos else 0.0
        recall = true_pos / (true_pos + false_neg) if true_pos + false_neg else 0.0
        per[label] = {"precision": precision, "recall": recall, "f1": 2 * precision * recall / (precision + recall) if precision + recall else 0.0}
    macro = {key: sum(item[key] for item in per.values()) / len(per) for key in ("precision", "recall", "f1")}
    matrix = {label: {pred: sum(e == label and p == pred for e, p in zip(expected, predicted)) for pred in labels} for label in labels}
    return {"macro": macro, "per_class": per, "confusion_matrix": matrix}


def evaluate():
    dataset = cases()
    DATASET.write_text(json.dumps({"seed": 606, "count": len(dataset), "cases": dataset}, indent=2), encoding="utf-8")
    predicted_class, expected_class = [], []
    relevance_stats = defaultdict(lambda: {"correct": 0, "total": 0})
    relevance_expected, relevance_predicted = [], []
    actions_expected, actions_predicted = [], []
    affected_correct = 0
    bad_auto_resolve = 0
    unnecessary_clarifications = 0
    adaptive_avoids_full = 0
    categories = Counter()
    for case in dataset:
        categories[case["category"]] += 1
        evidence = case.get("extracted_evidence_override") or extract_structured_evidence(case["ocr_text"], extracted_at="2025-01-01T00:00:00Z")
        reconciliation = reconcile_profile_evidence(case["profile"], evidence, evaluated_at="2025-01-01T00:00:00Z")
        statuses = [item["status"] for item in reconciliation["attributes"]]
        actual_class = "conflicting" if "conflicting" in statuses else "benign" if "benign" in statuses else "consistent" if "consistent" in statuses else "missing"
        relevance = assess_decision_relevance(reconciliation, case["profile"], case["schemes"])
        assessments = [item["assessment"] for item in relevance["schemes"]]
        actual_relevance = "relevant" if "relevant" in assessments else "unknown" if any(x in {"unavailable", "indeterminate"} for x in assessments) else "not_relevant"
        workflow_action = choose_workflow_action(reconciliation, relevance, case["schemes"])["action"]
        predicted_class.append(actual_class)
        expected_class.append(case["expected_classification"])
        relevance_expected.append(case["expected_decision_relevance"])
        relevance_predicted.append(actual_relevance)
        actions_expected.append(case["expected_workflow_action"])
        actions_predicted.append(workflow_action)
        rules_key = "available" if case["structured_rules_available"] else "unavailable"
        relevance_stats[rules_key]["total"] += 1
        relevance_stats[rules_key]["correct"] += actual_relevance == case["expected_decision_relevance"]
        affected_correct += sorted(relevance.get("affected_scheme_ids", [])) == sorted(case["expected_affected_scheme_ids"])
        bad_auto_resolve += case["expected_workflow_action"] in {"request_clarification", "request_missing_information", "escalate"} and workflow_action == "continue"
        fixed_asks = actual_class in {"conflicting", "benign", "missing"}
        unnecessary_clarifications += fixed_asks and case["expected_workflow_action"] in {"continue", "escalate"}
        adaptive_avoids_full += len(relevance.get("affected_scheme_ids", [])) < len(case["schemes"])
    labels = ["consistent", "conflicting", "missing", "benign"]
    report = {
        "case_count": len(dataset), "category_distribution": dict(sorted(categories.items())),
        "classification": score(expected_class, predicted_class, labels),
        "decision_relevance_accuracy": sum(a == b for a, b in zip(relevance_expected, relevance_predicted)) / len(dataset),
        "decision_relevance_by_rule_availability": {key: value["correct"] / value["total"] for key, value in relevance_stats.items()},
        "workflow_action_accuracy": sum(a == b for a, b in zip(actions_expected, actions_predicted)) / len(dataset),
        "affected_scheme_id_accuracy": affected_correct / len(dataset),
        "selective_reevaluation_target_accuracy": affected_correct / len(dataset),
        "unresolved_conflicts_incorrectly_auto_resolved": bad_auto_resolve,
        "fixed_baseline_unnecessary_clarification_requests": unnecessary_clarifications,
        "adaptive_avoided_full_reevaluation_cases": adaptive_avoids_full,
        "baseline": "request clarification for every discrepant or missing classification; reevaluate all candidate schemes",
    }
    print(json.dumps(report, indent=2))
    return report


if __name__ == "__main__":
    evaluate()
