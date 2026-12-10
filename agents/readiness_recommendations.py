# agents/readiness_recommendations.py
"""
Generates actionable, scheme-specific recommendations to improve a citizen's
completion-readiness score, and prioritizes them across all of a citizen's
eligible schemes.

Each recommendation's priority is its *expected readiness-score gain*: the
module simulates the burden/readiness state after the action is taken and
diffs it against compute_readiness_contribution, so priority comes from the
same formula used for ranking rather than a separate ad-hoc weight.
Cross-scheme priority additionally counts how many distinct schemes an
action would unlock (e.g. one missing Aadhaar card can block several
schemes at once).

This module does not duplicate PathwayGenerationAgent: it does not generate
step-by-step application guidance text for a single scheme. It only decides,
across the citizen's whole eligible set, which action is worth doing next.
"""

from dataclasses import dataclass, asdict

from .application_burden import (
    ApplicationBurdenFeatures,
    compute_application_burden,
)
from .completion_ranker import ConflictSignal, compute_readiness_contribution


@dataclass
class Recommendation:
    scheme_id: str
    action_type: str   # obtain_mandatory_document | upload_optional_document |
                        # complete_registration | resolve_conflict | submit_application
    description: str
    expected_readiness_gain: float | None
    schemes_unlocked: int = 0  # kept for API compatibility; eligibility impact is not inferred
    schemes_affected: int = 1
    source: str = "mongodb.documents_required_text"
    requirement_status: str = "mandatory"
    action_priority: int = 0
    eligibility_impact: str = "eligible_only"

    def to_dict(self) -> dict:
        return asdict(self)


def _gain_from_mandatory_document(
    scheme: dict,
    required_documents: dict,
    submitted_document_keys: set,
    registration_completed: bool,
    conflict: ConflictSignal,
    doc_key: str,
) -> float:
    before = compute_application_burden(scheme, required_documents, submitted_document_keys, registration_completed)
    after = compute_application_burden(
        scheme, required_documents, submitted_document_keys | {doc_key}, registration_completed
    )
    after_score = compute_readiness_contribution(after, conflict)
    before_score = compute_readiness_contribution(before, conflict)
    return round(after_score - before_score, 4) if after_score is not None and before_score is not None else None


def _gain_from_registration(
    scheme: dict,
    required_documents: dict,
    submitted_document_keys: set,
    conflict: ConflictSignal,
) -> float:
    before = compute_application_burden(scheme, required_documents, submitted_document_keys, registration_completed=False)
    after = compute_application_burden(scheme, required_documents, submitted_document_keys, registration_completed=True)
    after_score = compute_readiness_contribution(after, conflict)
    before_score = compute_readiness_contribution(before, conflict)
    return round(after_score - before_score, 4) if after_score is not None and before_score is not None else None


def _gain_from_conflict_resolution(burden: ApplicationBurdenFeatures) -> float:
    resolved = ConflictSignal(unresolved_conflict=False)
    unresolved = ConflictSignal(unresolved_conflict=True)
    resolved_score = compute_readiness_contribution(burden, resolved)
    unresolved_score = compute_readiness_contribution(burden, unresolved)
    return round(resolved_score - unresolved_score, 4) if resolved_score is not None and unresolved_score is not None else None


def generate_scheme_recommendations(
    scheme: dict,
    required_documents: dict,
    submitted_document_keys: set,
    registration_completed: bool,
    conflict: ConflictSignal,
) -> list[Recommendation]:
    """Recommendations for a single scheme, unordered (caller sorts/aggregates)."""
    scheme_id = str(scheme.get("scheme_id") or scheme.get("_id") or "")
    burden = compute_application_burden(scheme, required_documents, submitted_document_keys, registration_completed)
    recommendations: list[Recommendation] = []

    for doc_key, doc_name in zip(burden.missing_mandatory_document_keys, burden.missing_mandatory_document_names):
        recommendations.append(Recommendation(
            scheme_id=scheme_id,
            action_type="obtain_mandatory_document",
            description=f"Obtain and upload {doc_name}.",
            expected_readiness_gain=_gain_from_mandatory_document(
                scheme, required_documents, submitted_document_keys, registration_completed, conflict, doc_key
            ),
            source=required_documents[doc_key].get("source", "mongodb.documents_required_text"),
            requirement_status=required_documents[doc_key].get("requirement_status", "mandatory"),
            action_priority=3,
        ))

    for doc_name in burden.missing_optional_document_names:
        recommendations.append(Recommendation(
            scheme_id=scheme_id,
            action_type="upload_optional_document",
            description=f"Upload {doc_name} to strengthen the application.",
            expected_readiness_gain=0.0,  # optional docs are not part of the readiness formula today
            requirement_status="optional",
            action_priority=1,
        ))

    if burden.registration_pending:
        recommendations.append(Recommendation(
            scheme_id=scheme_id,
            action_type="complete_registration",
            description="Complete the scheme's separate registration/enrolment step.",
            expected_readiness_gain=_gain_from_registration(scheme, required_documents, submitted_document_keys, conflict),
            source="scheme registration text; citizen completion status unavailable",
            requirement_status="mandatory",
            action_priority=2,
        ))

    if conflict.unresolved_conflict:
        recommendations.append(Recommendation(
            scheme_id=scheme_id,
            action_type="resolve_conflict",
            description="Resolve the outstanding evidence conflict for this scheme.",
            expected_readiness_gain=_gain_from_conflict_resolution(burden),
            source="Member 1 conflict adapter",
            requirement_status="conditional",
            action_priority=3,
        ))

    if not burden.critical_steps_incomplete and not burden.registration_pending and not conflict.unresolved_conflict:
        recommendations.append(Recommendation(
            scheme_id=scheme_id,
            action_type="submit_application",
            description="All requirements are met — submit the application.",
            expected_readiness_gain=0.0,
        ))

    return recommendations


def prioritize_recommendations(all_recommendations: list[Recommendation]) -> list[Recommendation]:
    """
    Merge recommendations with an identical description across schemes (the
    same missing document needed by several schemes counts once, with its
    gains summed), and order by (schemes_unlocked desc, total gain desc).
    """
    grouped: dict[str, list[Recommendation]] = {}
    for rec in all_recommendations:
        grouped.setdefault(rec.description, []).append(rec)

    aggregated: list[Recommendation] = []
    for description, recs in grouped.items():
        scheme_ids = sorted({r.scheme_id for r in recs})
        known_gains = [r.expected_readiness_gain for r in recs if r.expected_readiness_gain is not None]
        total_gain = round(sum(known_gains), 4) if len(known_gains) == len(recs) else None
        aggregated.append(Recommendation(
            scheme_id=",".join(scheme_ids),
            action_type=recs[0].action_type,
            description=description,
            expected_readiness_gain=total_gain,
            schemes_unlocked=0,
            schemes_affected=len(scheme_ids),
        ))

    aggregated.sort(key=lambda r: (r.eligibility_impact != "blocks_eligibility", -r.schemes_affected, -(r.expected_readiness_gain if r.expected_readiness_gain is not None else -1.0), -r.action_priority, r.description))
    return aggregated
