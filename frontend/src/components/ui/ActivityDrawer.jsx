import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  ArrowUpRight,
  CircleDot,
  FileText,
  Route,
  Scale,
  Search,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { Badge } from './Badge'
import { cx } from '../../lib/cx'
import { relativeTime, titleCase } from '../../lib/format'
import { ACTION_LABELS, reconciliationSummary } from '../../lib/workflow'

const iconFor = (kind) => {
  switch (kind) {
    case 'profile':
      return UserRound
    case 'search':
      return Search
    case 'eligibility':
      return Scale
    case 'document':
      return FileText
    case 'guidance':
      return Route
    default:
      return Activity
  }
}

function EventRow({ event }) {
  const Icon = iconFor(event.kind)
  return (
    <li className="relative pl-8">
      <span className="absolute left-0 top-0.5 flex h-6 w-6 items-center justify-center rounded-lg border border-ink-100 bg-white text-primary-600">
        <Icon className="h-3 w-3" strokeWidth={2} />
      </span>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12.5px] font-semibold leading-snug text-ink-800">{event.title}</p>
          {event.detail && <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink-500">{event.detail}</p>}
        </div>
        <span className="shrink-0 text-[10px] text-ink-400">{relativeTime(event.timestamp)}</span>
      </div>
    </li>
  )
}

