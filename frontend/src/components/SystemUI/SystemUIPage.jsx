import { Link } from 'react-router-dom'
import {
  Activity,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Database,
  FileText,
  GitBranch,
  Info,
  RefreshCw,
  Route,
  Scale,
  Search,
  ShieldCheck,
  UserRound,
} from 'lucide-react'
import { useApp } from '../../context/AppContext'
import Button from '../ui/Button'
import { Badge } from '../ui/Badge'
import { Panel } from '../ui/Panel'
import { EmptyState } from '../ui/EmptyState'
import {
  ComparisonList,
  DecisionRelevanceRow,
  EvidenceTimeline,
} from '../ui/Evidence'
import { cx } from '../../lib/cx'
import { formatDate, relativeTime, titleCase } from '../../lib/format'
import {
  ACTION_LABELS,
  WORKFLOW_STATUS,
  reconciliationSummary,
} from '../../lib/workflow'

export default function SystemUIPage() {
  const {
    userProfile,
    workflow,
    workflowId,
    systemSnapshot,
    activity,
  } = useApp()

  const hasAnything = Boolean(workflow || systemSnapshot || activity.length)
  const summary = reconciliationSummary(workflow)
  const workflowMeta = WORKFLOW_STATUS[workflow?.status] || {
    label: workflow?.status ? titleCase(workflow.status) : 'No workflow',
    tone: 'neutral',
  }
  const trace = systemSnapshot?.trace || []
  const comparisons = workflow?.reconciliation?.attributes || []
  const relevance = workflow?.decision_relevance?.schemes || []
  const reevaluation = workflow?.reevaluation

  return (
    <div className="bg-surface pb-24">
      <header className="border-b border-ink-100 bg-white">
        <div className="container-page py-9 lg:py-11">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="max-w-2xl">
              <p className="eyebrow">System view</p>
              <h1 className="mt-2 text-display-md text-ink-950">How this decision was made.</h1>
              <p className="mt-3 text-[14px] leading-relaxed text-ink-500">
                Every value below comes from the backend’s retrieval trace or evidence workflow.
                Nothing on this page is simulated, sampled or inferred by the interface.
              </p>
            </div>
            <div className="flex flex-col items-start gap-2 sm:items-end">
              <Badge tone="ink" dot>
                Backend authority
              </Badge>
              <Link to="/documents">
                <Button size="sm" variant="secondary">
                  <ArrowLeft className="h-3.5 w-3.5" /> Back to evidence
                </Button>
              </Link>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-2">
            {workflowId && (
              <span className="rounded-md border border-ink-100 bg-surface-tint px-2 py-1 font-mono text-[10.5px] text-ink-500">
                workflow {workflowId}
              </span>
            )}
            {systemSnapshot?.interaction_id && (
              <span className="rounded-md border border-ink-100 bg-surface-tint px-2 py-1 font-mono text-[10.5px] text-ink-500">
                interaction {systemSnapshot.interaction_id.slice(0, 8)}
              </span>
            )}
            <Badge tone={workflowMeta.tone}>{workflowMeta.label}</Badge>
            {workflow?.action?.action && (
              <Badge tone="neutral">{ACTION_LABELS[workflow.action.action] || workflow.action.action}</Badge>
            )}
          </div>
        </div>
      </header>

      <div className="container-page pt-6">
        {!hasAnything ? (
          <EmptyState
            icon={Database}
            title="No backend activity to inspect yet"
            description="Run a scheme search or start an evidence workflow. Its real trace will appear here — no placeholder telemetry is shown."
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Link to="/relevant-schemes">
                  <Button size="sm">
                    <Search className="h-3.5 w-3.5" /> Search schemes
                  </Button>
                </Link>
                <Link to="/documents">
                  <Button size="sm" variant="secondary">
                    Open evidence review
                  </Button>
                </Link>
              </div>
            }
          />
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="min-w-0 space-y-4">
              {workflow && (
                <Panel className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-xl border border-ink-100 bg-surface-tint text-primary-700">
                        <GitBranch className="h-[18px] w-[18px]" strokeWidth={1.8} />
                      </span>
                      <div>
                        <p className="eyebrow">Evidence workflow</p>
                        <h2 className="mt-1 text-[17px] font-semibold text-ink-900">
                          Snapshot and current state
                        </h2>
                        <p className="mt-1 text-[12.5px] text-ink-500">
                          {workflow.scheme_ids?.length || 0} scheme(s) ·{' '}
                          {workflow.evidence_history?.length || 0} evidence event(s)
                        </p>
                      </div>
                    </div>
                    <Badge tone={workflowMeta.tone} dot>
                      {workflowMeta.label}
                    </Badge>
                  </div>

                  <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    <Stat label="Extracted values" value={(workflow.extracted_evidence || []).length} />
                    <Stat label="Compared" value={summary.total || 0} />
                    <Stat
                      label="Conflicts"
                      value={summary.conflicting || 0}
                      tone={summary.conflicting ? 'danger' : 'default'}
                    />
                    <Stat label="Unresolved schemes" value={(reevaluation?.unresolved_schemes || []).length} />
                  </div>

                  {workflow.action?.reason && (
                    <div
                      className={cx(
                        'mt-3 flex items-start gap-2 rounded-xl border px-3.5 py-3 text-[12px] leading-relaxed',
                        'border-amber-200 bg-amber-50 text-amber-800',
                      )}
                    >
                      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>
                        <span className="font-semibold">
                          {ACTION_LABELS[workflow.action.action] || 'Workflow action'}:{' '}
                        </span>
                        {workflow.action.reason}
                      </span>
                    </div>
                  )}

                  <div className="mt-4">
                    <p className="eyebrow">Evidence events</p>
                    <div className="mt-2">
                      <EvidenceTimeline events={workflow.evidence_history || []} limit={8} />
                    </div>
                  </div>

                  <details className="group mt-4 rounded-xl border border-ink-100 bg-surface-tint/50">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 text-[11.5px] font-semibold text-ink-600">
                      <span className="flex items-center gap-1.5">
                        <FileText className="h-3.5 w-3.5" /> Raw workflow payload
                      </span>
                      <ChevronDown className="h-3.5 w-3.5 transition group-open:rotate-180" />
                    </summary>
                    <pre className="scrollbar-thin max-h-80 overflow-auto border-t border-ink-100 bg-white px-3.5 py-3 font-mono text-[10px] leading-relaxed text-ink-600">
                      {JSON.stringify(workflow, null, 2)}
                    </pre>
                  </details>
                </Panel>
              )}

              {comparisons.length > 0 && (
                <Panel className="p-5">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-xl border border-ink-100 bg-surface-tint text-primary-700">
                      <Scale className="h-[18px] w-[18px]" strokeWidth={1.8} />
                    </span>
                    <div>
                      <p className="eyebrow">Evidence reconciliation</p>
                      <h2 className="mt-1 text-[17px] font-semibold text-ink-900">
                        Profile values against document evidence
                      </h2>
                      <p className="mt-1 text-[12.5px] text-ink-500">
                        Each comparison is produced by the deterministic reconciliation step.
                      </p>
                    </div>
                  </div>
                  <div className="mt-4">
                    <ComparisonList attributes={comparisons} />
                  </div>
                </Panel>
              )}

              {relevance.length > 0 && (
                <Panel className="p-5">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-xl border border-ink-100 bg-surface-tint text-primary-700">
                      <ShieldCheck className="h-[18px] w-[18px]" strokeWidth={1.8} />
                    </span>
                    <div>
                      <p className="eyebrow">Decision relevance</p>
                      <h2 className="mt-1 text-[17px] font-semibold text-ink-900">
                        Whether the evidence changes eligibility
                      </h2>
                    </div>
                  </div>
                  <div className="mt-4 grid gap-2 sm:grid-cols-2">
                    {relevance.map((item) => (
                      <DecisionRelevanceRow key={item.scheme_id} item={item} />
                    ))}
                  </div>
                </Panel>
              )}

              {reevaluation && (
                <Panel className="p-5">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-xl border border-ink-100 bg-surface-tint text-primary-700">
                      <RefreshCw className="h-[18px] w-[18px]" strokeWidth={1.8} />
                    </span>
                    <div>
                      <p className="eyebrow">Selective re-evaluation</p>
                      <h2 className="mt-1 text-[17px] font-semibold text-ink-900">
                        Only the affected schemes were rechecked
                      </h2>
                      <p className="mt-1 text-[12.5px] text-ink-500">
                        Re-evaluated: {(workflow.reevaluated_scheme_ids || []).join(', ') || 'none reported'}
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 grid gap-2 sm:grid-cols-3">
                    <Stat
                      label="Eligible"
                      value={reevaluation.eligible_schemes?.length || 0}
                      tone="success"
                    />
                    <Stat
                      label="Not eligible"
                      value={reevaluation.rejected_schemes?.length || 0}
                      tone="danger"
                    />
                    <Stat
                      label="Unresolved"
                      value={reevaluation.unresolved_schemes?.length || 0}
                      tone="warning"
                    />
                  </div>
                  {(reevaluation.eligible_schemes || []).length > 0 && (
                    <p className="mt-3 text-[11.5px] text-ink-500">
                      Eligible: {reevaluation.eligible_schemes.map((item) => item.scheme_name || item.scheme_id).join(', ')}
                    </p>
                  )}
                  {(reevaluation.rejected_schemes || []).length > 0 && (
                    <p className="mt-1 text-[11.5px] text-ink-500">
                      Not eligible: {reevaluation.rejected_schemes.map((item) => item.scheme_name || item.scheme_id).join(', ')}
                    </p>
                  )}
                </Panel>
              )}

              {systemSnapshot && (
                <Panel className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-xl border border-ink-100 bg-surface-tint text-primary-700">
                        <Search className="h-[18px] w-[18px]" strokeWidth={1.8} />
                      </span>
                      <div>
                        <p className="eyebrow">Retrieval trace</p>
                        <h2 className="mt-1 text-[17px] font-semibold text-ink-900">
                          Scheme discovery pipeline
                        </h2>
                        <p className="mt-1 text-[12.5px] text-ink-500">
                          {systemSnapshot.metrics?.schemes_found ?? 0} scheme(s) retrieved
                        </p>
                      </div>
                    </div>
                    <Badge tone="info">{systemSnapshot.active_phase || 'search'}</Badge>
                  </div>

                  {trace.length > 0 ? (
                    <ol className="mt-4 space-y-2">
                      {trace.map((step, index) => (
                        <li
                          key={`${step.step}-${index}`}
                          className="rounded-xl border border-ink-100 bg-surface-tint/50 p-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-[10.5px] font-semibold text-ink-700">
                              {step.event}
                            </span>
                            <span className="font-mono text-[9.5px] text-ink-400">{step.node}</span>
                          </div>
                          {step.details && (
                            <p className="mt-1 break-words font-mono text-[9.5px] leading-relaxed text-ink-400">
                              {Object.entries(step.details)
                                .map(
                                  ([key, value]) =>
                                    `${key}=${typeof value === 'object' ? JSON.stringify(value) : value}`,
                                )
                                .join(' · ')}
                            </p>
                          )}
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="mt-3 text-[11.5px] text-ink-400">
                      The backend returned no trace steps for this interaction.
                    </p>
                  )}
                </Panel>
              )}

              {activity.length > 0 && (
                <Panel className="p-5">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-xl border border-ink-100 bg-surface-tint text-primary-700">
                      <Activity className="h-[18px] w-[18px]" strokeWidth={1.8} />
                    </span>
                    <div>
                      <p className="eyebrow">Session activity</p>
                      <h2 className="mt-1 text-[17px] font-semibold text-ink-900">
                        Confirmed events in this session
                      </h2>
                    </div>
                  </div>
                  <ol className="mt-4 space-y-2.5">
                    {activity.map((event) => (
                      <li key={event.id} className="flex items-start gap-2.5">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary-400" />
                        <div className="min-w-0">
                          <p className="text-[12px] font-semibold text-ink-800">{event.title}</p>
                          {event.detail && (
                            <p className="text-[11px] leading-relaxed text-ink-500">{event.detail}</p>
                          )}
                          <p className="text-[10px] text-ink-400">
                            {formatDate(event.timestamp, { withTime: true })}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </Panel>
              )}
            </div>

            <aside className="min-w-0 space-y-4 lg:sticky lg:top-32 lg:self-start">
              <Panel className="p-4">
                <p className="eyebrow">Authority</p>
                <p className="mt-2 text-[12px] leading-relaxed text-ink-600">
                  Workflow status, allowed actions, reconciliation outcomes and eligibility are
                  decided by the backend. This page only reads those values.
                </p>
                <div className="mt-3 flex items-center gap-1.5 text-[10.5px] text-ink-400">
                  <ShieldCheck className="h-3 w-3" /> No client-side overrides
                </div>
              </Panel>

              {userProfile && (
                <Panel className="p-4">
                  <p className="eyebrow">Citizen record</p>
                  <div className="mt-2 flex items-start gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-ink-100 bg-surface-tint text-ink-500">
                      <UserRound className="h-4 w-4" strokeWidth={1.8} />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[12px] font-semibold text-ink-800">
                        {userProfile.name || 'Unnamed profile'}
                      </p>
                      <p className="text-[10.5px] text-ink-400">
                        User #{userProfile.user_id || '—'} · {userProfile.state || 'state not set'}
                      </p>
                      <p className="text-[10.5px] text-ink-400">
                        {userProfile.occupation || 'occupation not set'}
                      </p>
                    </div>
                  </div>
                  <Link
                    to="/profile"
                    className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-primary-700 hover:text-primary-800"
                  >
                    Edit profile <Route className="h-3 w-3" />
                  </Link>
                </Panel>
              )}

              <Panel className="p-4">
                <p className="eyebrow">Jump to</p>
                <div className="mt-2 space-y-1.5">
                  {[
                    { to: '/documents', label: 'Evidence review', icon: FileText },
                    { to: '/guidance', label: 'Application guidance', icon: Route },
                    { to: '/eligible-schemes', label: 'Eligibility results', icon: Scale },
                    { to: '/dashboard', label: 'My journey', icon: CheckCircle2 },
                  ].map((item) => {
                    const Icon = item.icon
                    return (
                      <Link
                        key={item.to}
                        to={item.to}
                        className="flex items-center justify-between gap-2 rounded-lg border border-ink-100 bg-white px-2.5 py-2 text-[11.5px] font-semibold text-ink-600 transition hover:border-primary-200 hover:bg-primary-50/40 hover:text-primary-800"
                      >
                        <span className="flex items-center gap-1.5">
                          <Icon className="h-3.5 w-3.5" /> {item.label}
                        </span>
                        <ChevronDown className="h-3 w-3 -rotate-90" />
                      </Link>
                    )
                  })}
                </div>
              </Panel>

              {activity[0]?.timestamp && (
                <p className="px-1 text-[10px] text-ink-400">
                  Last confirmed event {relativeTime(activity[0].timestamp)}
                </p>
              )}
            </aside>
          </div>
        )}
      </div>
    </div>
  )
}

function Stat({ label, value, tone = 'default' }) {
  return (
    <div
      className={cx(
        'rounded-xl border px-3 py-2.5',
        tone === 'danger'
          ? 'border-rose-100 bg-rose-50/60'
          : tone === 'success'
            ? 'border-emerald-100 bg-emerald-50/60'
            : tone === 'warning'
              ? 'border-amber-100 bg-amber-50/60'
              : 'border-ink-100 bg-surface-tint/60',
      )}
    >
      <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-400">{label}</p>
      <p
        className={cx(
          'mt-0.5 text-lg font-semibold tabular',
          tone === 'danger'
            ? 'text-rose-700'
            : tone === 'success'
              ? 'text-emerald-700'
              : tone === 'warning'
                ? 'text-amber-700'
                : 'text-ink-900',
        )}
      >
        {value}
      </p>
    </div>
  )
}
