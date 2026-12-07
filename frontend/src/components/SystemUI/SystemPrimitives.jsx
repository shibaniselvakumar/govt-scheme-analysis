import { ChevronDown, UserRound } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import Button from '../ui/Button'
import { Panel, PanelHeader } from '../ui/Panel'
import { cx } from '../../lib/cx'
import { formatDate, titleCase } from '../../lib/format'

/**
 * Shared shell for every page-level system view. It mirrors the citizen page
 * header so switching modes does not feel like leaving the product.
 */
export function SystemShell({ eyebrow = 'System view', title, description, badges, actions, children, aside }) {
  const { setViewMode } = useApp()

  return (
    <div className="bg-surface pb-24">
      <header className="border-b border-ink-100 bg-white">
        <div className="container-page py-9 lg:py-11">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="max-w-2xl">
              <p className="eyebrow">{eyebrow}</p>
              <h1 className="mt-2 text-display-md text-ink-950">{title}</h1>
              <p className="mt-3 text-[14px] leading-relaxed text-ink-500">{description}</p>
            </div>
            <div className="flex flex-col items-start gap-2 sm:items-end">
              {badges}
              <div className="flex flex-wrap gap-2">
                {actions}
                <Button size="sm" variant="secondary" onClick={() => setViewMode('citizen')}>
                  <UserRound className="h-3.5 w-3.5" /> Citizen view
                </Button>
              </div>
            </div>
          </div>
        </div>
      </header>

      <div className="container-page pt-6">
        {aside ? (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="min-w-0 space-y-4">{children}</div>
            <aside className="min-w-0 space-y-4 lg:sticky lg:top-32 lg:self-start">{aside}</aside>
          </div>
        ) : (
          <div className="space-y-4">{children}</div>
        )}
      </div>
    </div>
  )
}

export function SystemPanel({ icon, eyebrow, title, description, action, children, className }) {
  return (
    <Panel className={cx('p-5', className)}>
      <PanelHeader
        icon={icon}
        eyebrow={eyebrow}
        title={title}
        description={description}
        action={action}
      />
      <div className="mt-4">{children}</div>
    </Panel>
  )
}

export function Stat({ label, value, hint, tone = 'default' }) {
  const toneClasses = {
    danger: 'border-rose-100 bg-rose-50/60',
    success: 'border-emerald-100 bg-emerald-50/60',
    warning: 'border-amber-100 bg-amber-50/60',
    info: 'border-sky-100 bg-sky-50/60',
    default: 'border-ink-100 bg-surface-tint/60',
  }
  const valueClasses = {
    danger: 'text-rose-700',
    success: 'text-emerald-700',
    warning: 'text-amber-700',
    info: 'text-sky-700',
    default: 'text-ink-900',
  }

  return (
    <div className={cx('rounded-xl border px-3.5 py-3', toneClasses[tone] || toneClasses.default)}>
      <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-400">{label}</p>
      <p className={cx('mt-1 text-xl font-semibold tabular', valueClasses[tone] || valueClasses.default)}>
        {value}
      </p>
      {hint && <p className="mt-0.5 text-[10.5px] leading-relaxed text-ink-500">{hint}</p>}
    </div>
  )
}

