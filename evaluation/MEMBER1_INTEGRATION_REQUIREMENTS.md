# Member 1 to Member 2 integration

## Actual interface discovered in latest GitHub code

The Member 1 implementation is internal Python workflow state, not a separate
public conflict endpoint. `AdaptiveEvidenceOrchestrator.get_status()` returns
the evidence workflow snapshot used by `backend/app.py`:

- `workflow_id`, `scheme_ids`, `current_profile`, `reconciliation`, and
  `decision_relevance`.
- `reconciliation.attributes[]` reports `attribute`, `status`, profile and
  document evidence, and an explanation. Attribute states include
  `consistent`, `benign`, `conflicting`, and `missing`.
- `decision_relevance.schemes[]` is scheme-specific and reports
  `scheme_id`, `assessment`, `review_required`, optional affected `attributes`,
  and an explanation. Observed assessments include `relevant`,
  `not_relevant`, `indeterminate`, and `unavailable`.
- `decision_relevance.affected_scheme_ids` and
  `review_required_scheme_ids` summarize those per-scheme results.

The backend persists workflow state in `evidence_workflows.state_json` and
append-only event records in `evidence_events`. These tables link to
`users.id`; the workflow routes use a caller-supplied `user_id` and check it
against the workflow owner. The current code does not establish that the
caller is authenticated, so that ID is not accepted as a verified citizen
identity by Member 2 ranking.

## Member 2 handling

`agents/member1_conflict_adapter.py` maps the actual snapshot's
`decision_relevance.schemes[]` for one exact scheme and verifies workflow
membership and owner-ID agreement. It maps `relevant` to unresolved conflict,
`not_relevant` to clear, and `indeterminate`/`unavailable` or malformed data
to unknown. It never changes the EligibilityAgent's decision. Registration
remains unknown because the Member 1 output has no registration-completion
field.

The search API exposes the five component fields but reports completion
readiness as unavailable. It does not use client-supplied IDs or evidence
workflow history to rank readiness. Member 1 stores evidence observations
and reconciliation events, but it does not store completed application steps
per authenticated citizen and scheme. A conflict signal is not a substitute
for application progress.

## Remaining contract needs

- Authentication middleware must provide a verified user principal to
  workflow routes; comparing a request `user_id` with a database owner is not
  authentication.
- A stable, versioned pathway step ID and a durable per-user/per-scheme step
  status contract are needed before readiness can use completion state.
- Registration status needs an authoritative source and explicit states.
- The adapter tests use shape-only fixtures; no live Member 1 service or real
  citizen conflict records are used for Member 2 ranking.

## Final integration boundary (2026-12-10)

Document upload already calls Member 1 evidence extraction/reconciliation and
persists workflow observations through the existing evidence workflow. The
Member 2 adapter accepts the resulting `get_status()` snapshot and preserves
`workflow_id`, per-scheme assessment, affected attributes, `review_required`,
and reconciliation status in its `ConflictSignal`. `relevant` stays an
unresolved conflict, `not_relevant` is clear for that scheme, and
`indeterminate`/`unavailable`/malformed data stays unknown. It does not produce
an eligibility PASS or bypass the EligibilityAgent hard gate.

The search endpoint exposes five factor diagnostics. Eligibility status is
derived from EligibilityAgent output; a rejected result with UNKNOWN criteria
is labeled `unknown`, with a null score, and cannot enter `eligible_schemes`.
Relevance and profile alignment retain independent retriever contributions.
Document trust and personalized completion readiness remain unavailable.
The eligibility UI separates eligible, ineligible and unknown states; the
evidence workflow UI distinguishes conflicting evidence, review-required
schemes and unresolved re-evaluation.

No authenticated principal is available in the backend. Existing workflow
owner checks compare a supplied ID to the stored owner, which is not
authentication. Document upload metadata also remains in process memory.
Therefore Member 2 does not attach workflow conflicts, PASS uploads, or
registration state to a citizen's search ranking/recommendations. Required
inputs to finish that step are: verified server-side user identity; a durable
upload/document validation record keyed to that identity and scheme; an
authoritative registration state; and versioned pathway step IDs with
per-user/per-scheme statuses. Until those are available, personal readiness
must remain unavailable, and the adapter can only be contract-tested against
synthetic snapshots.
