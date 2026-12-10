"""Generate auditable machine suggestions from the existing Mongo bulk audit.

This module deliberately does not call an LLM: no local model weights are
present in this checkout, and no external or paid model is configured. The
`SuggestionProvider` boundary permits a reviewed local model adapter later;
the deterministic baseline remains explicitly distinguishable from one.
"""

import csv
import json
from collections import Counter
from pathlib import Path
from typing import Protocol

ROOT = Path(__file__).resolve().parents[1]
EVAL = ROOT / "evaluation"


class SuggestionProvider(Protocol):
    name: str

    def suggest(self, candidate: dict, audit: dict) -> dict: ...


class DeterministicBaseline:
    name = "deterministic_bulk_audit_baseline"

    @staticmethod
    def _evidence(evidence_fields, names, limit=420):
        result = []
        for name in names:
            value = evidence_fields.get(name)
            if value:
                result.append({"field": name, "value": str(value)[:limit]})
        return result

    def suggest(self, candidate: dict, audit: dict) -> dict:
        evidence = audit.get("evidence_fields") or {}
        eligibility = audit.get("suggested_eligibility", "unknown")
        reason = audit.get("reason", "")
        relevant_contradiction = eligibility == "ineligible" or "metadata/text conflict" in reason.lower()
        contradicting = []
        if eligibility == "ineligible":
            contradicting.extend(self._evidence(evidence, ("eligibility_text",), 650))
        if "SOURCE_STATE_FIELD_CONFLICT" in audit.get("issue_codes", []):
            contradicting.extend(self._evidence(evidence, ("state",), 180))
        return {
            "provider": self.name,
            "model_name": None,
            "model_status": "not_configured_no_local_weights",
            "suggested_relevance": audit.get("suggested_relevance"),
            "suggested_eligibility": eligibility,
            "confidence": audit.get("confidence", "low"),
            "supporting_evidence": self._evidence(evidence, ("scheme_name", "description", "benefits_text", "tags", "category")),
            "contradicting_or_cautionary_evidence": contradicting,
            "profile_missing_information": audit.get("profile_missing_information", []),
            "reason": reason,
            "issue_codes": audit.get("issue_codes", []),
            "review_required": bool(audit.get("review_required", True) or relevant_contradiction),
        }


def build_suggestions(candidates: list[dict], audit_rows: list[dict], provider: SuggestionProvider | None = None) -> list[dict]:
    provider = provider or DeterministicBaseline()
    audit_by_pair = {(r["query_id"], r["scheme_id"]): r for r in audit_rows}
    output = []
    for candidate in candidates:
        pair = (candidate.get("query_id"), candidate.get("scheme_id"))
        audit = audit_by_pair.get(pair)
        if audit is None:
            audit = {"suggested_relevance": None, "suggested_eligibility": "unknown", "confidence": "low", "reason": "No corresponding bulk audit result exists.", "issue_codes": ["MISSING_BULK_AUDIT_ROW"], "review_required": True, "evidence_fields": {}}
        suggestion = provider.suggest(candidate, audit)
        output.append({
            "query_id": candidate.get("query_id"),
            "query_text": candidate.get("query_text"),
            "scheme_id": candidate.get("scheme_id"),
            "scheme_name": audit.get("scheme_name") or candidate.get("scheme_name"),
            "split": candidate.get("split"),
            "profile_scenario": candidate.get("profile_scenario"),
            **suggestion,
            "provenance": {
                "source_candidate": "annotation_candidates.jsonl",
                "scheme_evidence_source": "actual MongoDB policy_db.schemes fields cached in bulk_audit_results.jsonl",
                "retrieval_rank_or_score_used_for_relevance": False,
                "human_annotation": False,
                "adjudicated": False,
            },
        })
    return output


