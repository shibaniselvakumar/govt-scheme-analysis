import { useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  FileText,
  Fingerprint,
  Minus,
  Scale,
  UserRound,
} from 'lucide-react'
import { Badge } from './Badge'
import { cx } from '../../lib/cx'
import { formatDate, titleCase } from '../../lib/format'
import {
  RELEVANCE_LABELS,
  SOURCE_LABELS,
  describeEvent,
  reconciliationStatus,
} from '../../lib/workflow'

const statusMeta = {
  consistent: { tone: 'success', icon: Check, label: 'Agree' },
  benign: { tone: 'info', icon: Minus, label: 'Minor difference' },
  conflicting: { tone: 'danger', icon: AlertTriangle, label: 'Conflict' },
  missing: { tone: 'warning', icon: Minus, label: 'Missing' },
  not_comparable: { tone: 'warning', icon: Scale, label: 'Not comparable' },
}

const scopeLabels = {
  applicant_personal: 'Applicant personal income',
  parent_guardian: 'Parent / guardian income',
  household_combined: 'Combined household income',
  unknown: 'Income ownership unspecified',
}

export function SourceBadge({ source }) {
  const kind = source?.kind
  const label = SOURCE_LABELS[kind] || (kind ? titleCase(kind) : 'Source unknown')
  const Icon = kind === 'document_ocr' ? FileText : kind === 'citizen_profile' ? UserRound : Fingerprint
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-ink-100 bg-surface-tint px-2 py-1 text-[10.5px] font-medium text-ink-500">
      <Icon className="h-3 w-3" strokeWidth={1.8} />
      {label}
    </span>
  )
}

export function ConfidenceMeter({ value }) {
  const percent = Math.round((Number(value) || 0) * 100)
  const tone = percent >= 85 ? 'bg-emerald-500' : percent >= 70 ? 'bg-teal-500' : 'bg-amber-500'
  return (
    <span className="inline-flex items-center gap-2" title="Parser confidence, not optical OCR confidence">
      <span className="h-1 w-12 overflow-hidden rounded-full bg-ink-100">
        <span className={cx('block h-full rounded-full', tone)} style={{ width: `${percent}%` }} />
      </span>
      <span className="tabular text-[10.5px] font-medium text-ink-500">{percent}%</span>
    </span>
  )
}

function EvidenceValue({ label, evidence, attribute, accent = 'ink' }) {
  const normalized = evidence?.normalized_value
  return (
    <div
      className={cx(
        'rounded-xl border p-3',
        accent === 'primary' ? 'border-primary-100 bg-primary-50/50' : 'border-ink-100 bg-white',
      )}
    >
      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-400">{label}</p>
      <p className="mt-1 break-words text-[13.5px] font-semibold text-ink-900">
        {evidence?.original_value !== undefined && evidence?.original_value !== null
          ? String(evidence.original_value)
          : 'Not provided'}
        {attribute === 'income' && evidence?.original_value !== undefined && evidence?.original_value !== null && (
          <span className="ml-1 text-[11px] font-medium text-ink-400">
            /{evidence?.unit === 'monthly' ? 'month' : 'year'}
          </span>
        )}
      </p>
      {normalized !== undefined && normalized !== null && normalized !== evidence?.original_value && (
        <p className="mt-0.5 text-[10.5px] text-ink-400">
          Normalised: {String(normalized)}
          {attribute === 'income' ? ' per year' : ''}
        </p>
      )}
      {evidence?.source && <div className="mt-2"><SourceBadge source={evidence.source} /></div>}
    </div>
  )
}

export function ComparisonRow({ item, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen)
  const status = reconciliationStatus(item)
  const meta = statusMeta[status] || statusMeta.missing
  const Icon = meta.icon
  const documentEvidence = item?.document_evidence
  const isIncome = item?.attribute === 'income'

  const provenance = []
  if (isIncome && documentEvidence) {
    if (documentEvidence.income_scope) {
      provenance.push(scopeLabels[documentEvidence.income_scope] || titleCase(documentEvidence.income_scope))
    }
    if (documentEvidence.person_name) provenance.push(documentEvidence.person_name)
    if (documentEvidence.relationship && documentEvidence.relationship !== 'unknown') {
      provenance.push(titleCase(documentEvidence.relationship))
    }
    if (documentEvidence.financial_year) provenance.push(documentEvidence.financial_year)
    if (documentEvidence.certificate_date?.normalized_value) {
      provenance.push(`Certificate ${formatDate(documentEvidence.certificate_date.normalized_value)}`)
    }
  }

  return (
    <div className={cx('rounded-xl border bg-white transition', status === 'conflicting' ? 'border-rose-200' : 'border-ink-100')}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-start justify-between gap-3 p-3.5 text-left"
        aria-expanded={open}
      >
        <span className="flex min-w-0 items-start gap-3">
          <span
            className={cx(
              'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border',
              status === 'conflicting'
                ? 'border-rose-200 bg-rose-50 text-rose-600'
                : status === 'consistent'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-600'
                  : 'border-amber-200 bg-amber-50 text-amber-600',
            )}
          >
            <Icon className="h-3.5 w-3.5" strokeWidth={2} />
          </span>
          <span className="min-w-0">
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-[13.5px] font-semibold capitalize text-ink-900">
                {titleCase(item?.attribute)}
              </span>
              <Badge tone={meta.tone}>{meta.label}</Badge>
            </span>
            <span className="mt-1 block truncate text-[11.5px] text-ink-500">
              {item?.reason || 'No comparison detail available.'}
            </span>
          </span>
        </span>
        <ChevronDown className={cx('mt-1 h-4 w-4 shrink-0 text-ink-400 transition', open && 'rotate-180')} />
      </button>

      {open && (
        <div className="space-y-3 border-t border-ink-100 p-3.5">
          <div className="grid gap-2 sm:grid-cols-2">
            <EvidenceValue label="Your profile" evidence={item?.profile_evidence} attribute={item?.attribute} accent="primary" />
            <EvidenceValue label="From document" evidence={documentEvidence} attribute={item?.attribute} />
          </div>

          {provenance.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {provenance.map((entry) => (
                <span key={entry} className="rounded-md border border-ink-100 bg-surface-tint px-2 py-1 text-[10.5px] text-ink-500">
                  {entry}
                </span>
              ))}
              {documentEvidence?.confidence !== undefined && (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-ink-100 bg-surface-tint px-2 py-1">
                  <ConfidenceMeter value={documentEvidence.confidence} />
                </span>
              )}
            </div>
          )}

          <div className="rounded-lg bg-surface-tint p-2.5 text-[11.5px] leading-relaxed text-ink-600">
            <span className="font-semibold text-ink-700">Why this status: </span>
            {item?.reason || 'The system could not compare a value from both sources.'}
          </div>
        </div>
      )}
    </div>
  )
}

