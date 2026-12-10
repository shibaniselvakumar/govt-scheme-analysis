# Bulk audit of SchemeLens annotation candidates

**Audit type:** read-only, machine-generated suggestions; not human annotations.
**Source:** actual MongoDB `policy_db.schemes`, queried on exact `_id` values with one `$in` query. No MongoDB writes occurred.

## Coverage and integrity

- Candidate rows audited: **500**; unique candidate scheme IDs: **360**.
- MongoDB documents fetched: **360**; missing scheme IDs: **0** (none).
- Exact ID verification: each returned document was cached by `str(_id)` and joined only when it exactly equaled the candidate `scheme_id`.
- Candidate names differing from MongoDB name for the same ID: **0**.
- Empty descriptions: **0**; empty eligibility text: **0**.
- Repeated scheme IDs across different queries: **140** extra occurrences (expected in a cross-query retrieval set). Duplicate query/scheme pairs: **0**.
- Query IDs/splits: **0** query split leakages. Structural validity of required candidate keys, IDs, ranks, scores, known query IDs, and one split per query: **valid**.

## Suggestion counts

Suggestions below are automated triage only; they do not replace independent annotator judgments.

| Dimension | Assessment | Rows |
|---|---|---:|
| Relevance | 0 | 0 |
| Relevance | 1 | 187 |
| Relevance | 2 | 252 |
| Relevance | uncertain (`null`) | 61 |
| Eligibility | eligible | 0 |
| Eligibility | ineligible | 197 |
| Eligibility | unknown | 303 |
| Overall suggestion confidence | high | 5 |
| Overall suggestion confidence | medium | 179 |
| Overall suggestion confidence | low | 316 |
| Rows requiring review | yes | 495 |

## Data quality and attention codes

- `SOURCE_STATE_FIELD_CONFLICT`: 402 rows (example Q001 / SCHEME_0101)
- `ELIGIBILITY_UNKNOWN`: 303 rows (example Q001 / SCHEME_0104)
- `PROFILE_MISSING_INFORMATION`: 303 rows (example Q001 / SCHEME_0104)
- `POTENTIAL_TOPIC_MISMATCH`: 61 rows (example Q004 / SCHEME_0540)
- `RELEVANCE_UNCERTAIN`: 61 rows (example Q004 / SCHEME_0540)

Relevance was assessed from query wording and the actual scheme name, description, objectives/benefits, tags, and category. Retrieval score and rank were not used as evidence. Eligibility was assessed separately from explicit scheme geography, age/gender restrictions when parsable, and supplied synthetic profile fields. The machine audit defaults to `unknown` where profile evidence or full criterion coverage is insufficient. Unknown is not an error and is not treated as ineligible.

Potentially misleading results are rows with an apparent topic mismatch, sparse/missing source evidence, or candidate-vs-source name drift; consult the detailed CSV/JSONL records. A scheme can be relevant but ineligible, and an eligibility mismatch does not reduce its relevance suggestion.

The audit found **402 candidate rows** where MongoDB `state` metadata did not match state names recognized in scheme name/description/eligibility text. Treat these as suspected metadata/text conflicts, not confirmed source errors: descriptions may refer to other jurisdictions, so reviewers should verify against the eligibility clause and an authoritative source. Geographic ineligibility suggestions were based on explicit residency wording in `eligibility_text`; the `state` metadata field alone was not used to declare ineligibility.

## Limitations

- These are rule-assisted machine suggestions. They have not been reviewed by annotators and must not be copied into `annotations.jsonl` as ground truth.
- Text matching can miss paraphrases or overread broad terms. Low/medium confidence, uncertain relevance cases, and all unknown eligibility cases need human review.
- Synthetic profiles provide only age, gender, state, occupation, and monthly income for these queries; caste/category, disability detail, landholding, registration, household/dependent status, and documentary proof are often absent. The audit does not infer missing attributes.
- MongoDB fields observed were `_id`, `scheme_name`, `slug`, `state`, `level`, `department`, `category`, `tags`, `description`, `eligibility_text`, `benefits_text`, `documents_required_text`, `application_steps_text`, and `embeddings`. Evidence output includes concise values from the relevant source fields.
- This audit checks the 500 retrieved rows only, not the full 3,400-scheme catalog. It does not modify candidate rows, annotations, application code, or MongoDB.
