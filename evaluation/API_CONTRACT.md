# Member 2 API diagnostics and integration boundary

## Scheme search

`POST /api/search-schemes` keeps `top_schemes`, `eligible_schemes`,
`rejected_schemes`, and `_system`. Each returned scheme includes
`component_scores` with exactly these dimensions:

- `relevance`: measured query embedding and query-token contribution.
- `profile_alignment`: measured profile embedding/rules and existing profile
  boosts.
- `eligibility`: PASS/FAIL/unknown result from the existing hard gate. A
  numeric 1/0 is categorical, not a probability; unknown criteria remain
  `null` in diagnostics. The hard gate itself is unchanged.
- `document_trust`: unavailable and `null`; no independent scheme-level trust
  measure exists.
- `completion_readiness`: unavailable and `null` until authenticated,
  citizen-scoped application-step progress exists.

Each factor carries `status` and `provenance`. The retriever also exposes
`unattributed_ranking_adjustments` for the existing benchmark boost rather
than misattributing that boost to profile alignment. The retriever's final
score and ordering are unchanged.

For API compatibility, the response includes `completion_ranking` and
`readiness_recommendations` as empty arrays, plus
`completion_ranking_status="blocked_missing_authenticated_progress_contract"`.
The endpoint does not trust a client-supplied `userProfile.user_id` as
authentication and does not use Member 1 evidence workflow state to calculate
completion readiness. Production ranking weights are unchanged.

## Required documents and uploads

`POST /api/get-required-documents` returns `required_documents`,
`requirements_status` (`known`, `partial`, `unknown`), and source
`mongodb.documents_required_text`. An unknown scheme is rejected before an
upload file is saved.

Document validation accepts an optional `citizen_id` as an in-memory storage
partition for the legacy flow. This value does not authenticate a caller and
is not used for completion ranking. When an evidence workflow is supplied,
the existing workflow-owner check selects the user ID for that in-memory
partition; that check is not authentication. Member 1 evidence workflow
state/events are persisted separately in PostgreSQL.

## Member 1 output

The actual Member 1 output is the internal evidence workflow snapshot. Its
`reconciliation.attributes[]` and scheme-specific
`decision_relevance.schemes[]` are described in
`MEMBER1_INTEGRATION_REQUIREMENTS.md`. The Member 2 adapter maps only an exact
scheme result after workflow membership and owner-ID checks. Unknown or
unavailable remains unknown; a conflict cannot overwrite eligibility.
Registration completion is absent from this interface and remains unknown.
