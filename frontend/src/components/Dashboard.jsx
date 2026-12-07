import { Link } from 'react-router-dom'
import {
  Activity,
  ArrowRight,
  Check,
  Clock3,
  FileText,
  Route,
  Scale,
  Search,
  ShieldCheck,
  UserRound,
} from 'lucide-react'
import { useApp } from '../context/AppContext'
import Button from './ui/Button'
import { Badge } from './ui/Badge'
import { Panel } from './ui/Panel'
import { EvidenceTimeline } from './ui/Evidence'
import { cx } from '../lib/cx'
import { formatCurrency, relativeTime } from '../lib/format'
import {
  WORKFLOW_STATUS,
  reconciliationSummary,
  schemeId,
  schemeName,
} from '../lib/workflow'

const STAGES = [
  {
    key: 'profile',
    label: 'Profile',
    hint: 'Your circumstances',
    path: '/profile',
    icon: UserRound,
    action: 'Complete profile',
  },
  {
    key: 'discover',
    label: 'Discover',
    hint: 'Find relevant schemes',
    path: '/relevant-schemes',
    icon: Search,
    action: 'Find schemes',
  },
  {
    key: 'eligibility',
    label: 'Eligibility',
    hint: 'Rule-based checks',
    path: '/eligible-schemes',
    icon: Scale,
    action: 'Check eligibility',
  },
  {
    key: 'evidence',
    label: 'Evidence',
    hint: 'Documents and review',
    path: '/documents',
    icon: FileText,
    action: 'Review evidence',
  },
  {
    key: 'guidance',
    label: 'Guidance',
    hint: 'Application plan',
    path: '/guidance',
    icon: Route,
    action: 'Open guidance',
  },
]

