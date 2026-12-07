import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Building2,
  Clock3,
  ExternalLink,
  FileText,
  FileWarning,
  IndianRupee,
  ListChecks,
  MapPin,
  RefreshCw,
  Route,
  Search,
} from 'lucide-react'
import { useApp } from '../../context/AppContext'
import Button from '../ui/Button'
import { Badge } from '../ui/Badge'
import { Panel } from '../ui/Panel'
import { EmptyState } from '../ui/EmptyState'
import { ProgressBar } from '../ui/Progress'
import { cx } from '../../lib/cx'
import { formatCurrency, valueOrDash } from '../../lib/format'
import { WORKFLOW_STATUS, reconciliationSummary } from '../../lib/workflow'

const SECTION_CONFIG = [
  {
    key: 'pre_application',
    label: 'Before you apply',
    subtitle: 'Preparation and documents',
    icon: ListChecks,
    tone: 'primary',
  },
  {
    key: 'application_steps',
    label: 'Application',
    subtitle: 'How to submit',
    icon: Route,
    tone: 'teal',
  },
  {
    key: 'missing_documents',
    label: 'Documents to resolve',
    subtitle: 'Required before submission',
    icon: FileWarning,
    tone: 'warning',
  },
  {
    key: 'post_application',
    label: 'After you apply',
    subtitle: 'Tracking and follow-up',
    icon: Clock3,
    tone: 'ink',
  },
]

const sectionTone = {
  primary: 'border-primary-200 bg-primary-50 text-primary-800',
  teal: 'border-teal-200 bg-teal-50 text-teal-800',
  warning: 'border-amber-200 bg-amber-50 text-amber-800',
  ink: 'border-ink-200 bg-surface-tint text-ink-700',
}

function normalizeItem(item) {
  const guidance = item?.guidance || {}
  return {
    ...item,
    scheme_id: item?.scheme_id || item?._id || '',
    scheme_name: item?.scheme_name || 'Unnamed scheme',
    guidance: {
      pre_application: Array.isArray(guidance.pre_application) ? guidance.pre_application : [],
      application_steps: Array.isArray(guidance.application_steps) ? guidance.application_steps : [],
      missing_documents: Array.isArray(guidance.missing_documents) ? guidance.missing_documents : [],
      post_application: Array.isArray(guidance.post_application) ? guidance.post_application : [],
    },
  }
}

const stepCount = (item) =>
  SECTION_CONFIG.reduce((total, section) => total + (item.guidance[section.key]?.length || 0), 0)

