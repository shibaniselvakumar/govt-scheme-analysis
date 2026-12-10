import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Building2,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Clock3,
  ExternalLink,
  FileText,
  FileWarning,
  FolderCheck,
  Gift,
  Globe2,
  Info,
  LifeBuoy,
  ListChecks,
  Receipt,
  Scale,
  ShieldCheck,
  ShieldQuestion,
  Upload,
  Users,
  X,
  XCircle,
} from 'lucide-react'
import { Badge } from '../../ui/Badge'
import Button from '../../ui/Button'
import { cx } from '../../../lib/cx'
import { formatCurrency, valueOrDash } from '../../../lib/format'
import { DESTINATION_META_BY_ID, STATE_META, splitSentences } from './journeyModel'

const DESTINATION_ICONS = {
  start: BookOpen,
  eligibility: Scale,
  documents: FolderCheck,
  workshop: ClipboardList,
  submission: Receipt,
}

function StatusBadge({ state }) {
  const meta = STATE_META[state] || STATE_META.upcoming
  return (
    <Badge tone={meta.tone} dot>
      {meta.label}
    </Badge>
  )
}

function Section({ icon: Icon, title, description, children, tone = 'neutral', action }) {
  const toneStyles = {
    neutral: 'border-ink-100 bg-surface-tint/60 text-primary-700',
    success: 'border-emerald-200 bg-emerald-50/70 text-emerald-700',
    warning: 'border-amber-200 bg-amber-50/70 text-amber-700',
    danger: 'border-rose-200 bg-rose-50/70 text-rose-700',
    teal: 'border-teal-200 bg-teal-50/70 text-teal-700',
  }
  return (
    <section className="rounded-2xl border border-ink-100 bg-white p-4 shadow-soft">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <span
            className={cx(
              'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border',
              toneStyles[tone] || toneStyles.neutral,
            )}
          >
            <Icon className="h-4 w-4" strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <h3 className="text-[13px] font-semibold text-ink-900">{title}</h3>
            {description && (
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink-500">{description}</p>
            )}
          </div>
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <div className="mt-3 text-[12.5px] leading-relaxed text-ink-600">{children}</div>
    </section>
  )
}

function Disclosure({ title, description, children, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="rounded-xl border border-ink-100 bg-surface-tint/40">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-start justify-between gap-3 px-3.5 py-3 text-left"
      >
        <span>
          <span className="block text-[12px] font-semibold text-ink-800">{title}</span>
          {description && (
            <span className="mt-0.5 block text-[10.5px] leading-relaxed text-ink-500">
              {description}
            </span>
          )}
        </span>
        <ChevronDown
          className={cx(
            'mt-0.5 h-4 w-4 shrink-0 text-ink-400 transition duration-200',
            open && 'rotate-180',
          )}
        />
      </button>
      {open && <div className="border-t border-ink-100 px-3.5 py-3">{children}</div>}
    </div>
  )
}

function Unavailable({ children }) {
  return (
    <div className="rounded-xl border border-dashed border-ink-200 bg-surface-tint/40 px-3.5 py-4 text-[12px] leading-relaxed text-ink-500">
      {children}
    </div>
  )
}

function Paragraphs({ text }) {
  const parts = splitSentences(text, 12)
  if (!parts.length) return null
  return (
    <div className="space-y-2">
      {parts.map((part, index) => (
        <p key={`${part.slice(0, 18)}-${index}`}>{part}</p>
      ))}
    </div>
  )
}