export default function Dashboard() {
  const {
    userProfile,
    selectedSchemes,
    eligibleSchemes,
    guidanceData,
    workflow,
    workflowId,
    activity,
  } = useApp()

  const hasProfile = Boolean(userProfile)
  const completed = {
    profile: hasProfile,
    discover: eligibleSchemes.length > 0,
    eligibility: selectedSchemes.length > 0,
    evidence: Boolean(guidanceData?.length) || workflow?.status === 'complete',
    guidance: Boolean(guidanceData?.length),
  }

  const nextStage =
    STAGES.find((stage) => !completed[stage.key]) || STAGES[STAGES.length - 1]
  const allowed = {
    profile: true,
    discover: hasProfile,
    eligibility: hasProfile,
    evidence: hasProfile && selectedSchemes.length > 0,
    guidance: hasProfile && eligibleSchemes.length > 0,
  }

  const summary = reconciliationSummary(workflow)
  const workflowMeta = WORKFLOW_STATUS[workflow?.status] || {
    label: workflow?.status ? workflow.status : 'Not started',
    tone: 'neutral',
  }
  const unresolved = workflow?.reevaluation?.unresolved_schemes || []
  const pendingDocuments = (workflow?.evidence_history || []).length === 0

  return (
    <div className="bg-surface pb-24">
      <header className="border-b border-ink-100 bg-white">
        <div className="container-page py-9 lg:py-11">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-2xl">
              <p className="eyebrow">My journey</p>
              <h1 className="mt-2 text-display-md text-ink-950">
                {hasProfile ? `Welcome back${userProfile?.name ? `, ${userProfile.name.split(' ')[0]}` : ''}.` : 'Start with your circumstances.'}
              </h1>
              <p className="mt-3 text-[14px] leading-relaxed text-ink-500">
                One view of where you are, what the backend has verified, and the single next step
                that moves your application forward.
              </p>
            </div>
            <Link to={allowed[nextStage.key] ? nextStage.path : '/profile'}>
              <Button size="lg">
                {completed[nextStage.key] ? 'Open guidance' : nextStage.action}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </div>

          <ol className="mt-7 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {STAGES.map((stage, index) => {
              const isComplete = completed[stage.key]
              const isNext = nextStage.key === stage.key && !isComplete
              const Icon = stage.icon
              return (
                <li
                  key={stage.key}
                  className={cx(
                    'rounded-xl border px-3.5 py-3',
                    isComplete
                      ? 'border-emerald-100 bg-emerald-50/60'
                      : isNext
                        ? 'border-primary-200 bg-primary-50/70'
                        : 'border-ink-100 bg-surface-tint/50',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2">
                      <Icon
                        className={cx(
                          'h-3.5 w-3.5',
                          isComplete ? 'text-emerald-600' : isNext ? 'text-primary-700' : 'text-ink-400',
                        )}
                        strokeWidth={1.9}
                      />
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">
                        {index + 1}. {stage.label}
                      </span>
                    </span>
                    {isComplete ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" strokeWidth={2.5} />
                    ) : (
                      <span className="text-[10px] font-semibold text-ink-400">
                        {isNext ? 'Next' : 'Locked'}
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-[11.5px] text-ink-600">{stage.hint}</p>
                </li>
              )
            })}
          </ol>
        </div>
      </header>

      <div className="container-page pt-6">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0 space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <Panel className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="eyebrow">Profile</p>
                    <h2 className="mt-1 text-[15px] font-semibold text-ink-900">
                      {hasProfile ? userProfile?.name || 'Saved profile' : 'No profile yet'}
                    </h2>
                  </div>
                  <Badge tone={hasProfile ? 'success' : 'neutral'} dot>
                    {hasProfile ? 'Saved' : 'Required'}
                  </Badge>
                </div>
                {hasProfile ? (
                  <dl className="mt-3 space-y-1.5 text-[11.5px]">
                    <Row label="Location" value={[userProfile?.city, userProfile?.state].filter(Boolean).join(', ') || '—'} />
                    <Row label="Occupation" value={userProfile?.occupation || '—'} />
                    <Row
                      label="Annual income"
                      value={
                        userProfile?.monthly_income !== undefined && userProfile?.monthly_income !== null
                          ? formatCurrency(Number(userProfile.monthly_income) * 12)
                          : userProfile?.income !== undefined && userProfile?.income !== null
                            ? formatCurrency(userProfile.income)
                            : '—'
                      }
                    />
                  </dl>
                ) : (
                  <p className="mt-2 text-[11.5px] leading-relaxed text-ink-500">
                    Add your circumstances once; every eligibility check reuses the same profile.
                  </p>
                )}
                <Link
                  to="/profile"
                  className="mt-3 inline-flex items-center gap-1 text-[11.5px] font-semibold text-primary-700 hover:text-primary-800"
                >
                  {hasProfile ? 'Edit profile' : 'Complete profile'} <ArrowRight className="h-3 w-3" />
                </Link>
              </Panel>

              <Panel className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="eyebrow">Schemes</p>
                    <h2 className="mt-1 text-[15px] font-semibold text-ink-900">
                      {selectedSchemes.length
                        ? `${selectedSchemes.length} in your application`
                        : eligibleSchemes.length
                          ? `${eligibleSchemes.length} eligible`
                          : 'None yet'}
                    </h2>
                  </div>
                  <Badge tone={selectedSchemes.length ? 'primary' : 'neutral'}>
                    {selectedSchemes.length ? 'Selected' : 'Not selected'}
                  </Badge>
                </div>
                {selectedSchemes.length > 0 ? (
                  <ul className="mt-3 space-y-1.5">
                    {selectedSchemes.slice(0, 3).map((scheme) => (
                      <li
                        key={schemeId(scheme)}
                        className="truncate rounded-lg border border-ink-100 bg-surface-tint/50 px-2.5 py-1.5 text-[11.5px] text-ink-700"
                      >
                        {schemeName(scheme)}
                      </li>
                    ))}
                    {selectedSchemes.length > 3 && (
                      <li className="text-[10.5px] text-ink-400">
                        +{selectedSchemes.length - 3} more
                      </li>
                    )}
                  </ul>
                ) : (
                  <p className="mt-2 text-[11.5px] leading-relaxed text-ink-500">
                    Select the schemes you want to verify and apply for.
                  </p>
                )}
                <Link
                  to={eligibleSchemes.length ? '/eligible-schemes' : '/relevant-schemes'}
                  className="mt-3 inline-flex items-center gap-1 text-[11.5px] font-semibold text-primary-700 hover:text-primary-800"
                >
                  {eligibleSchemes.length ? 'Review eligibility' : 'Discover schemes'}
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </Panel>
            </div>

            <Panel className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="eyebrow">Evidence & decision</p>
                  <h2 className="mt-1 text-[15px] font-semibold text-ink-900">
                    {workflow ? 'Workflow status' : 'No evidence workflow yet'}
                  </h2>
                </div>
                <Badge tone={workflowMeta.tone} dot>
                  {workflowMeta.label}
                </Badge>
              </div>

              {workflow ? (
                <>
                  <div className="mt-4 grid gap-2 sm:grid-cols-3">
                    <Metric label="Extracted values" value={(workflow.extracted_evidence || []).length} />
                    <Metric label="Attributes compared" value={summary.total || 0} />
                    <Metric
                      label="Conflicts"
                      value={summary.conflicting || 0}
                      tone={summary.conflicting ? 'rose' : 'ink'}
                    />
                  </div>
                  {workflowId && (
                    <p className="mt-2 font-mono text-[10px] text-ink-400">Workflow {workflowId}</p>
                  )}
                  {unresolved.length > 0 && (
                    <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11.5px] text-amber-800">
                      {unresolved.length} scheme{unresolved.length === 1 ? '' : 's'} still need human
                      review before guidance.
                    </p>
                  )}
                  <div className="mt-3">
                    <EvidenceTimeline events={workflow.evidence_history || []} limit={4} />
                  </div>
                  <Link
                    to="/documents"
                    className="mt-3 inline-flex items-center gap-1 text-[11.5px] font-semibold text-primary-700 hover:text-primary-800"
                  >
                    Open evidence review <ArrowRight className="h-3 w-3" />
                  </Link>
                </>
              ) : (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-ink-200 bg-surface-tint/40 px-4 py-4">
                  <p className="max-w-md text-[11.5px] leading-relaxed text-ink-500">
                    Documents are verified only after you select schemes. The backend then decides
                    whether a clarification is needed and re-checks the affected schemes.
                  </p>
                  <Link to={selectedSchemes.length ? '/documents' : '/eligible-schemes'}>
                    <Button size="sm" variant="secondary">
                      {selectedSchemes.length ? 'Start evidence review' : 'Choose schemes'}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </Link>
                </div>
              )}
            </Panel>

            <Panel className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="eyebrow">Application guidance</p>
                  <h2 className="mt-1 text-[15px] font-semibold text-ink-900">
                    {guidanceData?.length
                      ? `${guidanceData.length} plan${guidanceData.length === 1 ? '' : 's'} ready`
                      : 'Not generated yet'}
                  </h2>
                </div>
                <Badge tone={guidanceData?.length ? 'success' : 'neutral'} dot>
                  {guidanceData?.length ? 'Ready' : 'Blocked'}
                </Badge>
              </div>
              <p className="mt-2 max-w-2xl text-[11.5px] leading-relaxed text-ink-500">
                {guidanceData?.length
                  ? 'Your step-by-step plans were generated from the verified evidence and eligibility decision.'
                  : 'Guidance unlocks only when documents, reconciliation and re-evaluation are resolved by the backend.'}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link to="/guidance">
                  <Button size="sm" variant={guidanceData?.length ? 'primary' : 'secondary'}>
                    <Route className="h-3.5 w-3.5" /> Open guidance
                  </Button>
                </Link>
                <Link to="/documents">
                  <Button size="sm" variant="ghost">
                    Evidence review
                  </Button>
                </Link>
              </div>
            </Panel>
          </div>

          <aside className="min-w-0 space-y-4 lg:sticky lg:top-32 lg:self-start">
            <Panel className="p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="eyebrow">Next step</p>
                <Clock3 className="h-3.5 w-3.5 text-ink-300" />
              </div>
              <p className="mt-2 text-[13px] font-semibold text-ink-900">{nextStage.label}</p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-ink-500">{nextStage.hint}</p>
              <Link to={allowed[nextStage.key] ? nextStage.path : '/profile'} className="mt-3 block">
                <Button size="sm" full>
                  {nextStage.action} <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
              <div className="mt-3 flex items-center gap-1.5 text-[10.5px] text-ink-400">
                <ShieldCheck className="h-3 w-3" /> State is confirmed by the backend
              </div>
            </Panel>

            <Panel className="p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="eyebrow">Recent activity</p>
                <span className="tabular text-[10.5px] text-ink-400">{activity.length}</span>
              </div>
              {activity.length === 0 ? (
                <p className="mt-2 text-[11.5px] leading-relaxed text-ink-500">
                  Real backend events will appear here as you move through the journey.
                </p>
              ) : (
                <ol className="mt-3 space-y-2.5">
                  {activity.slice(0, 6).map((event) => (
                    <li key={event.id} className="flex items-start gap-2">
                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-primary-400" />
                      <div className="min-w-0">
                        <p className="text-[11.5px] font-semibold leading-snug text-ink-800">
                          {event.title}
                        </p>
                        {event.detail && (
                          <p className="truncate text-[10.5px] text-ink-400">{event.detail}</p>
                        )}
                        <p className="text-[10px] text-ink-300">
                          {event.timestamp ? relativeTime(event.timestamp) : ''}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
              <Link
                to="/system-ui"
                className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-primary-700 hover:text-primary-800"
              >
                <Activity className="h-3 w-3" /> Full system trace
              </Link>
            </Panel>

            <Panel className="p-4">
              <p className="eyebrow">Journey health</p>
              <div className="mt-2 space-y-2">
                <HealthRow
                  label="Profile saved"
                  ok={hasProfile}
                  detail={hasProfile ? 'Reused for every check' : 'Required to begin'}
                />
                <HealthRow
                  label="Eligibility checked"
                  ok={eligibleSchemes.length > 0}
                  detail={`${eligibleSchemes.length} eligible`}
                />
                <HealthRow
                  label="Evidence reviewed"
                  ok={Boolean(workflow?.evidence_history?.length)}
                  detail={pendingDocuments ? 'No documents analysed yet' : 'Workflow has evidence'}
                />
                <HealthRow
                  label="Guidance ready"
                  ok={Boolean(guidanceData?.length)}
                  detail={guidanceData?.length ? 'Plan available' : 'Blocked until resolved'}
                />
              </div>
            </Panel>
          </aside>
        </div>
      </div>
    </div>
  )
}

function Row({ label, value }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-ink-500">{label}</dt>
      <dd className="truncate font-semibold text-ink-800">{value}</dd>
    </div>
  )
}

function Metric({ label, value, tone = 'ink' }) {
  return (
    <div className="rounded-lg border border-ink-100 bg-surface-tint/60 px-3 py-2">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-400">{label}</p>
      <p
        className={cx(
          'mt-0.5 text-lg font-semibold tabular',
          tone === 'rose' ? 'text-rose-700' : 'text-ink-900',
        )}
      >
        {value}
      </p>
    </div>
  )
}

function HealthRow({ label, ok, detail }) {
  return (
    <div className="flex items-start gap-2">
      <span
        className={cx(
          'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
          ok
            ? 'border-emerald-200 bg-emerald-50 text-emerald-600'
            : 'border-ink-200 bg-white text-ink-300',
        )}
      >
        {ok ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : <Clock3 className="h-2.5 w-2.5" />}
      </span>
      <span className="min-w-0">
        <span className={cx('block text-[11.5px] font-semibold', ok ? 'text-ink-800' : 'text-ink-500')}>
          {label}
        </span>
        <span className="block text-[10.5px] text-ink-400">{detail}</span>
      </span>
    </div>
  )
}
