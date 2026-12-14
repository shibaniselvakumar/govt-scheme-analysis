# Member 2 API diagnostics and authenticated progress contract

## Authentication and citizen ownership

`POST /api/auth/register` creates a profile account using a Werkzeug `scrypt`
password hash and returns a random 12-hour bearer token. `POST /api/auth/login`
issues another token; only the token's SHA-256 hash is stored. `POST
/api/auth/logout` revokes the current token, and `GET /api/auth/me` returns the
authenticated profile. Client-supplied `user_id`/`citizen_id` fields never
establish identity. Protected APIs return 401 without a valid bearer token.

Apply `backend/migrations/001_member2_citizen_progress.up.sql` before enabling
auth endpoints in a deployment; the reversible `.down.sql` removes the added
tables and their citizen data. The application continues to create the legacy
Member 1 workflow tables only. It returns 503 when the Member 2 migration has
not been applied.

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
- `document_trust`: mean of that authenticated citizen's saved per-upload
  processing-trust heuristics when available. It does not verify authenticity.
- `completion_readiness`: completed steps / steps in the latest saved pathway
  version for that citizen and scheme. It remains null before a pathway is
  saved.

Each factor carries `status` and `provenance`. The retriever also exposes
`unattributed_ranking_adjustments` for the existing benchmark boost rather
than misattributing that boost to profile alignment. The retriever's final
score and ordering are unchanged.

`completion_ranking` includes only eligible schemes with saved pathways and
uses the existing 0.7 suitability / 0.3 readiness blend. Candidates without
a saved pathway stay out of this list and retain unknown readiness in their
component diagnostics.
`readiness_recommendations` returns the first unfinished saved step per scheme.
Neither changes `top_schemes` or the hard eligibility gate. Five-factor
ablation remains unavailable until independent factor inputs and reviewed
five-factor weights are supplied.

## Required documents and uploads

`POST /api/get-required-documents` returns `required_documents`,
`requirements_status` (`known`, `partial`, `unknown`), and source
`mongodb.documents_required_text`. An unknown scheme is rejected before an
upload file is saved.

Document upload is authenticated and associates validation status, trust
details and extracted evidence with the bearer principal and Mongo scheme ID.
Uploaded bytes stay in the configured private upload directory; PostgreSQL
stores a random storage key, never an absolute path. `GET
/api/schemes/{scheme_id}/documents` returns only that citizen's document
metadata. The agent rehydrates prior PASS/FAIL upload state from these records
after process restart. Evidence workflow routes are authenticated as well;
legacy request-supplied citizen IDs are ignored for ownership decisions.

## Application pathway progress

Authenticated `POST /api/generate-guidance` stores an immutable pathway
version derived from the ordered phase/action content and returns stable
step IDs. `GET /api/schemes/{scheme_id}/application-progress` returns the
latest version for the principal. `PUT
/api/schemes/{scheme_id}/application-progress/{step_id}` takes `version` and
`status` (`not_started`, `in_progress`, `completed`, `blocked`). It verifies
that the version and step belong to the authenticated user. A changed pathway
creates another version and does not inherit prior completion statuses.
PostgreSQL also enforces a composite owner/scheme/version foreign key.

## Member 1 output

The actual Member 1 output is the internal evidence workflow snapshot. Its
`reconciliation.attributes[]` and scheme-specific
`decision_relevance.schemes[]` are described in
`MEMBER1_INTEGRATION_REQUIREMENTS.md`. The Member 2 adapter maps only an exact
scheme result after workflow membership and owner-ID checks. Unknown or
unavailable remains unknown; a conflict cannot overwrite eligibility.
Registration completion is absent from this interface and remains unknown.
