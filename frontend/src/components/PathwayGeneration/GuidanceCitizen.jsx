import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  Compass,
  ExternalLink,
  FileText,
  FileWarning,
  RefreshCw,
  Route,
  Search,
} from 'lucide-react'
import { useApp } from '../../context/AppContext'
import api from '../../utils/api'
import Button from '../ui/Button'
import { Badge } from '../ui/Badge'
import { Panel } from '../ui/Panel'
import { EmptyState } from '../ui/EmptyState'
import { cx } from '../../lib/cx'
import { titleCase } from '../../lib/format'
import { WORKFLOW_STATUS, reconciliationSummary, schemeId } from '../../lib/workflow'
import JourneyLandscape from './journey/JourneyLandscape'
import JourneyDetail from './journey/JourneyDetail'
import {
  buildJourney,
  destinationById,
  normalizePlan,
  planStepCount,
} from './journey/journeyModel'

function SummaryCard({ icon: Icon, label, value, hint, tone = 'neutral' }) {
  const tones = {
    primary: 'border-primary-100 bg-primary-50/60 text-primary-900',
    warning: 'border-amber-100 bg-amber-50/60 text-amber-900',
    neutral: 'border-ink-100 bg-surface-tint/60 text-ink-900',
  }
  const iconTones = {
    primary: 'text-primary-700',
    warning: 'text-amber-700',
    neutral: 'text-ink-500',
  }
  return (
    <div className={cx('rounded-xl border px-4 py-3', tones[tone] || tones.neutral)}>
      <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] opacity-70">
        <Icon className={cx('h-3 w-3', iconTones[tone] || iconTones.neutral)} /> {label}
      </p>
      <p className="mt-1 truncate text-[13.5px] font-semibold">{value}</p>
      {hint && <p className="mt-0.5 line-clamp-2 text-[10.5px] leading-relaxed opacity-70">{hint}</p>}
    </div>
  )
}

function FailedPlanPanel({ plan }) {
  return (
    <Panel className="mt-6 p-6">
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
        <div className="min-w-0">
          <p className="text-[14px] font-semibold text-ink-900">{plan.scheme_name}</p>
          <p className="mt-1 text-[12.5px] leading-relaxed text-rose-700">
            {plan.error || 'The backend returned an empty plan for this scheme.'}
          </p>
          <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-500">
            The illustrated journey cannot show verified guidance for this scheme until the plan is
            generated successfully. Your eligibility and evidence state have not been changed.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link to="/documents">
              <Button size="sm">
                Review evidence <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
            <Link to="/eligible-schemes">
              <Button size="sm" variant="secondary">
                Review eligibility
              </Button>
            </Link>
          </div>
        </div>
      </div>
    </Panel>
  )
}