export default function GuidanceCitizen() {
  const {
    userProfile,
    guidanceData,
    eligibleSchemes,
    workflow,
    workflowId,
  } = useApp()

  const [selectedSchemeId, setSelectedSchemeId] = useState(null)
  const [activeSection, setActiveSection] = useState('pre_application')
  const [searchTerm, setSearchTerm] = useState('')

  const plans = useMemo(() => (guidanceData || []).map(normalizeItem), [guidanceData])
  const usablePlans = plans.filter((item) => !item.error && stepCount(item) > 0)
  const failedPlans = plans.filter((item) => item.error || stepCount(item) === 0)

  useEffect(() => {
    if (!plans.length) {
      setSelectedSchemeId(null)
      return
    }
    if (!plans.some((item) => item.scheme_id === selectedSchemeId)) {
      const firstUsable = usablePlans[0] || plans[0]
      setSelectedSchemeId(firstUsable?.scheme_id || null)
      setActiveSection('pre_application')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plans])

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

  const selectedScheme =
    plans.find((item) => item.scheme_id === selectedSchemeId) || plans[0] || null

  const totals = useMemo(() => {
    const actionSteps = usablePlans.reduce(
      (total, item) =>
        total + item.guidance.pre_application.length + item.guidance.application_steps.length + item.guidance.post_application.length,
      0,
    )
    const pendingDocuments = usablePlans.reduce(
      (total, item) => total + item.guidance.missing_documents.length,
      0,
    )
    const workflowMeta = WORKFLOW_STATUS[workflow?.status]
    return {
      schemes: usablePlans.length,
      actionSteps,
      pendingDocuments,
      workflowMeta,
    }
  }, [usablePlans, workflow?.status])

  const reconciliation = reconciliationSummary(workflow)
  const reevaluation = workflow?.reevaluation

  if (!plans.length) {
    return (
      <div className="bg-surface pb-24">
        <div className="container-page pt-10">
          <EmptyState
            icon={Route}
            title="No application plan has been generated yet"
            description={
              eligibleSchemes?.length
                ? 'Guidance is created only after your documents and eligibility checks have been resolved. Return to the evidence step to generate it.'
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
              <p className="eyebrow">Step 5 · Application plan</p>
              <h1 className="mt-2 text-display-md text-ink-950">
                Your next steps, in the right order.
              </h1>
              <p className="mt-3 text-[14px] leading-relaxed text-ink-500">
                This plan was generated from the verified eligibility decision and document status
                for {userProfile?.name ? userProfile.name.split(' ')[0] : 'your profile'}. Follow it
                at the official portal — nothing here replaces the scheme’s own instructions.
              </p>
            </div>
            <div className="flex flex-col items-start gap-2 sm:items-end">
              <Badge tone="success" dot>
                Generated from a verified workflow
              </Badge>
              <Link
                to="/documents"
                className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-primary-700 hover:text-primary-800"
              >
                <RefreshCw className="h-3 w-3" /> Return to evidence review
              </Link>
            </div>
          </div>

          <div className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-ink-100 bg-surface-tint/60 px-4 py-3">
              <p className="text-[10.5px] font-semibold uppercase tracking-wide text-ink-400">
                Schemes with a plan
              </p>
              <p className="mt-1 text-xl font-semibold tabular text-ink-900">{totals.schemes}</p>
            </div>
            <div className="rounded-xl border border-primary-100 bg-primary-50/60 px-4 py-3">
              <p className="text-[10.5px] font-semibold uppercase tracking-wide text-primary-700">
                Action steps
              </p>
              <p className="mt-1 text-xl font-semibold tabular text-primary-900">{totals.actionSteps}</p>
            </div>
            <div className="rounded-xl border border-amber-100 bg-amber-50/60 px-4 py-3">
              <p className="text-[10.5px] font-semibold uppercase tracking-wide text-amber-700">
                Documents to resolve
              </p>
              <p className="mt-1 text-xl font-semibold tabular text-amber-900">
                {totals.pendingDocuments}
              </p>
            </div>
            <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 px-4 py-3">
              <p className="text-[10.5px] font-semibold uppercase tracking-wide text-emerald-700">
                Evidence status
              </p>
              <p className="mt-1 text-[13px] font-semibold text-emerald-900">
                {totals.workflowMeta?.label || 'Resolved'}
              </p>
            </div>
          </div>
        </div>
      </header>

      <div className="container-page pt-6">
        {failedPlans.length > 0 && (
          <div className="mb-5 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12.5px] text-amber-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            {failedPlans.length} plan{failedPlans.length === 1 ? '' : 's'} could not be generated
            completely. Review the evidence for {failedPlans.map((item) => item.scheme_name).join(', ')}{' '}
            and try again.
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="min-w-0 space-y-4 lg:sticky lg:top-32 lg:self-start">
            <Panel className="p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="eyebrow">Your plans</p>
                <span className="tabular text-[10.5px] text-ink-400">{plans.length}</span>
              </div>

              {plans.length > 4 && (
                <div className="relative mt-3">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400" />
                  <input
                    value={searchTerm}
                    onChange={(event) => setSearchTerm(event.target.value)}
                    placeholder="Find a scheme…"
                    className="field mt-0 pl-9"
                    aria-label="Search schemes with guidance"
                  />
                </div>
              )}

              <ul className="mt-3 space-y-1.5">
                {filteredPlans.map((item) => {
                  const isActive = selectedScheme?.scheme_id === item.scheme_id
                  const total = stepCount(item)
                  const pending = item.guidance.missing_documents.length
                  return (
                    <li key={item.scheme_id || item.scheme_name}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSchemeId(item.scheme_id)
                          setActiveSection('pre_application')
                        }}
                        className={cx(
                          'w-full rounded-xl border px-3 py-2.5 text-left transition',
                          isActive
                            ? 'border-primary-200 bg-primary-50/70 shadow-soft'
                            : 'border-ink-100 bg-white hover:border-primary-200 hover:bg-primary-50/30',
                        )}
                      >
                        <span className="flex items-start justify-between gap-2">
                          <span className="min-w-0 text-[12.5px] font-semibold leading-snug text-ink-900">
                            {item.scheme_name}
                          </span>
                          {pending > 0 && <Badge tone="warning">{pending}</Badge>}
                        </span>
                        <span className="mt-1 flex items-center justify-between text-[10.5px] text-ink-400">
                          <span className="truncate">{item.category || 'Scheme'}</span>
                          <span>{total} steps</span>
                        </span>
                      </button>
                    </li>
                  )
                })}
                {filteredPlans.length === 0 && (
                  <li className="px-1 py-3 text-[11.5px] text-ink-500">No matching scheme.</li>
                )}
              </ul>
            </Panel>

            <Panel className="p-4">
              <p className="eyebrow">Evidence basis</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Badge tone={totals.workflowMeta?.tone || 'neutral'} dot>
                  {totals.workflowMeta?.label || 'Workflow resolved'}
                </Badge>
                {workflowId && (
                  <span className="font-mono text-[10px] text-ink-400">{workflowId}</span>
                )}
              </div>
              <dl className="mt-3 space-y-2 text-[11.5px]">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-ink-500">Extracted values</dt>
                  <dd className="font-semibold tabular text-ink-800">
                    {(workflow?.extracted_evidence || []).length}
                  </dd>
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
              <Link
                to="/system-ui"
                className="mt-3 inline-flex items-center gap-1 text-[11.5px] font-semibold text-primary-700 hover:text-primary-800"
              >
                Inspect technical trace <ExternalLink className="h-3 w-3" />
              </Link>
            </Panel>
          </aside>

          <main className="min-w-0 space-y-4">
            {selectedScheme ? (
              <SchemePlan
                plan={selectedScheme}
                activeSection={activeSection}
                onSectionChange={setActiveSection}
              />
            ) : (
              <EmptyState
                icon={Search}
                title="No matching scheme"
                description="Adjust the search to find another plan."
              />
            )}
          </main>
        </div>
      </div>
    </div>
  )
}

function SchemePlan({ plan, activeSection, onSectionChange }) {
  const config = SECTION_CONFIG.find((item) => item.key === activeSection) || SECTION_CONFIG[0]
  const steps = plan.guidance[config.key] || []
  const pendingDocuments = plan.guidance.missing_documents || []
  const totalSteps = stepCount(plan)
  const completedSections = SECTION_CONFIG.filter(
    (section) => plan.guidance[section.key]?.length > 0,
  ).length
  const readiness = Math.round((completedSections / SECTION_CONFIG.length) * 100)
  const hasError = plan.error || totalSteps === 0
  const SectionIcon = config.icon

  return (
    <>
      <Panel className="overflow-hidden">
        <div className="border-b border-ink-100 px-5 py-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="primary">Application plan</Badge>
                {plan.category && <Badge tone="neutral">{plan.category}</Badge>}
                {pendingDocuments.length > 0 && (
                  <Badge tone="warning" dot>
                    {pendingDocuments.length} document{pendingDocuments.length === 1 ? '' : 's'} to resolve
                  </Badge>
                )}
              </div>
              <h2 className="mt-2 text-[22px] font-semibold tracking-tight text-ink-950">
                {plan.scheme_name}
              </h2>
              <p className="mt-1.5 max-w-2xl text-[12.5px] leading-relaxed text-ink-500">
                {plan.description || 'A structured application plan generated for this scheme.'}
              </p>
            </div>
            {plan.application_url && (
              <a
                href={plan.application_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-primary-900 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_10px_24px_-14px_rgba(33,42,102,0.9)] transition hover:bg-primary-800"
              >
                Official portal <ExternalLink className="h-4 w-4" />
              </a>
            )}
          </div>

          <dl className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <InfoCell icon={Building2} label="Ministry" value={plan.ministry || 'Not specified'} />
            <InfoCell icon={MapPin} label="Coverage" value={plan.state || 'All India'} />
            <InfoCell
              icon={IndianRupee}
              label="Income cap"
              value={
                plan.max_income === undefined || plan.max_income === null || plan.max_income === ''
                  ? 'As per scheme norms'
                  : typeof plan.max_income === 'number'
                    ? formatCurrency(plan.max_income)
                    : String(plan.max_income)
              }
            />
            <InfoCell icon={BookOpen} label="Scheme ID" value={valueOrDash(plan.scheme_id)} />
          </dl>

          <div className="mt-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">
                Plan coverage
              </p>
              <p className="text-[11px] font-semibold tabular text-ink-600">{readiness}%</p>
            </div>
            <ProgressBar value={readiness} trackClassName="mt-1.5" tone="primary" />
            <p className="mt-1 text-[10.5px] text-ink-400">
              {totalSteps} step{totalSteps === 1 ? '' : 's'} across {completedSections} of{' '}
              {SECTION_CONFIG.length} sections.
            </p>
          </div>
        </div>

        {hasError ? (
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-5">
            <p className="flex items-start gap-2 text-[12.5px] text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              {plan.error || 'The backend returned an empty plan for this scheme.'}
            </p>
            <Link to="/documents">
              <Button size="sm" variant="secondary">
                Review evidence <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        ) : (
          <>
            <div className="scrollbar-thin flex gap-2 overflow-x-auto border-b border-ink-100 px-5 py-3">
              {SECTION_CONFIG.map((section) => {
                const count = plan.guidance[section.key]?.length || 0
                const isActive = activeSection === section.key
                const Icon = section.icon
                return (
                  <button
                    key={section.key}
                    type="button"
                    onClick={() => onSectionChange(section.key)}
                    className={cx(
                      'inline-flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-[12px] font-semibold transition',
                      isActive
                        ? 'border-primary-900 bg-primary-900 text-white shadow-soft'
                        : count > 0
                          ? sectionTone[section.tone]
                          : 'border-ink-100 bg-white text-ink-400',
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {section.label}
                    <span
                      className={cx(
                        'rounded-full px-1.5 py-0.5 text-[10px] tabular',
                        isActive ? 'bg-white/15' : 'bg-ink-900/5',
                      )}
                    >
                      {count}
                    </span>
                  </button>
                )
              })}
            </div>

            <div className="px-5 py-5">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-ink-100 bg-surface-tint text-primary-700">
                  <SectionIcon className="h-[18px] w-[18px]" strokeWidth={1.8} />
                </span>
                <div>
                  <h3 className="text-[15px] font-semibold text-ink-900">{config.label}</h3>
                  <p className="text-[11.5px] text-ink-500">{config.subtitle}</p>
                </div>
              </div>

              {steps.length > 0 ? (
                <ol className="mt-4 space-y-2.5">
                  {steps.map((step, index) => (
                    <li
                      key={`${config.key}-${index}`}
                      className="flex items-start gap-3 rounded-xl border border-ink-100 bg-white p-3.5"
                    >
                      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-tint text-[11px] font-semibold tabular text-ink-600">
                        {index + 1}
                      </span>
                      <p className="text-[12.5px] leading-relaxed text-ink-700">{step}</p>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="mt-4 rounded-xl border border-dashed border-ink-200 bg-surface-tint/40 px-4 py-6 text-center text-[12px] text-ink-500">
                  No {config.label.toLowerCase()} steps were returned for this scheme.
                </p>
              )}
            </div>
          </>
        )}
      </Panel>

      {pendingDocuments.length > 0 && activeSection !== 'missing_documents' && (
        <Panel className="border-amber-200 bg-amber-50/60 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <FileWarning className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div>
                <p className="text-[12.5px] font-semibold text-amber-900">Pending document actions</p>
                <ul className="mt-1.5 space-y-1 text-[11.5px] leading-relaxed text-amber-800">
                  {pendingDocuments.map((doc, index) => (
                    <li key={`${doc}-${index}`}>• {doc}</li>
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
      )}

      <Panel className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <div>
              <p className="text-[12.5px] font-semibold text-ink-800">
                Why this plan is safe to follow
              </p>
              <p className="mt-0.5 max-w-2xl text-[11.5px] leading-relaxed text-ink-500">
                The eligibility decision, document status and any re-evaluation were confirmed by
                the backend before this plan was generated. Recheck the official portal for the
                latest scheme rules.
              </p>
            </div>
          </div>
          <Link to="/documents">
            <Button size="sm" variant="secondary">
              <FileText className="h-3.5 w-3.5" /> Evidence review
            </Button>
          </Link>
        </div>
      </Panel>
    </>
  )
}

function InfoCell({ icon: Icon, label, value }) {
  return (
    <div className="rounded-xl border border-ink-100 bg-surface-tint/60 px-3 py-2.5">
      <dt className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-ink-400">
        <Icon className="h-3 w-3" /> {label}
      </dt>
      <dd className="mt-1 truncate text-[12px] font-semibold text-ink-800">{value}</dd>
    </div>
  )
}