function BulletList({ items, tone = 'neutral' }) {
  const dotTone = {
    neutral: 'bg-teal-500',
    success: 'bg-emerald-500',
    warning: 'bg-amber-500',
    danger: 'bg-rose-500',
  }
  if (!items?.length) return null
  return (
    <ul className="space-y-1.5">
      {items.map((item, index) => (
        <li key={`${String(item).slice(0, 20)}-${index}`} className="flex gap-2">
          <span
            className={cx('mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full', dotTone[tone] || dotTone.neutral)}
          />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  )
}

function StepList({ steps, tone = 'primary' }) {
  const tones = {
    primary: 'bg-primary-50 text-primary-800 border-primary-100',
    teal: 'bg-teal-50 text-teal-800 border-teal-100',
    warning: 'bg-amber-50 text-amber-800 border-amber-100',
  }
  if (!steps?.length) return null
  return (
    <ol className="space-y-2.5">
      {steps.map((step, index) => (
        <li
          key={`${step.slice(0, 24)}-${index}`}
          className="flex items-start gap-3 rounded-xl border border-ink-100 bg-white p-3"
        >
          <span
            className={cx(
              'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[10.5px] font-semibold tabular',
              tones[tone] || tones.primary,
            )}
          >
            {index + 1}
          </span>
          <p className="text-[12px] leading-relaxed text-ink-700">{step}</p>
        </li>
      ))}
    </ol>
  )
}

function KeyFacts({ items }) {
  return (
    <dl className="grid gap-2 sm:grid-cols-2">
      {items.map((item) => (
        <div key={item.label} className="rounded-xl border border-ink-100 bg-surface-tint/50 px-3 py-2.5">
          <dt className="text-[9.5px] font-semibold uppercase tracking-[0.12em] text-ink-400">
            {item.label}
          </dt>
          <dd className="mt-1 break-words text-[12px] font-semibold text-ink-800">
            {item.value || '—'}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function DecisionCallout({ eligibility }) {
  let tone = 'neutral'
  let title = 'Eligibility detail is limited'
  let body =
    'The backend did not return rule-level detail for this scheme. The scheme appears in your journey because the eligibility step placed it in your eligible list.'
  let Icon = Info
  if (eligibility.rejected) {
    tone = 'danger'
    title = 'A required condition is not met'
    body =
      eligibility.reason ||
      'The latest eligibility result marks this scheme as not eligible on the current profile. Review the conditions below before continuing.'
    Icon = XCircle
  } else if (eligibility.unresolved) {
    tone = 'warning'
    title = 'Eligibility still needs confirmation'
    body =
      eligibility.reason ||
      'One or more values used by this scheme could not be fully confirmed. Resolve the evidence question before treating the scheme as ready.'
    Icon = ShieldQuestion
  } else if (eligibility.confirmed) {
    tone = 'success'
    title = 'Your profile matches the published rules'
    body =
      'The eligibility engine used the structured conditions below and placed this scheme in your eligible list. The official authority still makes the final decision.'
    Icon = CheckCircle2
  } else if (eligibility.rules.length) {
    tone = 'success'
    title = 'The published conditions were evaluated'
    body =
      'The eligibility engine returned the conditions below. The overall decision is shown here rather than inferred by the interface.'
    Icon = BadgeCheck
  }
  const tones = {
    neutral: 'border-ink-200 bg-surface-tint/70 text-ink-700',
    success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    warning: 'border-amber-200 bg-amber-50 text-amber-800',
    danger: 'border-rose-200 bg-rose-50 text-rose-800',
  }
  const iconTones = {
    neutral: 'text-ink-500',
    success: 'text-emerald-600',
    warning: 'text-amber-600',
    danger: 'text-rose-600',
  }
  return (
    <div className={cx('rounded-2xl border p-4', tones[tone])}>
      <div className="flex items-start gap-2.5">
        <Icon className={cx('mt-0.5 h-4 w-4 shrink-0', iconTones[tone])} />
        <div>
          <p className="text-[12.5px] font-semibold">{title}</p>
          <p className="mt-1 text-[11.5px] leading-relaxed opacity-90">{body}</p>
        </div>
      </div>
    </div>
  )
}

function ConditionRow({ rule, tone }) {
  const toneClasses = {
    success: 'border-emerald-100 bg-emerald-50/40',
    danger: 'border-rose-100 bg-rose-50/40',
    warning: 'border-amber-100 bg-amber-50/40',
  }
  const badgeTone = { success: 'success', danger: 'danger', warning: 'warning' }
  return (
    <li className={cx('rounded-xl border p-3', toneClasses[tone] || 'border-ink-100')}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="text-[12px] font-semibold text-ink-800">{rule.field}</p>
        <Badge tone={badgeTone[tone] || 'neutral'}>{rule.status}</Badge>
      </div>
      {rule.reason && (
        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-600">{rule.reason}</p>
      )}
      {(rule.citizenValue !== '' || rule.requiredValue !== '') && (
        <p className="mt-1.5 text-[10.5px] text-ink-400">
          {rule.citizenValue !== '' ? `Your value: ${String(rule.citizenValue)}` : ''}
          {rule.citizenValue !== '' && rule.requiredValue !== '' ? ' · ' : ''}
          {rule.requiredValue !== '' ? `Rule: ${String(rule.requiredValue)}` : ''}
        </p>
      )}
    </li>
  )
}

function DocumentCard({ item }) {
  return (
    <li className="rounded-xl border border-ink-100 bg-white p-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[12.5px] font-semibold leading-snug text-ink-900">{item.name}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {item.mandatory && <Badge tone="warning">Mandatory</Badge>}
            {item.requiredByScheme && !item.mandatory && (
              <Badge tone="neutral">Listed by the scheme</Badge>
            )}
            {item.extra && <Badge tone="info">Uploaded evidence</Badge>}
          </div>
        </div>
        <Badge tone={item.tone} dot>
          {item.label}
        </Badge>
      </div>

      {item.reason && (
        <p className="mt-2 rounded-lg bg-surface-tint/60 px-2.5 py-2 text-[11.5px] leading-relaxed text-ink-600">
          {item.reason}
        </p>
      )}

      {item.instruction && (
        <div className="mt-2 rounded-lg border border-amber-100 bg-amber-50/60 px-3 py-2.5">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-amber-700">
            How to obtain it
          </p>
          <p className="mt-1 text-[11.5px] leading-relaxed text-amber-900">{item.instruction}</p>
        </div>
      )}

      {item.extracted.length > 0 && (
        <div className="mt-2">
          <Disclosure
            title="What was read from the uploaded document"
            description="Values the document validation agent extracted from this file."
          >
            <dl className="space-y-1.5">
              {item.extracted.map((value, index) => (
                <div
                  key={`${value.attribute}-${index}`}
                  className="flex items-center justify-between gap-3 text-[11.5px]"
                >
                  <dt className="text-ink-500">{value.attribute}</dt>
                  <dd className="font-semibold text-ink-800">{valueOrDash(value.value)}</dd>
                </div>
              ))}
            </dl>
          </Disclosure>
        </div>
      )}

      <p className="mt-2 text-[9.5px] text-ink-400">
        Status source:{' '}
        {item.mandatory
          ? 'backend missing-document result'
          : item.extra
            ? 'uploaded evidence history'
            : 'scheme document list'}
      </p>
    </li>
  )
}

function nextStopCopy(journey) {
  const current = journey.destinations.find((item) => item.isCurrent)
  if (!current) return 'Open the stops along the route to review the remaining guidance.'
  const copy = {
    eligibility:
      'The next stop is the Eligibility Checkpoint. It shows which conditions passed and what still needs confirmation.',
    documents:
      'The next stop is the Document Centre. It lists every document the scheme asks for, what has been verified, and what still needs action.',
    workshop:
      'The next stop is the Application Workshop. Your prerequisites are satisfied, so it explains what to prepare and how the application procedure works.',
    submission:
      'The next stop is the Submission Destination. It explains the official submission route and what the scheme says happens afterwards.',
  }
  return copy[current.id] || 'Open the highlighted stop to continue.'
}

function StartContent({ journey }) {
  const benefits = splitSentences(journey.benefitsText, 10)
  return (
    <div className="space-y-3">
      <Section
        icon={BookOpen}
        title="Why you are here"
        description="This is the scheme you are taking forward in your current workflow."
      >
        {journey.description ? (
          <Paragraphs text={journey.description} />
        ) : (
          <Unavailable>
            The scheme record does not publish a description. The eligibility detail and official
            channel are still shown where the backend has them.
          </Unavailable>
        )}
      </Section>

      <Section
        icon={BadgeCheck}
        title="Why this scheme is in your journey"
        tone="success"
      >
        <p>
          {journey.eligibility.rejected
            ? 'The latest eligibility result marks this scheme as not eligible on the current profile. Review the Eligibility Checkpoint before continuing.'
            : journey.eligibility.confirmed
              ? 'The eligibility engine placed this scheme in your eligible list using the published conditions for your profile.'
              : 'The scheme was selected in the current workflow. The Eligibility Checkpoint shows exactly what the backend could confirm.'}
        </p>
      </Section>

      <Section icon={Gift} title="What the scheme provides" tone="teal">
        {benefits.length ? (
          <BulletList items={benefits} tone="success" />
        ) : (
          <Unavailable>
            Benefit details are not published in the scheme record returned for this journey.
          </Unavailable>
        )}
      </Section>

      <Section icon={Users} title="Who the scheme is for">
        {journey.eligibilityText ? (
          <Paragraphs text={journey.eligibilityText} />
        ) : (
          <Unavailable>
            The scheme record does not include a plain-language eligibility description. The
            structured conditions are shown at the Eligibility Checkpoint where available.
          </Unavailable>
        )}
      </Section>

      <Section icon={Building2} title="Scheme record">
        <KeyFacts
          items={[
            { label: 'Department / ministry', value: journey.ministry },
            { label: 'Coverage', value: journey.state || 'All India' },
            { label: 'Category', value: journey.category },
            {
              label: 'Income cap',
              value:
                journey.maxIncome === undefined ||
                journey.maxIncome === null ||
                journey.maxIncome === ''
                  ? 'As per scheme norms'
                  : typeof journey.maxIncome === 'number'
                    ? formatCurrency(journey.maxIncome)
                    : String(journey.maxIncome),
            },
            { label: 'Scheme ID', value: journey.id },
          ]}
        />
      </Section>

      <Section icon={ArrowRight} title="What happens next" tone="teal">
        <p>{nextStopCopy(journey)}</p>
      </Section>
    </div>
  )
}

function EligibilityContent({ journey }) {
  const { eligibility, workflow } = journey
  return (
    <div className="space-y-3">
      <DecisionCallout eligibility={eligibility} />

      {eligibility.failed.length > 0 && (
        <Section
          icon={XCircle}
          title="Conditions that were not met"
          description="These conditions are the reason the latest result marks the scheme as not eligible."
          tone="danger"
        >
          <ul className="space-y-2">
            {eligibility.failed.map((rule, index) => (
              <ConditionRow key={`${rule.field}-${index}`} rule={rule} tone="danger" />
            ))}
          </ul>
        </Section>
      )}

      {eligibility.unknown.length > 0 && (
        <Section
          icon={ShieldQuestion}
          title="Values that still need confirmation"
          description="The eligibility engine could not safely resolve these conditions from the available profile and evidence."
          tone="warning"
        >
          <ul className="space-y-2">
            {eligibility.unknown.map((rule, index) => (
              <ConditionRow key={`${rule.field}-${index}`} rule={rule} tone="warning" />
            ))}
          </ul>
          <div className="mt-3">
            <Link to="/documents">
              <Button size="sm" variant="warning-soft">
                Resolve in evidence review <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </Section>
      )}

      <Section
        icon={CheckCircle2}
        title="Conditions your profile satisfies"
        description={
          eligibility.rules.length
            ? `${eligibility.passed.length} of ${eligibility.rules.length} returned condition(s) passed.`
            : undefined
        }
        tone="success"
      >
        {eligibility.passed.length ? (
          <ul className="space-y-2">
            {eligibility.passed.map((rule, index) => (
              <ConditionRow key={`${rule.field}-${index}`} rule={rule} tone="success" />
            ))}
          </ul>
        ) : (
          <Unavailable>
            {eligibility.rules.length
              ? 'No returned condition is marked as passed. Review the unmet and unresolved conditions above.'
              : 'The backend did not return rule-level conditions for this scheme. The scheme is shown because the eligibility step placed it in your eligible list.'}
          </Unavailable>
        )}
      </Section>

      <Section
        icon={FileText}
        title="Evidence used for this result"
        description="The eligibility decision was produced before this journey page. This is the evidence the workflow recorded."
      >
        <dl className="grid gap-2 sm:grid-cols-3">
          <div className="rounded-xl border border-ink-100 bg-surface-tint/50 px-3 py-2">
            <dt className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-ink-400">
              Attributes compared
            </dt>
            <dd className="mt-1 text-lg font-semibold tabular text-ink-800">
              {workflow.compared}
            </dd>
          </div>
          <div className="rounded-xl border border-ink-100 bg-surface-tint/50 px-3 py-2">
            <dt className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-ink-400">
              Conflicts
            </dt>
            <dd
              className={cx(
                'mt-1 text-lg font-semibold tabular',
                workflow.conflicts ? 'text-rose-700' : 'text-ink-800',
              )}
            >
              {workflow.conflicts}
            </dd>
          </div>
          <div className="rounded-xl border border-ink-100 bg-surface-tint/50 px-3 py-2">
            <dt className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-ink-400">
              Extracted values
            </dt>
            <dd className="mt-1 text-lg font-semibold tabular text-ink-800">
              {workflow.evidenceCount}
            </dd>
          </div>
        </dl>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link to="/documents">
            <Button size="sm" variant="secondary">
              Open evidence review <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
          {eligibility.rejected && (
            <Link to="/eligible-schemes">
              <Button size="sm" variant="warning-soft">
                Review eligible schemes
              </Button>
            </Link>
          )}
        </div>
      </Section>

      {eligibility.unresolved && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-[11.5px] leading-relaxed text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          The backend reports this scheme as unresolved. The journey keeps it visible but does not
          treat submission as available until the clarification is completed.
        </div>
      )}

      <Section icon={Info} title="Please note">
        <p>
          Eligibility is evaluated by the existing rule engine. The interface does not re-run the
          rules or change the decision. The official scheme authority makes the final determination,
          so confirm the current rules on the official channel before applying.
        </p>
      </Section>
    </div>
  )
}

function DocumentsContent({ journey }) {
  const { documents, workflow } = journey
  const required = documents.items.filter((item) => !item.extra)
  const extra = documents.items.filter((item) => item.extra)
  const needsAttention =
    (documents.counts.missing || 0) + (documents.counts.review || 0) + (documents.counts.invalid || 0)

  return (
    <div className="space-y-3">
      {documents.available ? (
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 px-3 py-2.5">
            <p className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-emerald-700">
              Verified
            </p>
            <p className="mt-1 text-xl font-semibold tabular text-emerald-900">
              {documents.counts.verified || 0}
            </p>
          </div>
          <div className="rounded-xl border border-amber-100 bg-amber-50/60 px-3 py-2.5">
            <p className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-amber-700">
              Needs action
            </p>
            <p className="mt-1 text-xl font-semibold tabular text-amber-900">{needsAttention}</p>
          </div>
          <div className="rounded-xl border border-ink-100 bg-surface-tint/60 px-3 py-2.5">
            <p className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-ink-400">
              No upload
            </p>
            <p className="mt-1 text-xl font-semibold tabular text-ink-800">
              {documents.counts.not_seen || 0}
            </p>
          </div>
        </div>
      ) : (
        <Unavailable>
          Neither the scheme record nor the backend workflow returned a document checklist for this
          scheme. Use the evidence step to confirm the official checklist before applying.
        </Unavailable>
      )}

      {workflow.relevance &&
        ['relevant', 'indeterminate'].includes(workflow.relevance.assessment) && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-[11.5px] leading-relaxed text-amber-800">
            <FileWarning className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              A document value differs from your profile and the backend has flagged it for review.
              Confirm the correct value in the evidence step before relying on this scheme.
            </span>
          </div>
        )}

      {required.length > 0 && (
        <Section
          icon={FolderCheck}
          title="Documents for this scheme"
          description="Statuses come from the workflow's uploaded evidence and the backend's missing-document result."
        >
          <ul className="space-y-2.5">
            {required.map((item, index) => (
              <DocumentCard key={`${item.name}-${index}`} item={item} />
            ))}
          </ul>
        </Section>
      )}

      {extra.length > 0 && (
        <Section
          icon={Upload}
          title="Other evidence uploaded"
          description="These files were recorded in the workflow but are not in the scheme's published document list."
        >
          <ul className="space-y-2.5">
            {extra.map((item, index) => (
              <DocumentCard key={`${item.name}-${index}`} item={item} />
            ))}
          </ul>
        </Section>
      )}

      <Section icon={Upload} title="How to upload or correct a document" tone="teal">
        <ol className="space-y-2">
          <li className="flex gap-2">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-500" />
            Open the evidence step and choose the document type this scheme lists.
          </li>
          <li className="flex gap-2">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-500" />
            Upload a clear scan or photograph. The backend reads supported values and compares them
            with your profile.
          </li>
          <li className="flex gap-2">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-500" />
            If a value differs, confirm the correct value in the clarification step. A confirmed
            value supersedes the earlier document reading for comparison.
          </li>
        </ol>
        <div className="mt-3">
          <Link to="/documents">
            <Button size="sm">
              Open document step <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      </Section>

      <Section icon={Info} title="What these statuses mean">
        <ul className="space-y-2">
          <li>
            <span className="font-semibold text-ink-800">Verified</span> — the document validation
            agent accepted the uploaded file and the workflow recorded it.
          </li>
          <li>
            <span className="font-semibold text-ink-800">Needs attention / review</span> — a file was
            uploaded but the backend could not validate it, or a value conflicts with your profile.
          </li>
          <li>
            <span className="font-semibold text-ink-800">Required — not resolved</span> — the backend
            marked a mandatory document as unresolved. The acquisition guidance comes from the
            curated document guide, not from the scheme's rules.
          </li>
          <li>
            <span className="font-semibold text-ink-800">No upload recorded</span> — the scheme lists
            the document, but this workflow has no upload for it. It is not labelled mandatory unless
            the backend says so.
          </li>
        </ul>
      </Section>
    </div>
  )
}

function WorkshopContent({ journey }) {
  const { guidance, documents } = journey
  const required = documents.items.filter((item) => item.requiredByScheme || item.mandatory)
  return (
    <div className="space-y-3">
      <Section
        icon={ListChecks}
        title="Before you apply"
        description="The generated preparation steps for this scheme."
        tone="teal"
      >
        {guidance.preApplication.length ? (
          <StepList steps={guidance.preApplication} tone="teal" />
        ) : (
          <Unavailable>
            The backend returned no preparation steps for this scheme. Use the document checklist and
            the scheme record below, and confirm any missing preparation detail on the official
            channel.
          </Unavailable>
        )}
      </Section>

      <Section
        icon={ClipboardList}
        title="How to apply"
        description="Short application steps generated from the current eligibility and document status."
      >
        {guidance.applicationSteps.length ? (
          <StepList steps={guidance.applicationSteps} />
        ) : (
          <Unavailable>
            The backend returned no application steps for this scheme. The scheme record may still
            contain the full procedure below.
          </Unavailable>
        )}
        {journey.schemeSteps.length > 0 && (
          <div className="mt-3">
            <Disclosure
              title="Full application procedure from the scheme record"
              description={`${journey.schemeSteps.length} step(s) published with this scheme.`}
            >
              <StepList steps={journey.schemeSteps} tone="teal" />
            </Disclosure>
          </div>
        )}
        {!guidance.applicationSteps.length && !journey.schemeSteps.length && (
          <div className="mt-3">
            <Unavailable>
              No application procedure is published in the scheme record or returned by the backend.
              Contact the responsible department or check the official portal before applying.
            </Unavailable>
          </div>
        )}
      </Section>

      <Section
        icon={FolderCheck}
        title="What to have ready"
        description="Documents the scheme lists, with the status already recorded in this workflow."
      >
        {required.length ? (
          <ul className="space-y-1.5">
            {required.map((item, index) => (
              <li
                key={`${item.name}-${index}`}
                className="flex items-start justify-between gap-3 rounded-lg border border-ink-100 bg-surface-tint/40 px-2.5 py-2"
              >
                <span className="text-[11.5px] leading-relaxed text-ink-700">{item.name}</span>
                <Badge tone={item.tone}>{item.label}</Badge>
              </li>
            ))}
          </ul>
        ) : (
          <Unavailable>
            The scheme record did not publish a document list. Confirm the official checklist before
            applying.
          </Unavailable>
        )}
        <div className="mt-3">
          <Link to="/documents">
            <Button size="sm" variant="secondary">
              Review documents <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      </Section>

      <Section
        icon={Globe2}
        title="Official channel"
        description="Only the channel published with the scheme is shown here."
        tone="teal"
      >
        {journey.hasOfficialChannel ? (
          <div className="space-y-2">
            <a
              href={journey.officialUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl bg-primary-900 px-4 py-2.5 text-[12.5px] font-semibold text-white shadow-[0_10px_24px_-14px_rgba(33,42,102,0.9)] transition hover:bg-primary-800"
            >
              Open the official portal <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <p className="break-all font-mono text-[10px] text-ink-400">{journey.officialUrl}</p>
          </div>
        ) : (
          <Unavailable>
            The scheme record does not publish an official application link. Use the department or
            portal named in the procedure above, and confirm it before sharing personal documents.
          </Unavailable>
        )}
      </Section>

      <Section icon={Clock3} title="What happens after you apply">
        {guidance.postApplication.length ? (
          <StepList steps={guidance.postApplication} tone="teal" />
        ) : (
          <Unavailable>
            The backend returned no post-application steps for this scheme. The Submission
            Destination shows any follow-up detail published in the scheme record.
          </Unavailable>
        )}
      </Section>
    </div>
  )
}

function SubmissionContent({ journey }) {
  const { guidance } = journey
  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2.5 rounded-2xl border border-primary-100 bg-primary-50/70 p-4 text-[11.5px] leading-relaxed text-primary-900">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary-700" />
        <p>
          This platform does not submit applications or track them on your behalf. Submission happens
          on the official channel published with the scheme. Anything shown here is guidance, not a
          filing status.
        </p>
      </div>

      <Section
        icon={Receipt}
        title="How to submit"
        description="The generated submission steps and the official channel, where one is published."
        tone="teal"
      >
        {guidance.applicationSteps.length ? (
          <StepList steps={guidance.applicationSteps} tone="teal" />
        ) : (
          <Unavailable>
            The backend returned no submission steps. Use the scheme record procedure in the
            Application Workshop and confirm the channel before applying.
          </Unavailable>
        )}
        {journey.hasOfficialChannel ? (
          <div className="mt-3 space-y-2">
            <a
              href={journey.officialUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl bg-primary-900 px-4 py-2.5 text-[12.5px] font-semibold text-white shadow-[0_10px_24px_-14px_rgba(33,42,102,0.9)] transition hover:bg-primary-800"
            >
              Submit on the official portal <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <p className="break-all font-mono text-[10px] text-ink-400">{journey.officialUrl}</p>
          </div>
        ) : (
          <div className="mt-3">
            <Unavailable>
              No official application link is published in the scheme record. Confirm the channel
              with the responsible department before submitting personal information.
            </Unavailable>
          </div>
        )}
      </Section>

      <Section
        icon={FolderCheck}
        title="Before you submit"
        description="A final check of the documents the backend has recorded."
      >
        {journey.documents.items.filter((item) => item.mandatory || item.requiredByScheme).length ? (
          <ul className="space-y-1.5">
            {journey.documents.items
              .filter((item) => item.mandatory || item.requiredByScheme)
              .map((item, index) => (
                <li
                  key={`${item.name}-${index}`}
                  className="flex items-start justify-between gap-3 rounded-lg border border-ink-100 bg-surface-tint/40 px-2.5 py-2"
                >
                  <span className="text-[11.5px] leading-relaxed text-ink-700">{item.name}</span>
                  <Badge tone={item.tone}>{item.label}</Badge>
                </li>
              ))}
          </ul>
        ) : (
          <Unavailable>
            No document checklist is available for this scheme in the current workflow.
          </Unavailable>
        )}
        <div className="mt-3">
          <Link to="/documents">
            <Button size="sm" variant="secondary">
              Review document status <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      </Section>

      <Section icon={Clock3} title="After you submit">
        {guidance.postApplication.length ? (
          <StepList steps={guidance.postApplication} tone="teal" />
        ) : (
          <Unavailable>
            The backend returned no post-submission steps for this scheme.
          </Unavailable>
        )}
      </Section>

      <Section icon={LifeBuoy} title="Tracking and grievances">
        {journey.supportNotes.length ? (
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-400">
              From the scheme record
            </p>
            <ul className="space-y-2">
              {journey.supportNotes.map((note, index) => (
                <li
                  key={`${note.slice(0, 20)}-${index}`}
                  className="rounded-lg border border-ink-100 bg-surface-tint/40 px-3 py-2 text-[11.5px] leading-relaxed text-ink-600"
                >
                  {note}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <Unavailable>
            The scheme record does not publish tracking or grievance details. Check the official
            portal or the responsible department directly.
          </Unavailable>
        )}
        {journey.hasOfficialChannel && (
          <p className="mt-3 text-[11.5px] leading-relaxed text-ink-500">
            This platform cannot confirm whether an application was submitted or what its status is.
            Keep the acknowledgement or receipt issued by the official channel.
          </p>
        )}
      </Section>

      <Section icon={Info} title="Please note">
        <p>
          The official scheme authority decides eligibility, verifies documents and processes the
          application. Recheck the official portal for current fees, deadlines and office details;
          they are not inferred here.
        </p>
      </Section>
    </div>
  )
}

function primaryActionFor(journey, destination) {
  if (destination.id === 'start') {
    if (journey.hasOfficialChannel) {
      return { external: journey.officialUrl, label: 'Official scheme page' }
    }
    return { to: '/eligible-schemes', label: 'Review eligibility' }
  }
  if (destination.id === 'eligibility') {
    if (journey.eligibility.rejected) {
      return { to: '/eligible-schemes', label: 'Review eligible schemes' }
    }
    if (journey.eligibility.unresolved || journey.workflow.needsClarification) {
      return { to: '/documents', label: 'Resolve eligibility' }
    }
    return { to: '/documents', label: 'Open evidence review' }
  }
  if (destination.id === 'documents') {
    return { to: '/documents', label: 'Open document step' }
  }
  if (journey.hasOfficialChannel) {
    return { external: journey.officialUrl, label: 'Open official portal' }
  }
  return { to: '/documents', label: 'Review evidence' }
}

export default function JourneyDetail({ journey, destination, onClose }) {
  const panelRef = useRef(null)
  const closeRef = useRef(null)
  const meta = DESTINATION_META_BY_ID[destination.id]
  const Icon = DESTINATION_ICONS[destination.id] || BookOpen
  const index = journey.destinations.findIndex((item) => item.id === destination.id)
  const primary = primaryActionFor(journey, destination)

  useEffect(() => {
    closeRef.current?.focus()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
        return
      }
      if (event.key !== 'Tab') return
      const nodes = panelRef.current?.querySelectorAll(
        'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])',
      )
      if (!nodes?.length) return
      const first = nodes[0]
      const last = nodes[nodes.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = previousOverflow
    }
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-[80]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="journey-detail-title"
    >
      <button
        type="button"
        aria-label="Close destination details"
        onClick={onClose}
        className="absolute inset-0 bg-ink-950/25 backdrop-blur-[1.5px]"
      />
      <aside
        ref={panelRef}
        className="absolute inset-0 flex flex-col bg-white md:inset-y-0 md:left-auto md:right-0 md:w-full md:max-w-2xl md:animate-slide-in-right md:border-l md:border-ink-100 md:shadow-drawer"
      >
        <header className="border-b border-ink-100 px-5 py-4 md:px-7 md:py-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-ink-100 bg-surface-tint text-primary-700">
                <Icon className="h-[18px] w-[18px]" strokeWidth={1.9} />
              </span>
              <div className="min-w-0">
                <p className="eyebrow">
                  Journey stop {index + 1} of {journey.destinations.length}
                </p>
                <h2 id="journey-detail-title" className="mt-1 text-title-lg text-ink-950">
                  {meta?.title || destination.title}
                </h2>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <StatusBadge state={destination.state} />
                  {destination.isCurrent && <Badge tone="primary">Next stop</Badge>}
                  <span className="max-w-full truncate text-[10.5px] text-ink-400">
                    {journey.schemeName}
                  </span>
                </div>
              </div>
            </div>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="Close destination details"
              className="rounded-lg p-2 text-ink-400 transition hover:bg-ink-50 hover:text-ink-700"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <p className="mt-3 text-[12.5px] leading-relaxed text-ink-500">
            {meta?.description || destination.description}
          </p>
          <div className="mt-3 rounded-xl border border-ink-100 bg-surface-tint/60 px-3 py-2 text-[11.5px] leading-relaxed text-ink-600">
            <span className="font-semibold text-ink-800">Why this stop is here: </span>
            {destination.reason}
          </div>
        </header>

        <div className="scrollbar-thin flex-1 overflow-y-auto px-5 py-5 md:px-7">
          {destination.id === 'start' && <StartContent journey={journey} />}
          {destination.id === 'eligibility' && <EligibilityContent journey={journey} />}
          {destination.id === 'documents' && <DocumentsContent journey={journey} />}
          {destination.id === 'workshop' && <WorkshopContent journey={journey} />}
          {destination.id === 'submission' && <SubmissionContent journey={journey} />}
        </div>

        <footer className="border-t border-ink-100 bg-white px-5 py-3 md:px-7">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onClose}
              className="text-[11.5px] font-semibold text-ink-500 transition hover:text-ink-800"
            >
              Back to journey
            </button>
            <div>
              {primary.external ? (
                <a href={primary.external} target="_blank" rel="noopener noreferrer">
                  <Button size="sm">
                    {primary.label} <ExternalLink className="h-3.5 w-3.5" />
                  </Button>
                </a>
              ) : (
                <Link to={primary.to}>
                  <Button size="sm">
                    {primary.label} <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              )}
            </div>
          </div>
          <p className="mt-2 text-[9.5px] leading-relaxed text-ink-400">
            The backend remains the authority for eligibility, evidence reconciliation and the
            generated plan.
          </p>
        </footer>
      </aside>
    </div>
  )
}