function SavedApplicationProgress({ schemeId, progress }) {
  const [current, setCurrent] = useState(progress)
  const [error, setError] = useState('')
  useEffect(() => setCurrent(progress), [progress])
  if (!current?.steps?.length) return null
  const completed = current.steps.filter((step) => step.status === 'completed').length
  const update = async (step, done) => {
    setError('')
    try {
      const response = await api.put(
        `/api/schemes/${encodeURIComponent(schemeId)}/application-progress/${encodeURIComponent(step.step_id)}`,
        { version: current.version, status: done ? 'completed' : 'not_started' },
      )
      setCurrent(response.data.progress)
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Progress could not be saved.')
    }
  }
  return (
    <Panel className="p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-[13px] font-semibold text-ink-900">Your application progress</h2>
          <p className="text-[11px] text-ink-500">{completed} of {current.steps.length} steps marked complete</p>
        </div>
        <span className="rounded-full bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800">
          {Math.round((completed / current.steps.length) * 100)}%
        </span>
      </div>
      {error && <p role="alert" className="mt-2 text-[11px] text-rose-700">{error}</p>}
      <ul className="mt-3 space-y-2">
        {current.steps.map((step) => (
          <li key={step.step_id} className="flex items-start gap-2 text-[11.5px] text-ink-700">
            <input type="checkbox" checked={step.status === 'completed'} aria-label={`Mark ${step.label} complete`}
              onChange={(event) => update(step, event.target.checked)} className="mt-0.5 accent-teal-700" />
            <span>{step.label}</span>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

function PendingDocumentsPanel({ journey }) {
  const pending = journey.documents.items.filter((item) => item.mandatory)
  if (!pending.length) return null
  return (
    <Panel className="border-amber-200 bg-amber-50/60 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <FileWarning className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div>
            <p className="text-[12.5px] font-semibold text-amber-900">
              Pending document actions
            </p>
            <ul className="mt-1.5 space-y-1 text-[11.5px] leading-relaxed text-amber-800">
              {pending.map((item, index) => (
                <li key={`${item.name}-${index}`}>• {item.name}</li>
              ))}
            </ul>
          </div>
        </div>
        <Link to="/documents">
          <Button size="sm" variant="warning-soft">
            Resolve documents <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </Link>
      </div>
    </Panel>
  )
}

function JourneyBasis({ journey, workflow, workflowId, reconciliation, reevaluation }) {
  const workflowMeta = WORKFLOW_STATUS[workflow?.status] || {
    label: workflow?.status ? titleCase(workflow.status) : 'Not started',
    tone: 'neutral',
  }
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <Panel className="p-5">
        <div className="flex items-start gap-2.5">
          <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-ink-800">
              What this journey is based on
            </p>
            <p className="mt-1 max-w-2xl text-[11.5px] leading-relaxed text-ink-500">
              The route, statuses and detail panels are derived from the guidance returned by the
              backend, the recorded eligibility decision, the document validation results and the
              evidence workflow. The interface does not add, rewrite or simulate a step.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link to="/documents">
                <Button size="sm" variant="secondary">
                  <FileText className="h-3.5 w-3.5" /> Evidence review
                </Button>
              </Link>
              <Link to="/system-ui">
                <Button size="sm" variant="ghost">
                  Inspect technical trace <ExternalLink className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </Panel>

      <Panel className="p-5">
        <p className="eyebrow">Evidence basis</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Badge tone={workflowMeta.tone || 'neutral'} dot>
            {workflowMeta.label}
          </Badge>
          {workflowId && (
            <span className="max-w-full truncate font-mono text-[9.5px] text-ink-400">
              {workflowId}
            </span>
          )}
        </div>
        <dl className="mt-3 space-y-2 text-[11.5px]">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-ink-500">Extracted values</dt>
            <dd className="font-semibold tabular text-ink-800">{journey.workflow.evidenceCount}</dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-ink-500">Attributes compared</dt>
            <dd className="font-semibold tabular text-ink-800">{reconciliation.total || 0}</dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-ink-500">Conflicts</dt>
            <dd
              className={cx(
                'font-semibold tabular',
                reconciliation.conflicting ? 'text-rose-700' : 'text-ink-800',
              )}
            >
              {reconciliation.conflicting || 0}
            </dd>
          </div>
          {reevaluation && (
            <div className="flex items-center justify-between gap-2">
              <dt className="text-ink-500">Re-evaluated eligible</dt>
              <dd className="font-semibold tabular text-ink-800">
                {reevaluation.eligible_schemes?.length || 0}
              </dd>
            </div>
          )}
        </dl>
      </Panel>
    </div>
  )
}

export default function GuidanceCitizen() {
  const {
    userProfile,
    guidanceData,
    eligibleSchemes,
    selectedSchemes,
    eligibilityOutputs,
    workflow,
    workflowId,
  } = useApp()

  const [selectedSchemeId, setSelectedSchemeId] = useState(null)
  const [activeDestinationId, setActiveDestinationId] = useState(null)
  const [searchTerm, setSearchTerm] = useState('')
  const lastTriggerRef = useRef(null)

  const plans = useMemo(() => (guidanceData || []).map(normalizePlan), [guidanceData])
  const usablePlans = useMemo(
    () => plans.filter((item) => !item.error && planStepCount(item) > 0),
    [plans],
  )
  const failedPlans = useMemo(
    () => plans.filter((item) => item.error || planStepCount(item) === 0),
    [plans],
  )

  const schemeLookup = useMemo(() => {
    const lookup = new Map()
    ;[...(selectedSchemes || []), ...(eligibleSchemes || [])].forEach((scheme) => {
      const id = schemeId(scheme)
      if (id) lookup.set(id, scheme)
    })
    return lookup
  }, [selectedSchemes, eligibleSchemes])

  useEffect(() => {
    if (!plans.length) {
      setSelectedSchemeId(null)
      setActiveDestinationId(null)
      return
    }
    if (!plans.some((item) => item.scheme_id === selectedSchemeId)) {
      const firstUsable = usablePlans[0] || plans[0]
      setSelectedSchemeId(firstUsable?.scheme_id || null)
      setActiveDestinationId(null)
    }
  }, [plans, usablePlans, selectedSchemeId])

  const filteredPlans = useMemo(() => {
    const query = searchTerm.trim().toLowerCase()
    if (!query) return plans
    return plans.filter((item) =>
      [item.scheme_name, item.description, item.category, item.ministry, item.state]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(query),
    )
  }, [plans, searchTerm])

  const selectedPlan =
    plans.find((item) => item.scheme_id === selectedSchemeId) || plans[0] || null
  const selectedScheme = selectedPlan ? schemeLookup.get(selectedPlan.scheme_id) || null : null
  const selectedEligibility = selectedPlan
    ? eligibilityOutputs?.[selectedPlan.scheme_id] || null
    : null

  const journey = useMemo(() => {
    if (!selectedPlan || selectedPlan.error || planStepCount(selectedPlan) === 0) return null
    return buildJourney({
      plan: selectedPlan,
      scheme: selectedScheme,
      eligibility: selectedEligibility,
      workflow,
    })
  }, [selectedPlan, selectedScheme, selectedEligibility, workflow])

  const activeDestination = journey ? destinationById(journey, activeDestinationId) : null
  const currentDestination = journey
    ? journey.destinations.find((item) => item.isCurrent)
    : null
  const reconciliation = reconciliationSummary(workflow)
  const reevaluation = workflow?.reevaluation

  const openDestination = useCallback((destinationId) => {
    lastTriggerRef.current = document.activeElement
    setActiveDestinationId(destinationId)
  }, [])

  const closeDestination = useCallback(() => {
    setActiveDestinationId(null)
    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => {
        lastTriggerRef.current?.focus?.()
      })
    }
  }, [])

  const selectScheme = (schemeIdValue) => {
    setSelectedSchemeId(schemeIdValue)
    setActiveDestinationId(null)
  }

  if (!plans.length) {
    return (
      <div className="bg-surface pb-24">
        <div className="container-page pt-10">
          <EmptyState
            icon={Route}
            title="No application journey has been generated yet"
            description={
              eligibleSchemes?.length
                ? 'Generate the journey from the evidence step. Missing documents and open confirmations become actionable stops rather than blockers.'
                : 'Start by finding schemes and completing your eligibility check.'
            }
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Link to="/documents">
                  <Button size="sm">
                    Go to evidence review <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
                <Link to="/eligible-schemes">
                  <Button size="sm" variant="secondary">
                    Review eligibility
                  </Button>
                </Link>
              </div>
            }
          />
        </div>
      </div>
    )
  }

  return (
    <div className="bg-surface pb-24">
      <header className="border-b border-ink-100 bg-white">
        <div className="container-page py-9 lg:py-11">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="max-w-2xl">
              <p className="eyebrow">Step 5 · Application journey</p>
              <h1 className="mt-2 text-display-md text-ink-950">
                Your application journey, mapped.
              </h1>
              <p className="mt-3 text-[14px] leading-relaxed text-ink-500">
                Follow the route from the scheme you chose to the official submission channel. Every
                stop opens the full guidance the backend generated for{' '}
                {userProfile?.name ? userProfile.name.split(' ')[0] : 'your profile'}. The landscape
                is a way to navigate that guidance; it does not replace it.
              </p>
            </div>
            <div className="flex flex-col items-start gap-2 sm:items-end">
              <Badge tone="success" dot>
                Generated from the current workflow
              </Badge>
              {journey?.hasOfficialChannel && (
                <a
                  href={journey.officialUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-primary-900 px-3.5 py-2 text-[12px] font-semibold text-white shadow-[0_10px_24px_-14px_rgba(33,42,102,0.9)] transition hover:bg-primary-800"
                >
                  Official portal <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
              <Link
                to="/documents"
                className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-primary-700 hover:text-primary-800"
              >
                <RefreshCw className="h-3 w-3" /> Return to evidence review
              </Link>
            </div>
          </div>

          {journey && (
            <div className="mt-7 grid gap-3 sm:grid-cols-3">
              <SummaryCard
                icon={Compass}
                label="Next stop"
                value={currentDestination?.title || 'Journey ready'}
                hint={currentDestination?.reason}
                tone="primary"
              />
              <SummaryCard
                icon={FileWarning}
                label="Documents to resolve"
                value={journey.documents.missingCount}
                hint={
                  journey.documents.missingCount
                    ? 'The backend still marks these mandatory documents as unresolved.'
                    : 'No mandatory document remains unresolved.'
                }
                tone="warning"
              />
              <SummaryCard
                icon={BadgeCheck}
                label="Evidence status"
                value={
                  WORKFLOW_STATUS[workflow?.status]?.label ||
                  (workflow?.status ? titleCase(workflow.status) : 'Not started')
                }
                hint={`${reconciliation.total || 0} attribute(s) compared · ${
                  reconciliation.conflicting || 0
                } conflict(s)`}
              />
            </div>
          )}
        </div>
      </header>

      <div className="container-page pt-6">
        {failedPlans.length > 0 && (
          <div className="mb-5 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12.5px] text-amber-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            {failedPlans.length} journey{failedPlans.length === 1 ? '' : 's'} could not be generated
            completely. Review the evidence for{' '}
            {failedPlans.map((item) => item.scheme_name).join(', ')} and try again.
          </div>
        )}

        {plans.length > 1 && (
          <section aria-labelledby="scheme-switcher-title" className="mb-6">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="eyebrow" id="scheme-switcher-title">
                  Your schemes
                </p>
                <p className="mt-0.5 text-[11.5px] text-ink-500">
                  Each scheme has its own journey and its own document status.
                </p>
              </div>
              {plans.length > 4 && (
                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400" />
                  <input
                    value={searchTerm}
                    onChange={(event) => setSearchTerm(event.target.value)}
                    placeholder="Find a scheme…"
                    className="field mt-0 pl-9"
                    aria-label="Search schemes with a journey"
                  />
                </div>
              )}
            </div>
            <div className="scrollbar-thin mt-2 flex gap-2 overflow-x-auto pb-1">
              {filteredPlans.map((item) => {
                const isActive = selectedPlan?.scheme_id === item.scheme_id
                const missing = item.guidance.missing_documents.length
                const failed = item.error || planStepCount(item) === 0
                return (
                  <button
                    key={item.scheme_id || item.scheme_name}
                    type="button"
                    onClick={() => selectScheme(item.scheme_id)}
                    aria-pressed={isActive}
                    className={cx(
                      'min-w-[220px] max-w-[280px] shrink-0 rounded-xl border px-3.5 py-2.5 text-left transition duration-200',
                      isActive
                        ? 'border-primary-300 bg-primary-50/70 shadow-soft'
                        : 'border-ink-100 bg-white hover:border-primary-200 hover:bg-primary-50/30',
                    )}
                  >
                    <span className="flex items-start justify-between gap-2">
                      <span className="text-[12px] font-semibold leading-snug text-ink-900">
                        {item.scheme_name}
                      </span>
                      {missing > 0 && <Badge tone="warning">{missing}</Badge>}
                    </span>
                    <span className="mt-1 flex items-center gap-1.5 text-[10.5px] text-ink-400">
                      {failed
                        ? 'Guidance unavailable'
                        : `${planStepCount(item)} guidance item(s)`}
                    </span>
                  </button>
                )
              })}
              {filteredPlans.length === 0 && (
                <p className="px-1 py-3 text-[11.5px] text-ink-500">No matching scheme.</p>
              )}
            </div>
          </section>
        )}

        {journey ? (
          <div className="space-y-5">
            <JourneyLandscape journey={journey} onSelect={openDestination} />
            <SavedApplicationProgress schemeId={selectedPlan.scheme_id} progress={selectedPlan.application_progress} />
            <PendingDocumentsPanel journey={journey} />
            <JourneyBasis
              journey={journey}
              workflow={workflow}
              workflowId={workflowId}
              reconciliation={reconciliation}
              reevaluation={reevaluation}
            />
          </div>
        ) : selectedPlan ? (
          <FailedPlanPanel plan={selectedPlan} />
        ) : (
          <EmptyState
            icon={Search}
            title="No matching scheme"
            description="Adjust the search to find another journey."
          />
        )}
      </div>

      {activeDestination && journey && (
        <JourneyDetail
          journey={journey}
          destination={activeDestination}
          onClose={closeDestination}
        />
      )}
    </div>
  )
}
