# Member 3 API coordination notes

`evaluation/API_CONTRACT.md` is the current response contract. The search
response preserves `top_schemes`, `eligible_schemes`, `rejected_schemes`, and
`_system`, then adds `completion_ranking` and `readiness_recommendations`.
Ranking is restricted to candidates that passed the existing eligibility
gate. Completion entries use stable string `scheme_id` values.

## Frontend behaviors to confirm/update

- Read `readiness_score: null` as unknown; do not show it as 0%.
- Show `burden.requirements_status` (`known`/`partial`/`unknown`) and keep
  conditional/unclassified docs distinct from optional/mandatory requirements.
- `remaining_steps` is currently `null` because citizen progress is not
  persisted. `application_step_count` and
  `known_remaining_document_actions` are separate signals.
- Conflict and registration are unknown unless future authenticated evidence
  supplies a value. `data_quality` carries these statuses.
- Recommendations include `action_priority`, `requirement_status`, `source`,
  `schemes_affected`, and nullable `expected_readiness_gain`.
  `schemes_unlocked` is always zero because eligibility impact is not inferred.

The eligible-scheme screen currently consumes completion ranking. The document
upload consumer should also retain the endpoint's `requirements_status`; today
it receives the document map only and may treat conditional/unclassified rules
as optional/complete. Coordinate that adjustment with Member 3 before merging
frontend ownership. The frontend currently sends `citizen_id` from profile
state; the backend has no authentication to validate it, so this must not be
treated as a secure identity boundary.

Synthetic API contract tests live in `tests/test_api_contract.py`. Live,
read-only MongoDB/PostgreSQL route smoke tests are opt-in in
`tests/test_live_database_integration.py`.
