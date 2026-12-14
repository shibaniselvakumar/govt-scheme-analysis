# Member 2 evaluation report

## Final completion and evaluation status (2026-12-14)

Member 2 citizen identity and progress implementation has now been added:
authenticated accounts, durable document metadata, immutable pathway versions,
owner-scoped step updates, and a completion-readiness ranking based on actual
saved step status. The API contract and migration instructions are in
`API_CONTRACT.md`. The local PostgreSQL service did not respond, so the
migration was not applied; MongoDB was also unavailable for live retrieval.

Current validation: **120 passed, 2 opt-in live-database checks skipped**;
frontend tests **3 passed** and production build passed; Python compilation,
`git diff --check`, and both annotation validators passed. See
`MEMBER2_IMPLEMENTATION_REPORT.md` for exact commands and dependency limits.

No human labels or adjudications exist: all 500 candidate pairs remain pending,
and `annotations.jsonl` is still empty. Accordingly, genuine Precision@K,
NDCG@K, five-factor ablation and quality-based weight selection remain
awaiting human judgments plus a reviewed five-factor weight vector and
independent component measurements. These are not synthetic evaluation
results.

**Run date:** 2026-12-08
**Commands:** `venv/bin/python -m evaluation.build_annotation_candidates`,
`venv/bin/python -m evaluation.validate_annotation_candidates`,
`venv/bin/python -m evaluation.validate_annotations`,
`venv/bin/python -m evaluation.run_evaluation`, and
`venv/bin/python -m evaluation.run_profile_stability`.

## Dataset and provenance

- 20 realistic query scenarios and 500 top-25 candidate rows from the actual
  `PolicyRetrieverAgent`, local sentence embedding model, FAISS indexes, and
  MongoDB `policy_db.schemes` (3,400 records).
- 360 unique scheme IDs; 0 duplicate `(query_id, scheme_id)` pairs; query
  grouped splits: train 12, dev 4, test 4.
- Profiles are synthetic scenarios, not real citizens. Candidates record the
  retrieval ranks and actual raw, semantic, profile, query-overlap, and
  occupation-overlap scores.
- 500 labels pending, 0 human labels, 0 adjudicated labels. No generated
  relevance/eligibility labels are used as ground truth.
- Machine-readable candidates: `annotation_candidates.jsonl`; annotation
  target: empty `annotations.jsonl`; schema: `annotation_schema.json`;
  validator: `validate_annotation_candidates.py`.

## Relevance metrics

Precision@1/3/5/10 and graded NDCG@1/3/5/10 are implemented, but no metric is
reported because there are no adjudicated labels. Relevance comparison, the
five-factor leave-one-out study, and quality-based weight selection are
blocked pending independent human annotations and independently scored
factor inputs.

## Observed retrieval score distribution

| Score | Count | Min | P25 | Median | P75 | P95 | Max |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Hybrid retrieval score | 500 | 0.3973 | 0.6778 | 0.7742 | 0.8520 | 0.9330 | 1.0405 |
| Semantic contribution | 500 | 0.0653 | 0.2124 | 0.3409 | 0.4233 | 0.4823 | 0.5476 |
| Profile signal | 500 | 0.0000 | 0.1000 | 0.1000 | 0.1500 | 0.2000 | 0.2500 |

The current `2.4` reference exceeds every observed hybrid score and maps this
sample to approximately 0.166–0.434 normalized suitability. This is an
observed top-25/query sample, not a full-corpus or general production
distribution. The hybrid score still orders these candidates; changing to
per-query scaling could change the relative influence of readiness. No
normalization or ranking-weight change is recommended until adjudicated
quality metrics are available.

The retriever now exposes diagnostic relevance and profile-alignment
components whose raw values reconstruct its existing hybrid score. Eligibility
is exposed as a binary result of the hard filter (not a probability).
Document trust has no independent score and remains unavailable. Completion
readiness is a separate heuristic and may remain unknown. These fields do not
change production ranking. The five-factor leave-one-out runner is implemented,
but it correctly blocks on unavailable actual factor values and the absence
of a validated five-factor weight configuration.

For the 500 annotation candidates, relevance/profile components are measured;
eligibility and completion readiness remain unknown for synthetic profile
scenarios, and document trust is unavailable. The actual five-factor runner
therefore reports `status=blocked` with unavailable factors `eligibility`,
`document_trust`, and `completion_readiness`. The candidate validator confirms
that the two measured raw contributions reconstruct every stored production
retrieval score. The ranking's production score/order remains unchanged.

## Burden and ablation diagnostics

These are descriptive results over real retrieved candidates and MongoDB
scheme requirements, not relevance metrics. Per query, compare raw hybrid
order against the current extended ranker. Mean top-10 features across 20
queries:

