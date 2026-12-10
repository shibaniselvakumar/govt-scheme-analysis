# agents/completion_ranker.py
"""
Extends the existing relevance+profile ranking (PolicyRetrieverAgent's
final_score) with an Application Readiness Contribution derived from
application_burden.py. Eligibility is not re-derived here — by the time a
scheme reaches this module it has already passed EligibilityAgent's PASS/FAIL
gate, so eligibility is a pre-filter, not a weighted term (see ranking audit).
Document-trust and pathway-readiness signals are not included as separate
weighted terms either: neither exists today as a per-scheme, all-candidates
score (document confidence only exists for documents already uploaded;
pathway steps are LLM-generated per scheme on demand). Their structural
proxies are what application_burden.py computes instead.

Normalization of the existing signal
-------------------------------------
PolicyRetrieverAgent.final_score is unbounded in practice (theoretical
ceiling ~2.4: semantic 0.72 + lexical 0.40 + profile 0.77 + boosts 0.52).
It is min-max normalized here against EXISTING_SCORE_CEILING and clipped to
[0, 1]. None/negative scores are clipped to 0. This is a documented
approximation — the true ceiling is rarely hit because `1/(1+L2)` rarely
reaches 1.

Direction
---------
- normalized_suitability: higher = better (more relevant/profile-aligned).
- readiness_contribution: higher = easier to complete (fewer missing
  documents, less remaining effort, no pending registration, no unresolved
  evidence conflict).
- extended_score = ALPHA * normalized_suitability + BETA * readiness_contribution.

Missing/invalid values
-----------------------
A missing existing_score normalizes to 0.0. Unknown readiness components are
omitted and remaining weights are renormalized. If every readiness component
is unknown, readiness is null and the extended score falls back to suitability.

Conflict signal
----------------
Evidence-conflict information depends on Member 1's evidence_reconciliation
module. `conflict_lookup` currently reports unknown; connect Member 1's adapter
when its contract is available.

Tie-breaking
------------
Sort by extended_score desc, then normalized_suitability desc, then
scheme_id asc, so ordering is fully deterministic.
"""

from dataclasses import dataclass
from typing import Callable
import math

from .application_burden import ApplicationBurdenFeatures

# Existing suitability score ceiling, per the ranking audit.
EXISTING_SCORE_CEILING = 2.4

# Extended-score weights. Not required to sum to 1 (so experiments can
# over/under-weight readiness), but the documented default does for
# interpretability.
DEFAULT_ALPHA = 0.7   # weight on existing suitability
DEFAULT_BETA = 0.3    # weight on readiness contribution

# Readiness-contribution sub-weights (must sum to 1).
READINESS_WEIGHTS = {
    "documents": 0.45,
    "effort": 0.25,
    "registration": 0.15,
    "conflict": 0.15,
}


@dataclass
class ConflictSignal:
    unresolved_conflict: bool | None = None
    status: str = "unknown"
    affected_attributes: tuple[str, ...] = ()
    eligibility_may_be_affected: bool | None = None
    source: str = "not_integrated"
    reconciliation_status: str = "unknown"
    registration_status: str = "unknown"


def default_conflict_lookup(scheme_id: str) -> ConflictSignal:
    """Unknown until a Member 1 evidence adapter is configured."""
    return ConflictSignal()


def normalize_existing_score(raw_score: float | None) -> float:
    """Min-max normalize PolicyRetrieverAgent.final_score into [0, 1]."""
    if raw_score is None:
        return 0.0
    try:
        value = float(raw_score)
    except (TypeError, ValueError):
        return 0.0
    if not math.isfinite(value):
        return 0.0
    return max(0.0, min(1.0, value / EXISTING_SCORE_CEILING))


def _validate_weight_vector(weights: dict, names: set[str], label: str) -> None:
    if set(weights) != names:
        raise ValueError(f"{label} must define exactly {sorted(names)}")
    if any(not isinstance(value, (int, float)) or not math.isfinite(value) or value < 0 for value in weights.values()):
        raise ValueError(f"{label} weights must be finite and nonnegative")
    if not math.isclose(sum(weights.values()), 1.0, abs_tol=1e-9):
        raise ValueError(f"{label} weights must sum to 1")


def compute_readiness_contribution(
    burden: ApplicationBurdenFeatures,
    conflict: ConflictSignal,
    weights: dict = READINESS_WEIGHTS,
) -> float | None:
    """
    Heuristic 0-1 readiness contribution. This is a feature-based score, not
    a calibrated probability of successful completion — no labeled outcome
    data exists yet to calibrate against.
    """
    _validate_weight_vector(weights, set(READINESS_WEIGHTS), "Readiness")
    components = {}
    if burden.requirements_status == "known":
        components["documents"] = 1.0 - burden.missing_document_severity
    if burden.remaining_steps_status != "unknown":
        components["effort"] = 1.0 - burden.estimated_effort_score
    if burden.registration_status in {"not_required", "completed", "incomplete"}:
        components["registration"] = 0.0 if burden.registration_status == "incomplete" else 1.0
    if conflict.unresolved_conflict is not None:
        components["conflict"] = 0.0 if conflict.unresolved_conflict else 1.0
    available_weight = sum(weights[name] for name in components)
    if not available_weight:
        return None
    return sum(weights[name] * value for name, value in components.items()) / available_weight


@dataclass
class RankingCandidate:
    scheme_id: str
    scheme: dict
    existing_score: float  # raw PolicyRetrieverAgent final_score


@dataclass
class RankedScheme:
    scheme_id: str
    scheme: dict
    normalized_suitability: float
    readiness_score: float | None
    extended_score: float
    burden: ApplicationBurdenFeatures


def rank_schemes(
    candidates: list[RankingCandidate],
    burden_lookup: Callable[[dict], ApplicationBurdenFeatures],
    conflict_lookup: Callable[[str], ConflictSignal] = default_conflict_lookup,
    alpha: float = DEFAULT_ALPHA,
    beta: float = DEFAULT_BETA,
) -> list[RankedScheme]:
    """
    Re-rank already-eligible candidates by extended score. `burden_lookup`
    takes a scheme dict and returns its ApplicationBurdenFeatures — callers
    typically wrap application_burden.compute_application_burden with the
    scheme's required-document rules already resolved.
    """
    if not math.isfinite(alpha) or not math.isfinite(beta) or alpha < 0 or beta < 0 or not math.isclose(alpha + beta, 1.0, abs_tol=1e-9):
        raise ValueError("alpha and beta must be finite, nonnegative, and sum to 1")
    ranked = []
    for candidate in candidates:
        burden = burden_lookup(candidate.scheme)
        conflict = conflict_lookup(candidate.scheme_id)

        normalized_suitability = normalize_existing_score(candidate.existing_score)
        readiness_score = compute_readiness_contribution(burden, conflict)
        # If readiness evidence is wholly unknown, remove that factor and
        # renormalize to suitability instead of treating unknown as zero.
        extended_score = (
            (alpha * normalized_suitability) + (beta * readiness_score)
            if readiness_score is not None else normalized_suitability
        )

        ranked.append(RankedScheme(
            scheme_id=candidate.scheme_id,
            scheme=candidate.scheme,
            normalized_suitability=round(normalized_suitability, 4),
            readiness_score=round(readiness_score, 4) if readiness_score is not None else None,
            extended_score=round(extended_score, 4),
            burden=burden,
        ))

    ranked.sort(key=lambda r: (-r.extended_score, -r.normalized_suitability, r.scheme_id))
    return ranked
