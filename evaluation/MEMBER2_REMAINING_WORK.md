# Member 2 remaining work

Updated 2026-12-08. This file distinguishes work implemented in this pass
from work blocked on missing evidence or other team inputs.

## Superseding completion update (2026-12-14)

The historic sections below describe status before the final completion pass.
Current verified implementation state:

- **Identity:** registration/login, Werkzeug `scrypt` password hashes,
  hashed opaque bearer sessions with expiration/revocation, and auth context
  enforcement on citizen-specific profile, search, workflow, upload,
  guidance, document-list and progress APIs. IDs in request bodies/queries do
  not select the principal.
- **Persistence:** new citizen document records store private opaque storage
  keys, scheme IDs, validation/extraction/reconciliation/trust metadata.
  Pathway content is immutable and versioned; step progress is keyed by
  authenticated user, scheme, version and stable step ID. Progress is not
  carried to a new pathway version. PostgreSQL composite FK binds step rows to
  the version owner and scheme.
- **Readiness:** actual saved-step completion produces a readiness component,
  a separate completion ranking using the existing 0.7/0.3 blend, remaining
  step counts, and next-step recommendations. Existing retriever order and
  eligibility hard gate are unchanged. Uploaded trust summaries are separate
  per-citizen diagnostics; issuer authenticity remains unverified.
- **Migration:** reversible SQL files were added. The migration is not
  automatically applied or included in `ensure_m1_tables`; protected routes
  return 503 until deployment applies the SQL. No citizen data was migrated.
- **Remaining external inputs:** live PostgreSQL migration verification,
  MongoDB-backed application workflow execution, reviewed five-factor weight
  vector/independent factor inputs, and human annotation/adjudication. No
  labels were fabricated and `annotations.jsonl` remains untouched.
- **Upstream:** local `main` and cached `origin/main` are both `e1ece85`;
  this run's direct GitHub lookup failed because DNS could not resolve
  `github.com`.

## Five ranking factors

| Factor | Current source and meaning | Status |
| --- | --- | --- |
| Relevance | Normalized query-embedding contribution plus query token overlap. Its raw contribution is exposed. | Implemented and tested as a decomposition of the existing hybrid score. |
| Profile alignment | Profile embedding contribution, occupation overlap, structured profile rule score, and existing state/occupation boosts. Raw contribution exposed separately. | Implemented and tested; normalized against a documented theoretical maximum. |
| Eligibility | EligibilityAgent hard PASS/FAIL result; API diagnostic score is 1/0 with status and explicit not-a-probability provenance. | Exposed; the hard filter remains active in every ranking variant. |
| Document trust | Existing code validates uploaded files and extracts scheme document requirements, but has no independent scheme-level trust score. | Unavailable; API score remains null. Do not derive a score from extraction status alone. |
| Completion readiness | Existing burden/readiness formula from known documents, registration evidence and remaining progress. | Exposed as a separate 0–1 heuristic when inputs permit; otherwise null. Not historically calibrated. |

The two measured retrieval contributions reconstruct the existing hybrid score
within floating-point tolerance. Their exposure did not change retrieval sort
behavior. Eligibility is a gate, not an additive bonus. No new five-factor
weights were introduced.

The actual 500-candidate evaluation pool currently has measured
relevance/profile scores, but eligibility and completion readiness are unknown
for its synthetic citizens and document trust is unavailable. Thus actual
five-factor ablation is blocked on those three factors and reviewed weights.

## Five-factor leave-one-out

`agents.ranking_eval.run_five_factor_leave_one_out` accepts independently
normalized scores and an explicit five-weight vector that sums to one. It
returns one full model and five variants, each omitting exactly one factor and
renormalizing the other four. In every variant, the hard eligibility gate
still filters ineligible candidates; omitting the eligibility utility term
does not permit rejected schemes through.

The evaluation runner currently reports the experiment as blocked. The actual
candidate pool has unknown eligibility adjudication, no document-trust score,
and no citizen-scoped completion progress; no approved five-factor weights
exist. It will not substitute the hybrid score for relevance/profile or
fabricate missing scores. Unit tests exercise the mechanics only with clearly
synthetic in-test fixtures; those fixtures are not evaluation evidence.

