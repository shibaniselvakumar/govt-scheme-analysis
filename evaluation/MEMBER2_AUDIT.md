# Member 2 audit (2026-12-08)

## Repository state

- Branch: `main`.
- Git already contained modifications and untracked Member 2 files before this audit. Preserve them; no Git write operations performed.
- Required docs read: `README.md` and `API_CONTRACT.md` in this directory.
- Existing focused tests previously passed; full pytest discovery has collection errors because `others/test_llm.py` and `others/test_policy_query.py` open nonexistent `faiss_indexes/` files at import time.

## Ranking architecture and normalization

- `PolicyRetrieverAgent.retrieve_policies` calculates a single hybrid score from semantic retrieval, query/occupation token overlap, profile signals and retrieval boosts. The exact expression is in `agents/policy_retriever_agent.py`.
- Eligibility is a separate hard PASS/FAIL gate in `EligibilityAgent`; only eligible retrieved schemes are passed into completion ranking.
- The five conceptual factors are not exposed as five independent, normalized values. Relevance/profile alignment are mixed into the hybrid score. Eligibility is filtering. Document trust and pathway readiness are not included as all-candidate scores.
- `completion_ranker.py` clips `similarity_score / 2.4` to `[0,1]`; 2.4 is a theoretical ceiling approximation. A measured top-25/query sample is now recorded in `score_distribution.json` (500 candidates, raw scores 0.3973–1.0405; normalized median 0.3226). This is not a full-corpus distribution.
- Extended weights are alpha 0.7 and beta 0.3. Readiness subweights are documents 0.45, effort 0.25, registration 0.15, conflict 0.15; unavailable components are omitted and available weights renormalized. No relevance labels support choosing these weights yet.

## Burden, documents, readiness and recommendations

- `application_burden.py` counts mandatory/optional requirements against only PASS uploads and tracks conditional/unclassified entries. It does not have a persistent upload-status source. The current implementation exposes total listed application steps and known missing-document actions, while total remaining steps remain unknown because citizen progress is not stored.
- `document_validation_agent.py` extracts from MongoDB source text and no longer trusts the mismatched precomputed records. Parsing is conservative; some source text remains partial/unclassified. LLM classification is optional and accepts only verbatim source phrases.
- Registration requirement is conservatively read from procedure/eligibility text; citizen registration completion is not stored, so normally unknown.
- `default_conflict_lookup` returns unknown. No Member 1 adapter is integrated.
- `readiness_recommendations.py` proposes document, registration, conflict and submit actions, but cannot measure eligibility-unlocking effects; `schemes_unlocked` remains zero. There is no app workflow action data to prioritize beyond the available signals.

## Evaluation status

- `ranking_eval.py` contains precision@K, graded NDCG@K, burden summaries, ablations and alpha sensitivity helpers. Its CLI deliberately produces no metrics without real query-specific scores and human labels.
- `annotation_candidates.jsonl` contains 500 actual top-25 retrieval rows from 20 synthetic query/profile scenarios; 12/4/4 query-grouped train/dev/test split. All 500 labels remain pending, with no human/adjudicated judgments.
- Machine-readable descriptive burden/sensitivity/stability outputs and report scripts exist. Relevance metrics and five-independent-factor ablation remain blocked.

## Backend, storage, identity and frontend

- `backend/app.py` looks up schemes by MongoDB `_id`, enriches retrieval candidates, exposes required docs, and adds completion fields to `/api/search-schemes`.
- Required documents come from `documents_required_text`. The endpoint includes status/source metadata.
- Upload files are saved under the configured local upload folder, but upload records live in `DocumentValidationAgent.user_documents` in process memory; restart persistence is absent. No authentication mechanism validates client-supplied `citizen_id`; anonymous `None` identities are shared. Invalid scheme IDs are rejected before the upload file is saved.
- No PostgreSQL upload model exists. MongoDB (3,400 schemes) and PostgreSQL availability were verified. Read-only required-documents Mongo route and sentinel user route smoke tests passed; upload persistence/restart tests remain unsupported.
- Eligible schemes UI consumes completion ranking and recommendations. Synthetic API contract tests pass. `MEMBER3_API_REQUIREMENTS.md` records frontend coordination needs, especially unknown document requirements in upload UI.

## Remaining work and dependencies

| Work | Existing | Missing / risk | Files likely involved | Dependency |
| --- | --- | --- | --- | --- |
| Relevance dataset | Actual retrieval candidate export, validation, rubric/schema | Human annotation/adjudication (500 rows pending) | `evaluation/*`, `ranking_eval.py` | Human annotators |
| Production normalization | Measured 500-candidate score distribution | Broader query/corpus sample and independent original factor scores | `ranking_eval.py`, `completion_ranker.py`, report | More production retrieval runs/factor outputs |
| Burden/readiness | Heuristic features and API output | Persistent upload status, tested registration source, calibration | burden/ranker/backend | Backend storage/auth design |
| Conflict integration | Unknown default | Stable adapter to real Member 1 outputs and tests | `completion_ranker.py`, backend, integration doc/tests | Member 1 schema/API and test cases |
| API integration | Contract documented and frontend consumers exist | Contract validation and coordinated consumer confirmation | backend/tests/frontend | Member 3 API consumer expectations |
| Security/integration | Read-only Mongo/PostgreSQL route checks and synthetic citizen-isolation tests | Authenticated identity, restart persistence, authorized upload ownership checks | backend/models/tests | Product authentication/authorization contract |