export function KeyValueList({ items = [], className }) {
  return (
    <dl className={cx('grid gap-2 sm:grid-cols-2', className)}>
      {items.map((item) => (
        <div key={item.label} className="rounded-xl border border-ink-100 bg-white px-3 py-2.5">
          <dt className="text-[10px] font-semibold uppercase tracking-wide text-ink-400">{item.label}</dt>
          <dd
            className={cx(
              'mt-0.5 break-words text-[12.5px] font-medium text-ink-800',
              item.mono && 'font-mono text-[11.5px]',
            )}
          >
            {item.value === null || item.value === undefined || item.value === '' ? '—' : item.value}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export function TraceList({ trace = [], limit, emptyLabel = 'The backend returned no trace steps.' }) {
  const steps = limit ? trace.slice(0, limit) : trace

  if (!steps.length) {
    return <p className="text-[12px] text-ink-400">{emptyLabel}</p>
  }

  return (
    <ol className="space-y-2">
      {steps.map((step, index) => {
        const details = step.details && typeof step.details === 'object' ? Object.entries(step.details) : []
        return (
          <li key={`${step.step || index}-${step.event || index}`} className="rounded-xl border border-ink-100 bg-surface-tint/50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-md border border-ink-200 bg-white font-mono text-[9.5px] text-ink-500">
                  {step.step ?? index + 1}
                </span>
                <span className="font-mono text-[10.5px] font-semibold text-ink-700">
                  {step.event || 'UNKNOWN_EVENT'}
                </span>
              </span>
              <span className="flex items-center gap-2 font-mono text-[9.5px] text-ink-400">
                {step.node && <span>{step.node}</span>}
                {Number.isFinite(Number(step.latency_ms)) && Number(step.latency_ms) > 0 && (
                  <span className="rounded bg-white px-1.5 py-0.5 tabular text-ink-500">
                    {Number(step.latency_ms).toFixed(1)} ms
                  </span>
                )}
              </span>
            </div>
            {step.timestamp && (
              <p className="mt-1 text-[10px] text-ink-400">{formatDate(step.timestamp, { withTime: true })}</p>
            )}
            {details.length > 0 && (
              <p className="mt-1.5 break-words font-mono text-[9.5px] leading-relaxed text-ink-400">
                {details
                  .slice(0, 6)
                  .map(([key, value]) => `${key}=${typeof value === 'object' ? JSON.stringify(value) : value}`)
                  .join(' · ')}
                {details.length > 6 ? ` · +${details.length - 6} more` : ''}
              </p>
            )}
          </li>
        )
      })}
    </ol>
  )
}

export function AgentRail({ trace = [], activeAgent, emptyLabel = 'No agent has reported activity yet.' }) {
  const nodes = []
  trace.forEach((step) => {
    const node = step.node || step.agent
    if (node && !nodes.includes(node)) nodes.push(node)
  })
  if (activeAgent && !nodes.includes(activeAgent)) nodes.push(activeAgent)

  if (!nodes.length) {
    return <p className="text-[12px] text-ink-400">{emptyLabel}</p>
  }

  return (
    <div className="scrollbar-thin flex flex-wrap items-center gap-1.5">
      {nodes.map((node, index) => {
        const isActive = node === activeAgent
        return (
          <span key={node} className="flex items-center gap-1.5">
            {index > 0 && <span aria-hidden="true" className="h-px w-3 bg-ink-200" />}
            <span
              className={cx(
                'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[10px] font-semibold',
                isActive
                  ? 'border-primary-200 bg-primary-50 text-primary-800'
                  : 'border-ink-100 bg-white text-ink-500',
              )}
              title={node}
            >
              <span
                className={cx(
                  'h-1.5 w-1.5 rounded-full',
                  isActive ? 'bg-primary-500' : 'bg-ink-300',
                )}
              />
              {titleCase(node)}
            </span>
          </span>
        )
      })}
    </div>
  )
}

export function RawPayload({ label = 'Raw payload', value }) {
  return (
    <details className="group rounded-xl border border-ink-100 bg-surface-tint/50">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 text-[11.5px] font-semibold text-ink-600">
        <span>{label}</span>
        <ChevronDown className="h-3.5 w-3.5 transition group-open:rotate-180" />
      </summary>
      <pre className="scrollbar-thin max-h-80 overflow-auto border-t border-ink-100 bg-white px-3.5 py-3 font-mono text-[10px] leading-relaxed text-ink-600">
        {JSON.stringify(value, null, 2)}
      </pre>
    </details>
  )
}

export function ActivityList({ events = [], limit = 8, emptyLabel = 'No confirmed events in this session yet.' }) {
  const items = events.slice(0, limit)

  if (!items.length) {
    return <p className="text-[12px] text-ink-400">{emptyLabel}</p>
  }

  return (
    <ol className="space-y-2.5">
      {items.map((event) => (
        <li key={event.id} className="flex items-start gap-2.5">
          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary-400" />
          <div className="min-w-0">
            <p className="text-[12px] font-semibold text-ink-800">{event.title}</p>
            {event.detail && <p className="text-[11px] leading-relaxed text-ink-500">{event.detail}</p>}
            <p className="text-[10px] text-ink-400">
              {formatDate(event.timestamp, { withTime: true })}
            </p>
          </div>
        </li>
      ))}
    </ol>
  )
}

export function AuthorityNote({ children }) {
  return (
    <p className="text-[12px] leading-relaxed text-ink-600">
      {children || 'Every value on this view is read from the backend. The interface does not calculate eligibility, infer missing values, or override workflow state.'}
    </p>
  )
}
