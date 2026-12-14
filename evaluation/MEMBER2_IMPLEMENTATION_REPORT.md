# Member 2 implementation report

Updated 2026-12-14.

## Final completion execution update

This section supersedes the earlier “Not implemented” status below. No existing
annotation data was modified.

- Added email/password registration and login, `scrypt` password hashes,
  random 12-hour bearer sessions stored as SHA-256 hashes, logout revocation,
  and `/api/auth/me`. Legacy Member 1 workflow APIs, profile/search, upload,
  and guidance now require the verified bearer principal. Client citizen IDs
  do not authorize access.
- Added reversible PostgreSQL migration files under
  `backend/migrations/001_member2_citizen_progress.{up,down}.sql`. Legacy
  `ensure_m1_tables()` does not create the new tables; protected routes return
  503 until the migration is applied. The migration was not applied in this
  environment.
- Persisted per-citizen, per-scheme document metadata, structured evidence,
  validation and trust summaries. Raw bytes remain in private file storage;
  API and Member 1 event responses no longer return absolute file paths.
  Document state rehydrates after process restarts.
- Saved immutable pathway versions with stable step IDs and citizen-scoped
  step status APIs. A composite database foreign key binds progress to the
  matching pathway owner and scheme. Search now exposes measured saved-step
  completion, per-citizen document-trust aggregates, completion ranking and
  the next unfinished-step recommendation without changing existing
  retrieval order or hard eligibility decisions.
- Added registration/login controls to the profile screen, bearer token
  propagation in the shared API client, progress controls in the existing
  Guidance and eligibility screens, and authentication to multipart uploads.
- Live GitHub lookup could not resolve `github.com`; the local `main` and
  cached `origin/main` still point at `e1ece85`.

Final validation results are recorded after the completed run below. MongoDB
availability, applying the PostgreSQL migration, and human relevance
adjudication remain external validation dependencies.

## Final validation (2026-12-14)

- `venv/bin/python -m pytest -q`: **120 passed, 2 skipped**. The two skips are
  opt-in live database integration checks. Three existing pytest collection
  warnings remain for test classes with constructors.
- Focused authentication, progress/ranking, workflow, trust and annotation
  tests: **45 passed** before the final additional persistence/schema checks;
  the complete suite above includes those checks.
- `venv/bin/python -m compileall -q agents backend tests evaluation` and
  `git diff --check`: passed.
- Candidate and annotation validators passed. The source pool remains 500
  actual retrieval candidates, 20 query groups, 360 schemes, 0 annotations,
  and 0 adjudications. `annotations.jsonl` remains unchanged. Annotation
  review progress confirms all 500 pairs remain pending.
- Frontend `npm test`: **3 passed**. `npm run build`: passed. Vite reports a
  767.43 kB minified JavaScript chunk and stale Browserslist data.
- Controlled SQLite API tests verified register/login/logout, owner isolation,
  workflow ownership, durable document metadata, guidance version creation,
  step updates, and completion-aware search/recommendations. `/api/health`
  returned 200 with MongoDB unavailable; authenticated registration returned
  503 because local PostgreSQL is not responding and the migration was not
  applied. No live MongoDB or PostgreSQL workflow was claimed.
- Direct upstream lookup failed (`github.com` DNS unavailable); cached
  `origin/main` and local `main` both remain at `e1ece85`. No commit or push
  was made.

Engineering implementation is substantially complete. The definition of done
is not fully satisfied for empirical ranking: five-factor ablation and quality
claims still require independently measured factor scores, a reviewed
five-factor weight vector, and human-adjudicated labels. Live PostgreSQL
migration and MongoDB-backed workflow verification also await those services.

## Git and scope

- Fetched `origin`; local `main` and `origin/main` were both at `e1ece85`.
- Working tree was clean before implementation. No fast-forward was needed.
- No commits or pushes were made.

## Implemented

- Added `agents/document_trust.py`, an explainable per-upload heuristic using
  observed validation, upload provenance, parser confidence and reconciliation
  signals. Missing image quality, document-set completeness and authenticity
  verification remain unavailable. Trust is not eligibility or readiness.
- `/api/validate-document` returns the trust explanation; the document review
  UI shows it separately from recognition confidence and says authenticity is
  unverified. Scheme-level document-trust ranking stays unavailable because
  durable authenticated citizen document aggregation does not exist.
- Added a reviewer CSV template and `evaluation.annotation_review` export,
  import, disagreement and progress commands. Machine suggestions are marked
  context only. Imports write separate human-review JSONL files and refuse to
  write `annotations.jsonl`.
- Fixed evaluation to use the adjudicated label for quality metrics. Added
  `benchmark_ranking` latency percentiles and stable output fingerprints;
  `run_evaluation` records runtime only when run with its real candidate and
  MongoDB inputs.
- Scheme detail UI exposes all five ranking diagnostics and preserves unknown
  values. Existing retrieval ordering and ranking weights are unchanged.

## Not implemented: citizen progress and DB migration

There is no authentication middleware, signed session/token identity, stable
pathway step ID/version, Alembic history, or durable citizen-upload model.
Member 1 workflow ownership compares request-supplied `user_id` with the DB
owner; it does not authenticate the caller. The UI profile in `sessionStorage`
is not an identity credential. Therefore no citizen progress, secure progress
API, migration or personalized readiness ranking was added. The required
tables and API contract are documented in
`MEMBER2_FINAL_IMPLEMENTATION_PLAN.md`.

No human labels were created. The 500 candidates and machine suggestions are
preserved; actual quality metrics and five-factor ablation remain pending.

## Validation

- `venv/bin/python -m pytest -q`: **115 passed, 2 skipped**, with three
  legacy collection warnings (test classes define constructors).
- `venv/bin/python -m compileall -q agents backend tests evaluation`: passed.
- `venv/bin/python -m evaluation.validate_annotation_candidates` and
  `venv/bin/python -m evaluation.validate_annotations`: passed; 500 candidates,
  0 human annotation rows, 0 adjudicated pairs.
- `venv/bin/python -m evaluation.annotation_review progress`: passed; 500
  candidate pairs pending annotation/adjudication.
- `npm test` from `frontend/`: **3 passed**; unknown eligibility remains
  distinct from eligible and ineligible in the shared UI classifier.
- `npm run build` from `frontend/`: passed; Vite warns about a >500 kB chunk.
- Read-only `/api/health` test-client request returned HTTP 200 but could not
  connect to local MongoDB (`agents_ready=false`, zero schemes). The real
  Mongo-backed retrieval/evaluation and authenticated live workflow could not
  be run in this environment. Unit/API integration tests use controlled
  fixtures and do not claim live database results.
- `git diff --check`: passed. No existing annotation or label data was
  modified.

## Run the application

From the repository root, start separate terminals:

```bash
cd backend && ../venv/bin/python app.py
```

```bash
cd frontend && npm run dev
```

The backend requires configured MongoDB, PostgreSQL and local model/index
assets; the frontend is served at `http://localhost:3000` per
`setup/SETUP.md`. Local MongoDB was unreachable during this pass, so the full
live backend path requires that service to be started and configured first.