| Available-feature variant | Missing mandatory docs | Remaining steps | Readiness score | Partial/unknown document rules |
| --- | ---: | ---: | ---: | ---: |
| Existing hybrid order | 0.355 | Unknown | 0.0000 | 9.35 / 10 |
| Add document burden | 0.290 | Unknown | 0.7000 | 9.90 / 10 |
| Add step burden | 0.355 | Unknown | null | 9.35 / 10 |
| All available burden / full current model | 0.290 | Unknown | 0.7000 | 9.90 / 10 |

Readiness means average only non-null readiness values; a null indicates that
the model had no usable signal for that candidate. Unknown/partial requirement
counts are average counts per query among the displayed top 10.

Document burden reranking selected top-10 candidates with about 18% fewer
explicitly missing mandatory documents than raw hybrid order. This is partly
expected because the ranker explicitly optimizes that feature. It does **not**
show that relevance was maintained; human labels are required for that
conclusion. Approximately 94–99% of top-10 records across variants have
partial or unknown document requirement extraction, which is a material
quality limitation. Total remaining steps are unknown because citizen
application-step progress is not persisted. The step-only ablation therefore
has no observable step signal and falls back to the original hybrid order.

Current normalized suitability distribution for this candidate sample is min
0.1655, median 0.3226, p95 0.3888, max 0.4336; no raw score reached 2.4.

The “all available” result equals document-burden ranking because registration,
remaining step progress and Member 1 conflict components are unknown and
omitted. The variant names do not imply all five conceptual ranking factors
were ablated.

## Sensitivity and retrieval stability

- 300 combinations: alpha `{0.5, 0.6, 0.7, 0.8, 0.9}` with beta `1-alpha`,
  crossed with three burden-weight vectors, compared to the default extended
  top-10 set. Mean overlap: **0.997**. Document readiness is the only known
  readiness input in this data, so most alternate subweights have no effect.
- Actual retrieval under 20 synthetic profiles: increasing age by one year
  preserved top-10 membership at mean **1.000** overlap; increasing stated
  income by 5% yielded **0.960** overlap. This measures retrieval stability,
  not correctness or relevance.

## Limitations and next steps

1. Human annotators must label/adjudicate candidates using the project rubric;
   disagreements and evidence fields must be preserved.
2. Supply genuine eligibility labels, an independent document-trust measure,
   citizen-scoped readiness evidence, and a reviewed five-factor weight vector
   before running quality-based five-factor ablations.
3. Collect broader retrieval runs/queries before treating score distributions
   as representative.
4. Registration completion is not stored. Member 1 conflict output is mapped
   by an adapter, but not used for ranking because caller IDs are not
   authenticated and the workflow has no application-step progress.
5. MongoDB-backed retrieval was exercised. Member 1 persists evidence workflow
   events, but no authenticated ownership or completed-step persistence
   contract exists; standalone upload metadata remains in process memory.

## Reproduce

```bash
venv/bin/python -m evaluation.build_annotation_candidates
venv/bin/python -m evaluation.validate_annotation_candidates
venv/bin/python -m evaluation.run_evaluation
venv/bin/python -m evaluation.run_profile_stability
```

The three retrieval/evaluation commands need local MongoDB and the local
embedding model/indexes. `run_evaluation` emits `evaluation_results.json` and
keeps relevance metrics null until adjudicated rows are added.

## Integration checks

- Read-only MongoDB service check found 3,400 scheme records; `SCHEME_0001`
  source text was verified through `/api/get-required-documents`, including
  unknown-ID handling.
- Read-only PostgreSQL service check passed. The existing user endpoint
  returned 404 for a sentinel ID without reading citizen records.
- Synthetic Flask contract tests cover legacy search fields, eligible-only
  completion ranking, required-document known/unknown/missing-ID responses,
  Mongo-text upload-rule initialization, and rejecting unknown scheme IDs
  before saving uploaded bytes.
- Opt-in local integration command passed 2 tests:
  `SCHEMELENS_LIVE_DB_TESTS=1 venv/bin/python -m pytest -q tests/test_live_database_integration.py`.
- Upload metadata remains in process memory; authenticated ownership and
  restart persistence are not implemented or claimed. No client-supplied
  citizen ID is treated as verified identity.

## Final validation

- `venv/bin/python -m pytest -q`: **91 passed, 2 skipped**. `tests/conftest.py`
  selects a temporary SQLite DB before backend import; the two live-service
  tests remain opt-in. Pytest collection warnings are limited to three legacy
  classes with constructors in test modules.
- `venv/bin/python -m compileall -q agents backend tests evaluation`: passed.
- `venv/bin/python -m evaluation.validate_annotation_candidates`: passed;
  500 rows, 20 queries, 360 unique schemes, no duplicate query/scheme pairs,
  and zero human labels (all 500 pending).
- `venv/bin/python -m evaluation.validate_annotations`: passed; 0 annotation
  rows, 0 adjudicated pairs, 500 candidate pairs pending.
- `venv/bin/python -m evaluation.automated_annotation_suggestions`: passed;
  emitted 500 suggestions, all marked for review. No local model was called.
