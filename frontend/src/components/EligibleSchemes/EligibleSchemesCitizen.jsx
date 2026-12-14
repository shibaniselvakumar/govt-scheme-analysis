import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  HelpCircle,
  Loader2,
  Scale,
  Search,
  ShieldQuestion,
  XCircle,
} from 'lucide-react'
import api from '../../utils/api'
import { useApp } from '../../context/AppContext'
import Button from '../ui/Button'
import { Badge } from '../ui/Badge'
import { EmptyState } from '../ui/EmptyState'
import SchemeDetailSheet from '../ui/SchemeDetailSheet'
import { cx } from '../../lib/cx'
import { eligibilityReason, passedRules, schemeId, schemeName } from '../../lib/workflow'
import { eligibilityStatus as getEligibilityStatus } from '../../lib/eligibility'
import SchemeReadinessSummary from './SchemeReadinessSummary'
import ReadinessRecommendations from './ReadinessRecommendations'

export default function EligibleSchemesCitizen() {
  const navigate = useNavigate()
  const location = useLocation()
  const notice = location.state?.notice || ''
  const {
    userProfile,
    setSelectedSchemes,
    setEligibleSchemes,
    setEligibilityOutputs,
    setEligibilityRun,
    addActivity,
  } = useApp()

  const [schemes, setSchemes] = useState([])
  const [eligible, setEligible] = useState([])
  const [rejected, setRejected] = useState([])
  const [completionRankingStatus, setCompletionRankingStatus] = useState('unavailable')
  const [completionRanking, setCompletionRanking] = useState([])
  const [readinessRecommendations, setReadinessRecommendations] = useState([])
  const [selected, setSelected] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [tab, setTab] = useState('eligible')
  const [detailScheme, setDetailScheme] = useState(null)
  const [expandedReason, setExpandedReason] = useState(null)
  const fatalError = Boolean(error) && schemes.length === 0 && !loading

  const eligibilityStatus = (scheme) => getEligibilityStatus(scheme, eligible)

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const response = await api.post('/api/search-schemes', { query: 'all', userProfile })
      const eligibleResults = response.data.eligible_schemes || []
      const rejectedResults = response.data.rejected_schemes || []
      setSchemes(response.data.top_schemes || [])
      setEligible(eligibleResults)
      setRejected(rejectedResults)
      setCompletionRankingStatus(response.data.completion_ranking_status || 'unavailable')
      setCompletionRanking(response.data.completion_ranking || [])
      setReadinessRecommendations(response.data.readiness_recommendations || [])
      setEligibleSchemes(eligibleResults)
      setEligibilityRun({
        schemes: response.data.top_schemes || [],
        eligibleSchemes: eligibleResults,
        rejectedSchemes: rejectedResults,
        updatedAt: new Date().toISOString(),
      })
      const unknownCount = rejectedResults.filter((item) => {
          const status = item?.component_scores?.eligibility?.status
          return status === 'unknown' || Boolean(item?.unknown_fields?.length) ||
            (item?.per_rule_results || []).some((rule) => rule?.status === 'UNKNOWN') ||
            Object.values(item?.eligibility_matrix || {}).some((rule) => rule?.status === 'UNKNOWN')
      }).length
      addActivity({
        kind: 'eligibility',
        title: 'Eligibility rules evaluated',
        detail: `${eligibleResults.length} eligible · ${rejectedResults.length - unknownCount} ineligible · ${unknownCount} unknown`,
        timestamp: new Date().toISOString(),
      })
    } catch (err) {
      setError(err.response?.data?.error || 'Eligibility results could not be loaded.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const selectedIds = useMemo(() => new Set(selected.map(schemeId)), [selected])

  const toggle = (scheme) => {
    const id = schemeId(scheme)
    setSelected((current) =>
      current.some((item) => schemeId(item) === id)
        ? current.filter((item) => schemeId(item) !== id)
        : [...current, scheme],
    )
  }

  const saveStepStatus = async (scheme, step, status) => {
    try {
      const result = await api.put(
        `/api/schemes/${encodeURIComponent(schemeId(scheme))}/application-progress/${encodeURIComponent(step.step_id)}`,
        { version: scheme.application_progress.version, status },
      )
      const progress = result.data.progress
      const readiness = progress.total_steps ? progress.completed_steps / progress.total_steps : null
      setEligible((current) => current.map((item) => schemeId(item) === schemeId(scheme)
        ? { ...item, application_progress: progress,
            component_scores: { ...item.component_scores,
              completion_readiness: { ...item.component_scores?.completion_readiness, score: readiness, status: readiness === null ? 'unavailable' : 'measured' } } }
        : item))
      setCompletionRanking((current) => current.map((item) => item.scheme_id === schemeId(scheme)
        ? { ...item, readiness_score: readiness,
            extended_score: readiness === null ? item.normalized_suitability : Math.round((0.7 * item.normalized_suitability + 0.3 * readiness) * 10000) / 10000,
            burden: { ...item.burden, remaining_steps: progress.total_steps - progress.completed_steps },
            application_progress: progress }
        : item))
      setReadinessRecommendations((current) => {
        const remaining = current.filter((item) => item.scheme_id !== schemeId(scheme))
        const nextStep = progress.steps.find((item) => item.status !== 'completed')
        return nextStep ? [...remaining, { scheme_id: schemeId(scheme), description: nextStep.label,
          action_type: 'complete_application_step', step_id: nextStep.step_id, version: progress.version }] : remaining
      })
    } catch (err) {
      setError(err.response?.data?.error || 'Application progress could not be saved.')
    }
  }

  const continueToEvidence = () => {
    if (!selected.length) return
    setSelectedSchemes(selected)
    const outputs = {}
    selected.forEach((scheme) => {
      outputs[schemeId(scheme)] = scheme
    })
    setEligibilityOutputs(outputs)
    addActivity({
      kind: 'eligibility',
      title: 'Schemes selected for evidence review',
      detail: selected.map(schemeName).join(' · '),
      timestamp: new Date().toISOString(),
    })
    navigate('/documents')
  }

  return (
    <div className="bg-surface pb-24">
      <div className="border-b border-ink-100 bg-white">
        <div className="container-page py-9 lg:py-11">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="max-w-2xl">
              <p className="eyebrow">Step 3 · Eligibility</p>
              <h1 className="mt-2 text-display-md text-ink-950">The rules, applied to your profile.</h1>
              <p className="mt-3 text-[14px] leading-relaxed text-ink-500">
                Every result below comes from the scheme’s structured eligibility rules. Select the schemes you want
                to take forward; the next step verifies documents and resolves any evidence conflicts.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link to="/relevant-schemes">
                <Button variant="secondary" size="sm"><Search className="h-3.5 w-3.5" /> Refine discovery</Button>
              </Link>
            </div>
          </div>

          {!fatalError && (
            <div className="mt-7 grid gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-ink-100 bg-surface-tint/60 px-4 py-3">
                <p className="text-[10.5px] font-semibold uppercase tracking-wide text-ink-400">Evaluated</p>
                <p className="mt-1 text-xl font-semibold tabular text-ink-900">{schemes.length}</p>
              </div>
              <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 px-4 py-3">
                <p className="text-[10.5px] font-semibold uppercase tracking-wide text-emerald-700">Eligible</p>
                <p className="mt-1 text-xl font-semibold tabular text-emerald-800">{eligible.length}</p>
              </div>
              <div className="rounded-xl border border-rose-100 bg-rose-50/70 px-4 py-3">
                <p className="text-[10.5px] font-semibold uppercase tracking-wide text-rose-700">Ineligible</p>
                <p className="mt-1 text-xl font-semibold tabular text-rose-800">{rejected.filter((item) => eligibilityStatus(item) === 'ineligible').length}</p>
              </div>
              <div className="rounded-xl border border-amber-100 bg-amber-50/70 px-4 py-3">
                <p className="text-[10.5px] font-semibold uppercase tracking-wide text-amber-700">Unknown</p>
                <p className="mt-1 text-xl font-semibold tabular text-amber-800">{rejected.filter((item) => eligibilityStatus(item) === 'unknown').length}</p>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="container-page pt-6">
        {completionRankingStatus === 'awaiting_saved_pathways' && (
          <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12px] leading-relaxed text-amber-900">
            Save a guidance pathway to track application steps. Until then, personal completion readiness stays unknown; eligibility and relevance remain separate assessments.
          </div>
        )}
        {notice && (
          <div role="status" className="mb-5 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <p className="text-[12.5px] leading-relaxed text-amber-900">{notice}</p>
          </div>
        )}

        {error && (
          <div role="alert" className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3">
            <p className="text-[12.5px] text-rose-700">{error}</p>
            <Button size="xs" variant="danger-soft" onClick={load}>Retry</Button>
          </div>
        )}

        {!fatalError && (
          <>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-xl border border-ink-200 bg-white p-1 shadow-soft">
                {[
                  { key: 'eligible', label: 'Eligible', count: eligible.length },
                  { key: 'rejected', label: 'Ineligible / unknown', count: rejected.length },
                ].map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setTab(item.key)}
                    className={cx(
                      'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-[12.5px] font-semibold transition',
                      tab === item.key ? 'bg-primary-900 text-white shadow-soft' : 'text-ink-500 hover:text-ink-800',
                    )}
                  >
                    {item.label}
                    <span className={cx('rounded-md px-1.5 py-0.5 text-[10px] tabular', tab === item.key ? 'bg-white/15' : 'bg-surface-tint')}>
                      {item.count}
                    </span>
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-ink-400">
                {selected.length > 0 ? `${selected.length} selected` : 'Select at least one eligible scheme to continue'}
              </p>
            </div>

            {loading ? (
              <div className="flex items-center gap-3 rounded-2xl border border-ink-100 bg-white p-8 text-[13px] text-ink-500">
                <Loader2 className="h-4 w-4 animate-spin text-primary-600" />
                Evaluating structured eligibility rules…
              </div>
            ) : tab === 'eligible' ? (
              eligible.length === 0 ? (
                <EmptyState
                  icon={ShieldQuestion}
                  title="No schemes currently pass every required rule"
                  description="Your rejected results below explain which rules did not match. You can refine discovery with a different search, or review the reasons."
                  action={<Button variant="secondary" size="sm" onClick={() => setTab('rejected')}>Review reasons</Button>}
                />
              ) : (
                <>
                <div className="space-y-3">
                  {eligible.map((scheme) => {
                    const id = schemeId(scheme)
                    const isSelected = selectedIds.has(id)
                    const rules = passedRules(scheme)
                    return (
                      <article
                        key={id}
                        className={cx(
                          'rounded-2xl border bg-white p-4 transition duration-300 sm:p-5',
                          isSelected ? 'border-primary-300 shadow-card ring-1 ring-primary-100' : 'border-ink-100 shadow-soft hover:border-ink-200',
                        )}
                      >
                        <div className="flex items-start gap-4">
                          <button
                            type="button"
                            onClick={() => toggle(scheme)}
                            aria-pressed={isSelected}
                            aria-label={`Select ${schemeName(scheme)}`}
                            className={cx(
                              'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition',
                              isSelected ? 'border-primary-700 bg-primary-800 text-white' : 'border-ink-300 bg-white text-transparent hover:border-primary-400',
                            )}
                          >
                            <Check className="h-3.5 w-3.5" strokeWidth={3} />
                          </button>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge tone="success" dot>Eligible</Badge>
                              {scheme.category && <Badge tone="neutral">{scheme.category}</Badge>}
                              {rules.length > 0 && (
                                <span className="text-[10.5px] text-ink-400">{rules.length} rule(s) satisfied</span>
                              )}
                            </div>
                            <h2 className="mt-2 text-[15px] font-semibold text-ink-950">{schemeName(scheme)}</h2>
                            <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-ink-500">
                              {scheme.description || 'No description is published for this scheme.'}
                            </p>

                            <SchemeReadinessSummary ranking={completionRanking.find((entry) => entry.scheme_id === id)} />
                            {scheme.application_progress && (
                              <details className="mt-3 rounded-xl border border-ink-100 bg-surface-tint/40 p-3">
                                <summary className="cursor-pointer text-[11px] font-semibold text-ink-700">
                                  Application steps · {scheme.application_progress.completed_steps}/{scheme.application_progress.total_steps} complete
                                </summary>
                                <ul className="mt-2 space-y-2">
                                  {scheme.application_progress.steps.map((step) => (
                                    <li key={step.step_id} className="flex items-start gap-2 text-[11px] text-ink-600">
                                      <input type="checkbox" checked={step.status === 'completed'} aria-label={`Mark ${step.label} complete`}
                                        onChange={(event) => saveStepStatus(scheme, step, event.target.checked ? 'completed' : 'not_started')}
                                        className="mt-0.5 accent-teal-700" />
                                      <span>{step.label}</span>
                                    </li>
                                  ))}
                                </ul>
                              </details>
                            )}

                            {rules.length > 0 && (
                              <details className="group mt-3">
                                <summary className="flex w-full cursor-pointer list-none items-center gap-1.5 text-[11.5px] font-semibold text-primary-700">
                                  <Scale className="h-3.5 w-3.5" /> Why this matches
                                  <ChevronDown className="h-3 w-3 transition group-open:rotate-180" />
                                </summary>
                                <ul className="mt-2 grid gap-1.5 rounded-xl border border-emerald-100 bg-emerald-50/50 p-3 sm:grid-cols-2">
                                  {rules.slice(0, 6).map((rule, index) => (
                                    <li key={`${rule.field}-${index}`} className="flex items-start gap-1.5 text-[11px] leading-relaxed text-emerald-900">
                                      <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0" />
                                      <span>
                                        <span className="font-semibold capitalize">{String(rule.field || 'rule').replace(/_/g, ' ')}</span>
                                        {rule.reason ? ` — ${rule.reason}` : ''}
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                              </details>
                            )}
                          </div>

                          <Button variant="ghost" size="xs" onClick={() => setDetailScheme(scheme)}>
                            Details
                          </Button>
                        </div>
                      </article>
                    )
                  })}
                </div>
                {readinessRecommendations.length > 0 && (
                  <div className="mt-5">
                    <ReadinessRecommendations recommendations={readinessRecommendations}
                      schemesById={Object.fromEntries(eligible.map((item) => [schemeId(item), schemeName(item)]))} />
                  </div>
                )}
                </>
              )
            ) : rejected.length === 0 ? (
              <EmptyState
                icon={CheckCircle2}
                title="No rejected schemes in this result set"
                description="Every evaluated scheme matched your profile. Continue to evidence review for the ones you want to apply for."
              />
            ) : (
              <div className="space-y-2.5">
                {rejected.map((scheme) => {
                  const id = schemeId(scheme)
                  const reason = eligibilityReason(scheme)
                  const open = expandedReason === id
                  const rules = scheme.per_rule_results || []
                  return (
                    <article key={id} className="rounded-2xl border border-ink-100 bg-white p-4 shadow-soft sm:p-5">
                      <div className="flex items-start gap-3">
                        <span className={cx(
                          'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border',
                          eligibilityStatus(scheme) === 'unknown'
                            ? 'border-amber-100 bg-amber-50 text-amber-700'
                            : 'border-rose-100 bg-rose-50 text-rose-600',
                        )}>
                          {eligibilityStatus(scheme) === 'unknown' ? (
                            <HelpCircle className="h-3.5 w-3.5" />
                          ) : (
                            <XCircle className="h-3.5 w-3.5" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <h2 className="text-[13.5px] font-semibold text-ink-900">{schemeName(scheme)}</h2>
                          <Badge tone={eligibilityStatus(scheme) === 'unknown' ? 'warning' : 'danger'}>
                            {eligibilityStatus(scheme) === 'unknown' ? 'Unknown — review needed' : 'Ineligible on current profile'}
                          </Badge>
                          <p className="mt-1 text-[11.5px] leading-relaxed text-ink-500">
                            {reason || 'This scheme did not pass the available eligibility rules.'}
                          </p>
                          {rules.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setExpandedReason(open ? null : id)}
                              className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-primary-700"
                            >
                              {open ? 'Hide rule detail' : 'Show rule detail'}
                              <ChevronDown className={cx('h-3 w-3 transition', open && 'rotate-180')} />
                            </button>
                          )}
                          {open && (
                            <ul className="mt-2 space-y-1.5 rounded-xl border border-ink-100 bg-surface-tint/60 p-3">
                              {rules.map((rule, index) => (
                                <li key={`${rule.field}-${index}`} className="flex flex-wrap items-center gap-2 text-[11px]">
                                  <Badge tone={rule.status === 'FAIL' ? 'danger' : rule.status === 'UNKNOWN' ? 'warning' : 'success'}>
                                    {rule.status}
                                  </Badge>
                                  <span className="font-semibold capitalize text-ink-700">
                                    {String(rule.field || 'rule').replace(/_/g, ' ')}
                                  </span>
                                  <span className="text-ink-500">{rule.reason}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                        <Button variant="ghost" size="xs" onClick={() => setDetailScheme(scheme)}>
                          Details
                        </Button>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}

            <div className="mt-6 flex items-start gap-2.5 rounded-xl border border-ink-100 bg-white px-4 py-3 shadow-soft">
              <HelpCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-400" />
              <p className="text-[11px] leading-relaxed text-ink-500">
                Eligibility here is a rule-based assessment, not an approval. The evidence step verifies that document
                values agree with your profile before application guidance is produced.
              </p>
            </div>
          </>
        )}
      </div>

      {/* STICKY SELECTION BAR */}
      {selected.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-ink-200 bg-white/95 backdrop-blur-xl">
          <div className="container-page flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-50 text-[12px] font-bold text-primary-800">
                {selected.length}
              </span>
              <div className="text-[12px] leading-tight">
                <p className="font-semibold text-ink-900">Scheme(s) selected</p>
                <p className="max-w-[420px] truncate text-[10.5px] text-ink-500">
                  {selected.map(schemeName).join(' · ')}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelected([])}
                className="text-[11.5px] font-medium text-ink-500 hover:text-ink-800"
              >
                Clear
              </button>
              <Button size="md" onClick={continueToEvidence}>
                Continue to evidence <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      )}

      <SchemeDetailSheet
        scheme={detailScheme}
        eligibility={detailScheme ? eligibilityStatus(detailScheme) : 'unknown'}
        onClose={() => setDetailScheme(null)}
        primaryLabel="Continue to evidence"
      />
    </div>
  )
}