def main():
    candidates = [json.loads(x) for x in (EVAL / "annotation_candidates.jsonl").read_text().splitlines() if x.strip()]
    audit_rows = [json.loads(x) for x in (EVAL / "bulk_audit_results.jsonl").read_text().splitlines() if x.strip()]
    suggestions = build_suggestions(candidates, audit_rows)
    with (EVAL / "automated_annotation_suggestions.jsonl").open("w", encoding="utf-8") as f:
        for row in suggestions:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")

    review_rows = [r for r in suggestions if r["review_required"]]
    with (EVAL / "automated_annotation_review.csv").open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=["query_id", "scheme_id", "scheme_name", "suggested_relevance", "suggested_eligibility", "confidence", "issue_codes", "reason", "recommended_next_action"])
        writer.writeheader()
        for row in review_rows:
            writer.writerow({
                **{key: row.get(key) for key in ("query_id", "scheme_id", "scheme_name", "suggested_relevance", "suggested_eligibility", "confidence", "reason")},
                "issue_codes": ";".join(row["issue_codes"]),
                "recommended_next_action": "Human reviewers: verify relevance against source text and eligibility against explicit criteria/profile evidence; keep unknown or uncertain when evidence is incomplete.",
            })

    relevance = Counter("uncertain" if r["suggested_relevance"] is None else str(r["suggested_relevance"]) for r in suggestions)
    eligibility = Counter(r["suggested_eligibility"] for r in suggestions)
    confidence = Counter(r["confidence"] for r in suggestions)
    issues = Counter(code for r in suggestions for code in r["issue_codes"])
    summary = f"""# Automated annotation suggestion run

**Method:** deterministic baseline over the previously created bulk MongoDB audit; no LLM was called. **These are machine suggestions, not human annotations.**

## Coverage

- Candidate rows: **{len(candidates)}**; suggestions emitted: **{len(suggestions)}**.
- Bulk MongoDB reads repeated: **0**. Source evidence was reused from `bulk_audit_results.jsonl`.
- Human annotations changed: **no**. `annotations.jsonl` remains untouched.
- Local model status: no local model weights were found under `models/`; `gpt4all` is an optional dependency but there is no configured downloaded model. No model download or external API call was made.

## Suggested judgments

| Dimension | Value | Count |
|---|---|---:|
| Relevance | 0 | {relevance.get('0', 0)} |
| Relevance | 1 | {relevance.get('1', 0)} |
| Relevance | 2 | {relevance.get('2', 0)} |
| Relevance | uncertain | {relevance.get('uncertain', 0)} |
| Eligibility | eligible | {eligibility.get('eligible', 0)} |
| Eligibility | ineligible | {eligibility.get('ineligible', 0)} |
| Eligibility | unknown | {eligibility.get('unknown', 0)} |
| Confidence | high | {confidence.get('high', 0)} |
| Confidence | medium | {confidence.get('medium', 0)} |
| Confidence | low | {confidence.get('low', 0)} |
| Human review required | yes | {len(review_rows)} |

## Frequent review flags

{chr(10).join(f'- `{code}`: {count}' for code, count in issues.most_common(6)) if issues else '- None'}

The baseline keeps relevance and eligibility separate, emits null relevance where the prior audit found insufficient evidence, preserves unknown eligibility, and includes source field excerpts plus contradictory/cautionary evidence. Suspected source geography conflicts are review flags, not resolved errors. Relevance was not inferred from retrieval rank or score.

## Limits

The suggestions inherit the rule-based bulk audit's limits. Text cues can miss paraphrases or overread broad wording. The baseline is not an AI model assessment. All ambiguous cases and all unknown eligibility cases need human review. None of these values should be copied to `annotations.jsonl` as ground truth.
"""
    (EVAL / "automated_annotation_summary.md").write_text(summary, encoding="utf-8")
    print(json.dumps({"suggestions": len(suggestions), "review_required": len(review_rows), "relevance": relevance, "eligibility": eligibility, "confidence": confidence, "most_common_issues": issues.most_common(5)}, indent=2, default=dict))


if __name__ == "__main__":
    main()
