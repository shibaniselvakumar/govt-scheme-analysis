import { Link } from 'react-router-dom'
import {
  ArrowRight,
  BadgeCheck,
  Cpu,
  FileText,
  Route,
  Scale,
  Search,
  UserRound,
} from 'lucide-react'
import { useApp } from '../../context/AppContext'
import Button from '../ui/Button'
import { Badge } from '../ui/Badge'
import { EmptyState } from '../ui/EmptyState'
import { cx } from '../../lib/cx'
import { relativeTime } from '../../lib/format'
import { ACTION_LABELS, WORKFLOW_STATUS } from '../../lib/workflow'
import {
  ActivityList,
  AgentRail,
  AuthorityNote,
  Stat,
  SystemPanel,
  SystemShell,
} from './SystemPrimitives'

const CONTEXT_LINKS = [
  { to: '/profile', label: 'Profile intake', icon: UserRound },
  { to: '/relevant-schemes', label: 'Scheme discovery', icon: Search },
  { to: '/eligible-schemes', label: 'Eligibility rules', icon: Scale },
  { to: '/documents', label: 'Evidence workflow', icon: FileText },
  { to: '/guidance', label: 'Application guidance', icon: Route },
]

export default function HomeSystemView() {
  const {
    userProfile,
    discovery,
    eligibilityRun,
    systemSnapshot,
    workflow,
    guidanceData,
    activity,
  } = useApp()

  const workflowMeta = WORKFLOW_STATUS[workflow?.status] || {
    label: workflow?.status ? workflow.status : 'Not started',
    tone: 'neutral',
  }
  const retrieved = discovery?.topSchemes?.length ?? systemSnapshot?.metrics?.schemes_found
  const evidenceEvents = workflow?.evidence_history?.length || 0
  // Discovery already returns eligibility outcomes. Prefer the dedicated
  // eligibility run when it exists, otherwise show the discovery values.
  const eligibility = eligibilityRun || (discovery
    ? {
        eligibleSchemes: discovery.eligibleSchemes || [],
        rejectedSchemes: discovery.rejectedSchemes || [],
      }
    : null)
  const filledFields = userProfile
    ? ['name', 'age', 'gender', 'state', 'occupation', 'monthly_income'].filter(
        (key) => String(userProfile[key] ?? '').trim() !== '',
      ).length
    : 0
  const hasAnything = Boolean(
    userProfile || discovery || eligibilityRun || systemSnapshot || workflow || activity.length,
  )

  const stages = [
    {
      key: 'profile',
      label: 'Profile',
      icon: UserRound,
      to: '/profile',
      recorded: Boolean(userProfile),
      detail: userProfile
        ? `${userProfile.name} · ${userProfile.state || 'state not set'} · ${filledFields}/6 fields`
        : 'No profile has been saved in this session.',
    },
    {
      key: 'discovery',
      label: 'Discovery',
      icon: Search,
      to: '/relevant-schemes',
      recorded: Boolean(discovery || systemSnapshot),
      detail: retrieved !== undefined ? `${retrieved} scheme(s) retrieved` : 'No retrieval response yet.',
    },
    {
      key: 'eligibility',
      label: 'Eligibility',
      icon: Scale,
      to: '/eligible-schemes',
      recorded: Boolean(eligibility),
      detail: eligibility
        ? `${eligibility.eligibleSchemes?.length || 0} eligible · ${
            eligibility.rejectedSchemes?.length || 0
          } not eligible`
        : 'Rules have not been evaluated in this session.',
    },
    {
      key: 'evidence',
      label: 'Evidence',
      icon: FileText,
      to: '/documents',
      recorded: Boolean(workflow),
      detail: workflow
        ? `${workflowMeta.label} · ${evidenceEvents} event(s)`
        : 'No evidence workflow has started.',
    },
    {
      key: 'guidance',
      label: 'Guidance',
      icon: Route,
      to: '/guidance',
      recorded: guidanceData.length > 0,
      detail: guidanceData.length
        ? `${guidanceData.length} plan(s) generated`
        : 'No application plan has been generated.',
    },
  ]

  return (
    <SystemShell
      eyebrow="System view · Session"
      title="What the system currently holds."
      description="A live inventory of the backend data recorded for this citizen session. It shows only responses that were actually returned — no simulated heartbeats, queues, or agent activity."
      badges={
        <Badge tone="ink" dot>
          Backend authority
        </Badge>
      }
      aside={
        <>
          <SystemPanel icon={BadgeCheck} eyebrow="Current workflow" title={workflowMeta.label}>
            <p className="text-[12px] leading-relaxed text-ink-600">
              {workflow?.action?.action
                ? `${ACTION_LABELS[workflow.action.action] || workflow.action.action}${
                    workflow.action.reason ? ` — ${workflow.action.reason}` : ''
                  }`
                : 'No evidence action is pending.'}
            </p>
            {workflow?.updated_at && (
              <p className="mt-2 text-[10.5px] text-ink-400">
                Updated {relativeTime(workflow.updated_at)}
              </p>
            )}
          </SystemPanel>

          <SystemPanel icon={Cpu} eyebrow="Inspect" title="Page-level system views">
            <div className="space-y-1.5">
              {CONTEXT_LINKS.slice(1).map((item) => {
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
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                )
              })}
            </div>
          </SystemPanel>

          <SystemPanel eyebrow="Authority" title="Read-only surface">
            <AuthorityNote />
          </SystemPanel>
        </>
      }
    >
      {!hasAnything ? (
        <EmptyState
          icon={Cpu}
          title="No backend data recorded yet"
          description="Build a profile or run a scheme search. The session inventory will populate from real backend responses as you go."
          action={
            <Link to="/profile">
              <Button size="sm">
                Build a profile <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          }
        />
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Profile fields" value={userProfile ? `${filledFields}/6` : '—'} hint="Citizen-entered values" />
            <Stat label="Retrieved" value={retrieved ?? '—'} hint="From the discovery response" />
            <Stat
              label="Eligible"
              value={eligibility?.eligibleSchemes?.length ?? '—'}
              hint="Rule evaluation result"
              tone={eligibility?.eligibleSchemes?.length ? 'success' : 'default'}
            />
            <Stat label="Evidence events" value={evidenceEvents} hint="Recorded by the workflow" />
          </div>

          <SystemPanel
            icon={Cpu}
            eyebrow="Session state"
            title="Recorded stages"
            description="Each stage appears only after its backend response has been received."
          >
            <ol className="space-y-2">
              {stages.map((stage) => {
                const Icon = stage.icon
                return (
                  <li key={stage.key}>
                    <Link
                      to={stage.to}
                      className="flex items-start justify-between gap-3 rounded-xl border border-ink-100 bg-white px-3.5 py-3 transition hover:border-ink-200 hover:bg-surface-tint/40"
                    >
                      <span className="flex min-w-0 items-start gap-3">
                        <span
                          className={cx(
                            'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border',
                            stage.recorded
                              ? 'border-teal-200 bg-teal-50 text-teal-700'
                              : 'border-ink-100 bg-surface-tint text-ink-400',
                          )}
                        >
                          <Icon className="h-3.5 w-3.5" strokeWidth={1.9} />
                        </span>
                        <span className="min-w-0">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="text-[12.5px] font-semibold text-ink-800">{stage.label}</span>
                            <Badge tone={stage.recorded ? 'success' : 'neutral'}>
                              {stage.recorded ? 'Recorded' : 'Not recorded'}
                            </Badge>
                          </span>
                          <span className="mt-0.5 block text-[11.5px] leading-relaxed text-ink-500">
                            {stage.detail}
                          </span>
                        </span>
                      </span>
                      <ArrowRight className="mt-1.5 h-3.5 w-3.5 shrink-0 text-ink-300" />
                    </Link>
                  </li>
                )
              })}
            </ol>
          </SystemPanel>

          {systemSnapshot?.trace?.length > 0 && (
            <SystemPanel
              icon={Search}
              eyebrow="Retrieval pipeline"
              title="Agents that reported a step"
              description="Derived from the backend retrieval trace. Nothing is animated or invented."
            >
              <AgentRail
                trace={systemSnapshot.trace}
                activeAgent={systemSnapshot.active_agent}
              />
            </SystemPanel>
          )}

          <SystemPanel
            icon={BadgeCheck}
            eyebrow="Session activity"
            title="Confirmed events"
            description="Only events emitted by this interface after a successful backend response."
          >
            <ActivityList events={activity} limit={10} />
          </SystemPanel>
        </>
      )}
    </SystemShell>
  )
}