## Human annotation

The 500 rows in `annotation_candidates.jsonl` have stable query/scheme IDs,
actual retrieval scores and ranks, grouped train/dev/test splits, and explicit
annotation/adjudication statuses. `annotations.jsonl` remains empty. Human
reviewers should follow `README.md`, keep independent annotations, cite the
MongoDB fields used, record annotator/date, and resolve disagreements through
an identified adjudicator. No labels are generated by the system.

## Pytest discovery

`pytest.ini` scopes default discovery to `tests/`. The two `others/test_*.py`
files are manual scripts with module-level model/index loading and obsolete
`faiss_indexes/` paths; they are intentionally left unchanged and remain
manually runnable by their existing direct workflow. `pytest -q` now runs the
maintained automated suite.

## Application progress model/API proposal (documentation only)

Current workflow code generates a pathway and returns step text, but stores no
citizen/scheme step state. The `users` table contains profile data only. The
GuidanceCitizen UI derives a display percentage from whether pathway sections
contain text; that is not application progress and must not feed readiness.

Before implementation, agree an authenticated identity source and migration
owner. A compatible relational design could add a separate progress table
using `users.id` as the citizen key and Mongo scheme `_id` as a string (there
is no cross-database FK):

```text
citizen_id          FK -> users.id (derived from authenticated server session)
scheme_id           string (validated against policy_db.schemes)
pathway_version     immutable identifier for the presented workflow
step_id             stable server-issued identifier within that version
phase               pre_application | application | post_application
status              not_started | in_progress | completed | blocked
completed_at        nullable timestamp
evidence_reference  nullable pointer only; do not store document bytes here
updated_at          timestamp
UNIQUE(citizen_id, scheme_id, pathway_version, step_id)
```

Do not migrate/create this table as part of the current Member 2 change: no
authentication contract, pathway version/step-ID contract, or migration
approval exists. LLM-generated step text is not currently assigned stable
IDs, and regeneration may change steps.

Proposed authenticated endpoints (not implemented):

- `GET /api/schemes/{scheme_id}/application-progress`: return the frozen
  pathway version and step statuses for the authenticated user.
- `PUT /api/schemes/{scheme_id}/application-progress/{step_id}`: idempotently
  update an allowed status after verifying the step belongs to that user's
  pathway version. Do not accept a trusted `citizen_id` from the request body.
- A pathway refresh must explicitly version/map old progress; never mark new
  steps complete based on matching text alone.

## Awaiting external/team input

- Human annotation/adjudication of the candidate pool.
- An independent document-trust definition/source and measurable score.
- Authenticated identity and stable pathway step IDs/progress contract for
  citizen-scoped readiness; current M1 owner check uses caller-supplied IDs.
- Authentication/authorization ownership decision and database migration
  approval for citizen-scoped progress.
- Stable versioned pathway step IDs and Member 3's API/UI confirmation.
- A reviewed five-factor weight configuration; until then the ablation API
  requires explicit caller-supplied weights and production evaluation remains
  blocked.

## Latest Member 1 integration update

Fetched upstream through `93f8432` (`43983f8` evidence workflow feature,
`93f8432` repository cleanup). The current integration maps Member 1's actual
workflow snapshot shape through `adapt_m1_workflow_snapshot`; Member 1's
scheme-specific decision relevance and reconciliation output stay separate
from eligibility. Unknown/unavailable results remain unknown. Registration
status is not present in Member 1's schema.

The API exposes the five component fields but does not calculate or reorder by
personal completion readiness. Member 1's workflow rows/events are associated
with `users.id`, but request ownership checks use a caller-supplied user ID and
do not establish authentication. There is also no durable pathway step
completion table/API. These contracts block citizen-scoped readiness.

The automated annotation suggestion script reuses the prior MongoDB bulk
audit evidence and emits machine-only suggestions. No local model weights
were found; its deterministic baseline is not represented as an LLM result.
Human labels remain pending in `annotations.jsonl`.

