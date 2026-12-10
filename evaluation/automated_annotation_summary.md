# Automated annotation suggestion run

**Method:** deterministic baseline over the previously created bulk MongoDB audit; no LLM was called. **These are machine suggestions, not human annotations.**

## Coverage

- Candidate rows: **500**; suggestions emitted: **500**.
- Bulk MongoDB reads repeated: **0**. Source evidence was reused from `bulk_audit_results.jsonl`.
- Human annotations changed: **no**. `annotations.jsonl` remains untouched.
- Local model status: no local model weights were found under `models/`; `gpt4all` is an optional dependency but there is no configured downloaded model. No model download or external API call was made.

## Suggested judgments

| Dimension | Value | Count |
|---|---|---:|
| Relevance | 0 | 0 |
| Relevance | 1 | 187 |
| Relevance | 2 | 252 |
| Relevance | uncertain | 61 |
| Eligibility | eligible | 0 |
| Eligibility | ineligible | 197 |
| Eligibility | unknown | 303 |
| Confidence | high | 5 |
| Confidence | medium | 179 |
| Confidence | low | 316 |
| Human review required | yes | 500 |

## Frequent review flags

- `SOURCE_STATE_FIELD_CONFLICT`: 402
- `ELIGIBILITY_UNKNOWN`: 303
- `PROFILE_MISSING_INFORMATION`: 303
- `POTENTIAL_TOPIC_MISMATCH`: 61
- `RELEVANCE_UNCERTAIN`: 61

The baseline keeps relevance and eligibility separate, emits null relevance where the prior audit found insufficient evidence, preserves unknown eligibility, and includes source field excerpts plus contradictory/cautionary evidence. Suspected source geography conflicts are review flags, not resolved errors. Relevance was not inferred from retrieval rank or score.

## Limits

The suggestions inherit the rule-based bulk audit's limits. Text cues can miss paraphrases or overread broad wording. The baseline is not an AI model assessment. All ambiguous cases and all unknown eligibility cases need human review. None of these values should be copied to `annotations.jsonl` as ground truth.