export function ComparisonList({ attributes = [], emptyLabel = 'No comparison has been performed yet.' }) {
  if (!attributes.length) {
    return (
      <div className="rounded-xl border border-dashed border-ink-200 bg-surface-tint/50 px-4 py-6 text-center text-[12.5px] text-ink-500">
        {emptyLabel}
      </div>
    )
  }
  return (
    <div className="space-y-2">
      {attributes.map((item) => (
        <ComparisonRow key={item.attribute} item={item} />
      ))}
    </div>
  )
}

export function ExtractedValueCard({ observation }) {
  return (
    <div className="rounded-xl border border-ink-100 bg-white p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-400">
            {titleCase(observation.attribute)}
          </p>
          <p className="mt-0.5 text-[13.5px] font-semibold text-ink-900">
            {observation.original_value !== undefined ? String(observation.original_value) : '—'}
            {observation.unit && <span className="ml-1 text-[10.5px] font-medium text-ink-400">/{observation.unit}</span>}
          </p>
        </div>
        <ConfidenceMeter value={observation.confidence} />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <SourceBadge source={observation.source} />
        {observation.income_scope && (
          <span className="rounded-md border border-ink-100 bg-surface-tint px-2 py-1 text-[10px] text-ink-500">
            {scopeLabels[observation.income_scope] || titleCase(observation.income_scope)}
          </span>
        )}
        {observation.financial_year && (
          <span className="rounded-md border border-ink-100 bg-surface-tint px-2 py-1 text-[10px] text-ink-500">
            {observation.financial_year}
          </span>
        )}
        {observation.extraction_status && observation.extraction_status !== 'confirmed' && (
          <Badge tone="warning">{titleCase(observation.extraction_status)}</Badge>
        )}
      </div>
    </div>
  )
}

export function DecisionRelevanceRow({ item }) {
  const meta = RELEVANCE_LABELS[item?.assessment] || RELEVANCE_LABELS.not_relevant
  return (
    <div className="rounded-xl border border-ink-100 bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[10.5px] text-ink-500">{item?.scheme_id}</span>
        <Badge tone={meta.tone}>{meta.label}</Badge>
      </div>
      <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-600">
        {item?.explanation || meta.description}
      </p>
      {item?.attributes?.length > 0 && (
        <p className="mt-1 text-[10.5px] text-ink-400">
          Attributes: {item.attributes.map(titleCase).join(', ')}
        </p>
      )}
    </div>
  )
}

export function EvidenceTimeline({ events = [], limit = 6 }) {
  const [expanded, setExpanded] = useState(false)
  const ordered = [...events].reverse()
  const visible = expanded ? ordered : ordered.slice(0, limit)
  if (!events.length) {
    return (
      <p className="rounded-xl border border-dashed border-ink-200 bg-surface-tint/50 px-4 py-6 text-center text-[12.5px] text-ink-500">
        No evidence events have been recorded yet.
      </p>
    )
  }
  return (
    <div>
      <ol className="relative space-y-3 border-l border-ink-100 pl-4">
        {visible.map((event, index) => {
          const described = describeEvent(event)
          return (
            <li key={`${event.timestamp || 'event'}-${index}`} className="relative">
              <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full border-2 border-white bg-primary-400" />
              <p className="text-[12px] font-semibold text-ink-800">{described.title}</p>
              {described.detail && <p className="text-[11px] text-ink-500">{described.detail}</p>}
              <p className="mt-0.5 text-[10px] text-ink-400">{formatDate(event.timestamp, { withTime: true })}</p>
            </li>
          )
        })}
      </ol>
      {ordered.length > limit && (
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          className="mt-3 inline-flex items-center gap-1 text-[11.5px] font-semibold text-primary-700 hover:text-primary-800"
        >
          {expanded ? 'Show less' : `Show all ${ordered.length} events`}
          <ArrowRight className={cx('h-3 w-3 transition', expanded && 'rotate-90')} />
        </button>
      )}
    </div>
  )
}
