# Member 2 final implementation plan

Updated 2026-12-14. This is the implementation boundary for the current
repository, not a proposal to replace Member 1's workflow.

## Execution update — implemented

The secure progress boundary proposed below was implemented in the final
completion pass. New API/model details live in `API_CONTRACT.md`; reversible
schema SQL is in `backend/migrations/`. Registration/login use hashed
passwords and database-backed opaque bearer sessions. Every citizen-specific
workflow, profile, search, upload, document-list, guidance and progress API
derives ownership from that session. User progress is versioned and is never
copied to a changed pathway. Document bytes are not returned by API responses.

The migration remains unapplied because the available local PostgreSQL
service/schema has not been verified. The API returns 503 until the migration
is applied. A live PostgreSQL migration and Mongo-backed end-to-end run remain
to be executed in a configured deployment environment.

## Shipped in this pass

1. **Document trust:** Score each uploaded document from available processing
   signals (server upload provenance, type-validation result/confidence,
   structured extraction confidence and profile/document consistency). Report
   unavailable quality/completeness/authenticity signals explicitly. The score
   is per upload, heuristic and not proof of authenticity. Surface it in the
   document UI separately from OCR confidence and eligibility.
2. **Human evaluation:** Export a reviewer CSV with immutable query/scheme/split
   identifiers, source evidence context, and clearly separated machine
   suggestions. Import human labels into a separate JSONL artifact, detect
   disagreements, and report annotation/adjudication progress. Never write
   labels automatically to `annotations.jsonl`.
3. **Ranking/evaluation:** Preserve production retrieval weights and ordering;
   show the five component diagnostics in scheme details. Keep missing factors
   unknown. Add a ranking latency/reproducibility utility and use adjudicated
   labels, rather than the first independent label, for relevance metrics.
4. **Upstream state:** Fetch configured `origin`; at implementation start the
   local clean `main` and `origin/main` both resolved to `e1ece85`. No fast
   forward was needed.

## Secure application-progress boundary

Do not add a citizen progress model/API until server-verified identity exists.
The current app stores profile data in `users`, accepts caller-supplied
`user_id` for Member 1 workflow ownership checks, and has no authentication
middleware or migration framework. A caller-supplied ID is not a principal.
The frontend profile is stored in browser `sessionStorage` and is not a secure
credential.

The compatible contract, once authentication and migration ownership are
approved, is:

- `citizen_documents`: `id`, `user_id` FK to `users.id` from authenticated
  principal, Mongo scheme ID string, document type, private storage reference,
  validation status/confidence, extraction/reconciliation/trust JSON, uploaded
  timestamp and source hash. Do not store document bytes in JSON or expose
  storage paths.
- `application_step_progress`: `id`, `user_id` FK, scheme ID string, immutable
  pathway version, stable server-issued step ID, phase, status
  (`not_started|in_progress|completed|blocked`), completed/updated timestamps,
  optional document reference, unique on `(user_id, scheme_id,
  pathway_version, step_id)`.
- `GET /api/schemes/{scheme_id}/application-progress` and an idempotent
  `PUT /api/schemes/{scheme_id}/application-progress/{step_id}` derive user ID
  only from the authenticated principal, validate scheme and step membership,
  and deny cross-user reads/writes.
- A pathway refresh creates a new immutable version and explicit step mapping;
  matching generated step text must never copy completion state.

No database migration was created or applied: this repository has no Alembic
migration history or verified authentication principal, and applying new
citizen data tables before those owners/contracts exist is unsafe.

## Evaluation boundaries

Precision@K/NDCG@K stay pending until human-adjudicated relevance labels exist.
Five-factor ablation stays blocked while any independent factor score or
reviewed weight vector is missing. Synthetic test fixtures exercise formulas
only and are not project evaluation results. The latency utility returns a
machine-specific descriptive measurement and deterministic output fingerprint;
it is not a ranking-quality claim.