function TechnicalView() {
  const { systemSnapshot, workflow, workflowId, userProfile } = useApp()
  const summary = reconciliationSummary(workflow)
  const trace = systemSnapshot?.trace || []

  if (!systemSnapshot && !workflow) {
    return (
      <div className="rounded-xl border border-dashed border-ink-200 bg-surface-tint/60 p-5 text-[12.5px] leading-relaxed text-ink-500">
        Technical details appear after the backend returns a retrieval trace or evidence workflow. Nothing is
        simulated here.
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {userProfile && (
        <div className="rounded-xl border border-ink-100 bg-white p-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-400">Citizen record</p>
          <p className="mt-1 text-[12.5px] text-ink-700">
            User #{userProfile.user_id || '—'} · {userProfile.state || 'state not set'} ·{' '}
            {userProfile.occupation || 'occupation not set'}
          </p>
        </div>
      )}

      {systemSnapshot && (
        <div className="rounded-xl border border-ink-100 bg-white p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-400">
              Retrieval trace
            </p>
            <Badge tone="info">{systemSnapshot.active_phase || 'search'}</Badge>
          </div>
          <p className="mt-1.5 text-[11.5px] text-ink-500">
            {systemSnapshot.metrics?.schemes_found ?? 0} scheme(s) retrieved · interaction{' '}
            <span className="font-mono text-[10.5px]">{systemSnapshot.interaction_id?.slice(0, 8)}</span>
          </p>
          {trace.length > 0 ? (
            <ol className="mt-3 space-y-2">
              {trace.map((step, index) => (
                <li key={`${step.step}-${index}`} className="rounded-lg border border-ink-100 bg-surface-tint/60 p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-medium text-ink-700">{step.event}</span>
                    <span className="font-mono text-[9.5px] text-ink-400">{step.node}</span>
                  </div>
                  {step.details && (
                    <p className="mt-1 break-words font-mono text-[9.5px] leading-relaxed text-ink-400">
                      {Object.entries(step.details)
                        .map(([key, value]) => `${key}=${typeof value === 'object' ? JSON.stringify(value) : value}`)
                        .join(' · ')}
                    </p>
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-2 text-[11px] text-ink-400">The backend returned no trace steps.</p>
          )}
        </div>
      )}

      {workflow && (
        <div className="rounded-xl border border-ink-100 bg-white p-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-400">Evidence workflow</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <Badge tone={workflow.status === 'complete' ? 'success' : 'warning'}>
              {titleCase(workflow.status)}
            </Badge>
            <Badge tone="neutral">{ACTION_LABELS[workflow.action?.action] || 'No action'}</Badge>
          </div>
          <p className="mt-2 break-all font-mono text-[9.5px] text-ink-400">{workflowId}</p>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
            <div className="rounded-lg bg-surface-tint p-2">
              <dt className="text-ink-400">Extracted values</dt>
              <dd className="font-semibold text-ink-800">{workflow.extracted_evidence?.length || 0}</dd>
            </div>
            <div className="rounded-lg bg-surface-tint p-2">
              <dt className="text-ink-400">Compared attributes</dt>
              <dd className="font-semibold text-ink-800">{summary.total}</dd>
            </div>
            <div className="rounded-lg bg-surface-tint p-2">
              <dt className="text-ink-400">Conflicts</dt>
              <dd className="font-semibold text-ink-800">{summary.conflicting || 0}</dd>
            </div>
            <div className="rounded-lg bg-surface-tint p-2">
              <dt className="text-ink-400">Evidence events</dt>
              <dd className="font-semibold text-ink-800">{workflow.evidence_history?.length || 0}</dd>
            </div>
          </dl>
          {workflow.action?.reason && (
            <p className="mt-2 rounded-lg bg-amber-50 p-2 text-[11px] leading-relaxed text-amber-800">
              {workflow.action.reason}
            </p>
          )}
        </div>
      )}

      <Link
        to="/system-ui"
        className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-primary-700 hover:text-primary-800"
      >
        Open full technical trace <ArrowUpRight className="h-3.5 w-3.5" />
      </Link>
    </div>
  )
}

export default function ActivityDrawer() {
  const { activity, activityOpen, setActivityOpen, clearActivity } = useApp()
  const [tab, setTab] = useState('activity')

  useEffect(() => {
    if (!activityOpen) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') setActivityOpen(false)
    }
    document.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
    }
  }, [activityOpen, setActivityOpen])

  if (!activityOpen) return null

  return (
    <div className="fixed inset-0 z-[90]" role="dialog" aria-modal="true" aria-label="System activity">
      <button
        type="button"
        aria-label="Close activity panel"
        onClick={() => setActivityOpen(false)}
        className="absolute inset-0 bg-ink-950/25 backdrop-blur-[2px]"
      />
      <aside className="absolute inset-y-0 right-0 flex w-full max-w-md animate-slide-in-right flex-col border-l border-ink-100 bg-white shadow-drawer">
        <div className="border-b border-ink-100 px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-teal-600" />
                <h2 className="text-[15px] font-semibold text-ink-900">System activity</h2>
              </div>
              <p className="mt-1 text-[11.5px] text-ink-500">
                Verified backend events from your current journey.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActivityOpen(false)}
              className="rounded-lg p-1.5 text-ink-400 transition hover:bg-ink-50 hover:text-ink-700"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>

          <div className="mt-4 flex gap-1 rounded-xl bg-surface-tint p-1">
            {[
              { key: 'activity', label: 'Activity' },
              { key: 'technical', label: 'Technical' },
            ].map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={cx(
                  'flex-1 rounded-lg px-3 py-1.5 text-[12px] font-semibold transition',
                  tab === item.key ? 'bg-white text-ink-900 shadow-soft' : 'text-ink-500 hover:text-ink-700',
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="scrollbar-thin flex-1 overflow-y-auto px-5 py-5">
          {tab === 'activity' ? (
            activity.length ? (
              <>
                <ol className="space-y-4">
                  {activity.map((event) => (
                    <EventRow key={event.id} event={event} />
                  ))}
                </ol>
                <button
                  type="button"
                  onClick={clearActivity}
                  className="mt-6 text-[11px] font-medium text-ink-400 transition hover:text-ink-700"
                >
                  Clear this session’s activity
                </button>
              </>
            ) : (
              <div className="rounded-xl border border-dashed border-ink-200 bg-surface-tint/60 p-5">
                <div className="flex items-center gap-2 text-ink-600">
                  <CircleDot className="h-4 w-4 text-teal-600" />
                  <p className="text-[12.5px] font-semibold">Nothing to report yet</p>
                </div>
                <p className="mt-1.5 text-[12px] leading-relaxed text-ink-500">
                  As you build a profile, search for schemes, and submit documents, confirmed system events will be
                  listed here. Progress is never simulated.
                </p>
              </div>
            )
          ) : (
            <TechnicalView />
          )}
        </div>

        <div className="border-t border-ink-100 bg-surface-tint/60 px-5 py-3">
          <p className="text-[10.5px] leading-relaxed text-ink-400">
            The backend remains the authority for workflow state, eligibility, and evidence reconciliation.
          </p>
        </div>
      </aside>
    </div>
  )
}