- `npm run build` in `frontend/`: passed (Vite warns about a >500 kB JS chunk
  and stale Browserslist data).

## Latest GitHub integration (93f8432)

Member 1's latest implementation adds adaptive evidence workflows, structured
profile reconciliation, per-scheme decision relevance, canonical eligibility
rules, and PostgreSQL workflow/event persistence. Member 2 preserves those
interfaces and adds factor diagnostics to the current search response. The
relevance/profile decomposition preserves the retriever's score; the Member 1
benchmark boost is reported separately as an existing adjustment.

The actual Member 1 interface is the workflow snapshot, not the proposed
standalone conflict API. `adapt_m1_workflow_snapshot` maps its
`decision_relevance.schemes[]` result and `reconciliation.attributes[]` only
after scheme-membership and owner-ID checks. It does not alter eligibility.
Member 1's registration-completion signal is absent. The caller-supplied
workflow `user_id` is compared with a database owner but is not authenticated;
accordingly, Member 2 does not use workflow or document evidence as a personal
readiness ranking signal. `completion_ranking` and
`readiness_recommendations` remain empty and the API status states the blocker.

The conservative MongoDB-source document parser and per-citizen in-memory
document partition are carried into Member 1's evidence-aware validator. The
partition is not treated as authentication or durable progress. The local
PostgreSQL DSN and `indexes/` FAISS path are retained through environment-aware
configuration; the root `requirements.txt` includes pytest for the suite.

The automated annotation suggestion pipeline reuses the existing 500-row
bulk audit without another MongoDB query. No model weights are present in the
local `models/` directory, so it runs a clearly named deterministic baseline
and exposes a `SuggestionProvider` interface for a later approved local-model
adapter. It emits separate suggestion, summary and review files; it does not
change `annotations.jsonl` or present suggestions as adjudicated labels.

## Final Member 2 pass (2026-12-10)

The actual Member 1 workflow contract is integrated at the evidence boundary:
document uploads are extracted and reconciled by the existing workflow; the
Member 2 adapter maps scheme-specific decision relevance and reconciliation
state while preserving provenance and owner/scheme checks. Conflict status
does not override the eligibility decision. The adapter is not used to infer
personal readiness because the supplied owner ID is not authenticated.

The UI now distinguishes definite ineligibility from unknown rule outcomes,
shows separate counts and labels unknown cases for review. Unknown cases stay
outside the eligible list. Document upload UI continues to show verified
documents and workflow reconciliation/re-evaluation outcomes. Search response
ranking factors remain diagnostics; unavailable document trust and authenticated
completion readiness stay `null`, and the production ordering is unchanged.

### Final validation

- `venv/bin/python -m pytest -q`: **92 passed, 2 skipped**. Three pytest
  collection warnings remain for legacy classes with constructors.
- `venv/bin/python -m pytest -q tests/test_member1_member2_adapter.py
  tests/test_evidence_workflow_api.py tests/test_adaptive_orchestrator.py
  tests/test_completion_ranker.py tests/test_five_factor_ablation.py
  tests/test_api_contract.py`: **50 passed**.
- `venv/bin/python -m compileall -q agents backend tests evaluation`: passed.
- Annotation candidate and annotation validators: passed; 500 candidates,
  zero human labels, 500 pending review.
- `venv/bin/python -m evaluation.automated_annotation_suggestions`: passed;
  500 deterministic suggestions, all review-required. No MongoDB lookup,
  external model, or edit to `annotations.jsonl` was made in this pass.
- `npm run build` from `frontend/`: passed; Vite reports stale Browserslist
  data and a 689 kB minified JS chunk.

There are no relevance quality metrics because no adjudicated labels exist.
Five-factor ablation remains blocked because the real candidate set does not
have all five independent factor scores, authenticated application progress,
or a reviewed weight vector. The suggested review judgments are not ground
truth. From the repository root, start the backend with
`cd backend && ../venv/bin/python app.py` and the frontend in a second terminal
with `cd frontend && npm run dev` (frontend serves at `http://localhost:3000`).

## Additional implementation (2026-12-14)

Per-upload evidence-trust scoring is now returned by `/api/validate-document`
and shown separately from recognition confidence. It is explicitly not an
authenticity check. The reviewer CSV import/export workflow and progress and
disagreement commands are documented in `README.md`; human imports remain
separate from `annotations.jsonl`. Ranking latency/reproducibility helpers are
implemented, and adjudicated relevance metrics use the adjudicator's label.

Validation now stands at **115 passed, 2 skipped**; compileall, candidate and
annotation validators passed; frontend tests passed **3/3** and the production
build passed. The local read-only health
request reported MongoDB unavailable, so no new live database retrieval or
performance result was produced. Citizen-specific progress remains blocked on
authenticated server identity and durable, versioned pathway progress; no
database migration or fake authentication was introduced. See
`MEMBER2_IMPLEMENTATION_REPORT.md` and
`MEMBER2_FINAL_IMPLEMENTATION_PLAN.md`.