## Final implementation pass (2026-12-10)

Completed and checked:

- Integrated the adapter for Member 1's actual workflow snapshot shape and
  retained the source workflow ID, scheme assessment, affected attributes,
  review flag and reconciliation state. The adapter keeps conflict state
  separate from the EligibilityAgent result. Document extraction/upload
  feeds Member 1 reconciliation in the existing evidence workflow.
- Preserved the search hard gate and exposed separate retrieval relevance,
  profile alignment, eligibility, document trust and completion-readiness
  diagnostics. No missing factor is imputed. Existing retrieval ordering and
  approved weights are unchanged.
- The eligibility UI now counts and labels `eligible`, `ineligible` and
  `unknown` separately. Unknown rule results have a review warning and are
  never included in the eligible list. Existing document workflow UI shows
  verified uploads and evidence conflicts/re-evaluation status.
- Kept `annotations.jsonl` unchanged. The deterministic suggestion run still
  emits 500 review-required machine suggestions from the saved audit; none are
  human labels.
- Added a backend contract test proving unknown eligibility remains outside
  the eligible list and carries a null score.

Still blocked or awaiting human input:

- Completion ranking and personalized recommendations are not wired to the
  search API. Workflow ownership currently checks a caller-supplied `user_id`
  but the app has no authentication principal. Upload metadata is process
  memory only. There is no durable citizen/scheme/pathway-version/step-ID
  status, nor authoritative registration completion. Using these as personal
  readiness would misattribute progress.
- The conflict adapter is contract-tested with synthetic snapshot shapes;
  no authenticated live workflow snapshot is fed into ranking. Registration
  completion and application-step progress remain unknown.
- Independent scheme-level document trust is not defined. Actual five-factor
  leave-one-out remains blocked for missing eligibility adjudication, document
  trust, authenticated progress and a reviewed five-factor weight vector.
- All 500 relevance suggestions need human review/adjudication before genuine
  Precision@K/NDCG@K or model-improvement claims.

Final validation on 2026-12-10: `venv/bin/python -m pytest -q` passed with 92
tests and 2 skipped; compileall and both annotation validators passed; the
suggestion generator emitted 500 review-required suggestions; `npm run build`
in `frontend/` passed. See `MEMBER2_EVALUATION_REPORT.md` for warnings and
exact reproduction commands.

## Additional independent work (2026-12-14)

- Added per-upload evidence-trust scoring and UI explanation. It uses only
  observed upload provenance, type validation/recognizer confidence,
  structured extraction confidence and Member 1 reconciliation. The score is
  a processing-quality heuristic, not authenticity; no issuer verifier exists.
  Scheme-level trust remains unavailable because there is no authenticated,
  durable citizen document aggregation.
- Added a reviewer CSV workflow with export/import, separate review artifacts,
  disagreement detection, and annotation/adjudication progress. It will not
  write `annotations.jsonl`. All machine suggestions remain context only.
- Added ranking latency/reproducibility utilities and corrected evaluation to
  use adjudicated labels. Real performance measurements require running the
  MongoDB-backed evaluation runner; synthetic tests are not reported as real
  latency or ranking quality.
- No migration was created/applied. The app has no authentication principal
  or migration framework, so citizen-scoped progress APIs cannot be isolated
  securely yet. The required model/API fields are in
  `MEMBER2_FINAL_IMPLEMENTATION_PLAN.md`.
- No human labels were created. Actual relevance metrics and real five-factor
  ablation remain pending human adjudication, independently measured factors
  and reviewed weights.

Validation on 2026-12-14: full pytest **115 passed, 2 skipped** (three legacy
collection warnings); compileall passed; both annotation validators passed;
500 candidates remain unannotated and unadjudicated; the annotation progress
command passed; frontend tests **3 passed** and the production build passed
with a large-chunk warning; and
`git diff --check` passed. A read-only backend health request returned HTTP
200 but reported MongoDB unavailable, so real Mongo-backed end-to-end ranking
could not run. Full details are in `MEMBER2_IMPLEMENTATION_REPORT.md`.
