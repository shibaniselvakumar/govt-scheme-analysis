# Ranking evaluation data

The project does not currently contain genuine team relevance annotations.
Do not use precomputed_documents.json as an evaluation source: its scheme
names conflict with MongoDB records. No ranking-quality or model-improvement
claim can be made until this dataset is annotated and scored against MongoDB.

## Annotation rubric

Create one JSONL row per `(query_id, scheme_id, annotator_id)` with the exact
MongoDB scheme ID and a separately recorded eligibility decision.

- `2`: directly addresses the query's stated need and population.
- `1`: partially related, but misses a material aspect of the stated need.
- `0`: not relevant to the stated need.
- Eligibility is `eligible`, `ineligible`, or `unknown`, based only on cited
  scheme criteria and supplied profile evidence. Ineligible is not a negative
  relevance label; keep the two judgments separate.

Annotators should work independently and cite the MongoDB fields supporting
each judgment. Resolve disagreements through a named adjudicator; retain both
original labels, the adjudicated label, rationale, annotator IDs and date.
Never create labels from system rankings. Group split by `query_id` (not row)
into train/dev/test so variants of a query cannot leak across splits. Keep
test labels sealed from tuning.

## Schema

`annotations.jsonl` is intentionally empty until people review candidates.
Candidate generation is reproducible with `candidate_queries.json` and
`build_annotation_candidates.py`; it stores actual top-25 PolicyRetrieverAgent
outputs and leaves relevance/eligibility unknown. Candidate schema validation
is in `validate_annotation_candidates.py`. Each human annotation row must
include: `query_id`, `query_text`, `scheme_id`, `relevance` (0/1/2),
`eligibility` (eligible/ineligible/unknown), `evidence_fields`, `annotator_id`,
`annotation_date`, `split`, `annotation_status`, `adjudication_status`, and
optional `adjudication` (`label`, `adjudicator_id`, `rationale`). See
`annotation_schema.json`; validate candidate joins and duplicate rows with
`validate_annotations.py`.

Rows include separate diagnostic `component_scores` for relevance/profile
alignment when the retrieval decomposition is available; eligibility remains
unknown pending review, document trust is unavailable, and completion
readiness is unknown for synthetic profile scenarios with no citizen progress.
These statuses prevent the evaluation runner from constructing a fake
five-factor ablation.

## Reproducibility

From the repository root, use the commands in `MEMBER2_EVALUATION_REPORT.md`.
The evaluation runner records descriptive burden/available-feature
ablation/sensitivity outputs and adds precision/NDCG only for adjudicated
annotations. It includes a genuine five-factor leave-one-out implementation,
but reports it blocked when independent factor scores or an explicit reviewed
weight vector are missing. It never substitutes the hybrid score for a factor.

The root `pytest.ini` scopes normal pytest discovery to `tests/`. Two
executable manual scripts under `others/` are not collected as tests and were
left unchanged.
