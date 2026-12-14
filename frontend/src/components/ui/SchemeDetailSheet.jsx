import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ExternalLink,
  FileText,
  Info,
  MapPin,
  ShieldQuestion,
  X,
} from 'lucide-react'
import { Badge } from './Badge'
import Button from './Button'
import { cx } from '../../lib/cx'
import { schemeId, schemeName, eligibilityReason, passedRules } from '../../lib/workflow'

const SECTION = ({ title, icon: Icon, children, muted = false }) => (
  <section>
    <div className="flex items-center gap-2">
      <Icon className={cx('h-4 w-4', muted ? 'text-ink-300' : 'text-primary-600')} strokeWidth={1.9} />
      <h3 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-ink-500">{title}</h3>
    </div>
    <div className="mt-2.5 text-[13.5px] leading-relaxed text-ink-600">{children}</div>
  </section>
)

export default function SchemeDetailSheet({
  scheme,
  eligibility = 'unknown',
  onClose,
  primaryLabel = 'Check my eligibility',
  primaryTo = '/eligible-schemes',
}) {
  useEffect(() => {
    if (!scheme) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') onClose?.()
    }
    document.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
    }
  }, [scheme, onClose])

  if (!scheme) return null

  const rules = passedRules(scheme)
  const reason = eligibilityReason(scheme)
  const rankingFactors = [
    ['relevance', 'Query relevance'],
    ['profile_alignment', 'Profile alignment'],
    ['eligibility', 'Eligibility'],
    ['document_trust', 'Document trust'],
    ['completion_readiness', 'Completion readiness'],
  ]
  const componentScores = scheme.component_scores || {}
  const eligibilityBadge =
    eligibility === 'eligible' ? (
      <Badge tone="success" dot>Matches your profile</Badge>
    ) : ['rejected', 'ineligible'].includes(eligibility) ? (
      <Badge tone="danger" dot>Not eligible on current profile</Badge>
    ) : (
      <Badge tone="warning" dot>Eligibility unknown</Badge>
    )

  return (
    <div className="fixed inset-0 z-[80]" role="dialog" aria-modal="true" aria-label={schemeName(scheme)}>
      <button
        type="button"
        aria-label="Close scheme details"
        onClick={onClose}
        className="absolute inset-0 bg-ink-950/30 backdrop-blur-[2px]"
      />
      <aside className="absolute inset-y-0 right-0 flex w-full max-w-xl animate-slide-in-right flex-col border-l border-ink-100 bg-white shadow-drawer">
        <div className="flex items-start justify-between gap-4 border-b border-ink-100 px-6 py-5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              {eligibilityBadge}
              {scheme.category && <Badge tone="neutral">{scheme.category}</Badge>}
            </div>
            <h2 className="mt-3 text-title-lg text-ink-950">{schemeName(scheme)}</h2>
            <p className="mt-1 font-mono text-[10.5px] text-ink-400">{schemeId(scheme)}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-ink-400 transition hover:bg-ink-50 hover:text-ink-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="scrollbar-thin flex-1 space-y-6 overflow-y-auto px-6 py-6">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-ink-100 bg-surface-tint p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-400">Ministry</p>
              <p className="mt-1 flex items-center gap-1.5 text-[12.5px] font-medium text-ink-800">
                <Building2 className="h-3.5 w-3.5 text-ink-400" />
                {scheme.ministry || 'Not specified'}
              </p>
            </div>
            <div className="rounded-xl border border-ink-100 bg-surface-tint p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-400">Coverage</p>
              <p className="mt-1 flex items-center gap-1.5 text-[12.5px] font-medium text-ink-800">
                <MapPin className="h-3.5 w-3.5 text-ink-400" />
                {scheme.state || 'All India'}
              </p>
            </div>
          </div>

          {['rejected', 'ineligible'].includes(eligibility) && reason && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4">
              <p className="flex items-center gap-2 text-[12px] font-semibold text-rose-800">
                <ShieldQuestion className="h-4 w-4" /> Why this did not match
              </p>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-rose-700">{reason}</p>
            </div>
          )}

          {eligibility === 'unknown' && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="flex items-center gap-2 text-[12px] font-semibold text-amber-800">
                <ShieldQuestion className="h-4 w-4" /> Eligibility is unknown
              </p>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-amber-700">
                One or more required profile fields or rules could not be evaluated. Review the rule details before treating this scheme as eligible.
              </p>
            </div>
          )}

          {eligibility === 'eligible' && rules.length > 0 && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <p className="flex items-center gap-2 text-[12px] font-semibold text-emerald-800">
                <CheckCircle2 className="h-4 w-4" /> Rules your profile satisfies
              </p>
              <ul className="mt-2 space-y-1.5">
                {rules.slice(0, 5).map((rule, index) => (
                  <li key={`${rule.field}-${index}`} className="text-[12px] text-emerald-800">
                    <span className="font-semibold capitalize">{String(rule.field || 'rule').replace(/_/g, ' ')}</span>
                    {rule.reason ? ` — ${rule.reason}` : ''}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {Object.keys(componentScores).length > 0 && (
            <section className="rounded-xl border border-ink-100 bg-surface-tint/60 p-4">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-500">Ranking factors</h3>
              <p className="mt-1 text-[10.5px] text-ink-400">Diagnostic signals only; percentages are not probabilities.</p>
              <dl className="mt-3 space-y-2">
                {rankingFactors.map(([key, label]) => {
                  const factor = componentScores[key] || {}
                  const status = key === 'eligibility'
                    ? (factor.status || 'unknown').replace('_', ' ')
                    : typeof factor.score === 'number'
                      ? `${Math.round(factor.score * 100)}%`
                      : 'Unavailable'
                  return (
                    <div key={key} className="flex items-start justify-between gap-3 text-[11.5px]">
                      <dt className="font-medium text-ink-700">{label}</dt>
                      <dd className="text-right text-ink-600">
                        <span className="font-semibold capitalize">{status}</span>
                        {factor.provenance && <span className="mt-0.5 block max-w-[250px] text-[10px] leading-relaxed text-ink-400">{factor.provenance}</span>}
                      </dd>
                    </div>
                  )
                })}
              </dl>
            </section>
          )}

          <SECTION title="Overview" icon={Info}>
            {scheme.description || <span className="text-ink-400">No description is published in the scheme record.</span>}
          </SECTION>

          <SECTION title="Who it is for" icon={FileText}>
            {scheme.eligibility_text || (
              <span className="text-ink-400">
                Structured eligibility text is unavailable. The eligibility check uses the rules stored with this scheme.
              </span>
            )}
          </SECTION>

          <SECTION title="What you receive" icon={CheckCircle2}>
            {scheme.benefits_text ? (
              <ul className="space-y-1.5">
                {String(scheme.benefits_text)
                  .split(/(?<=\.)\s+/)
                  .filter(Boolean)
                  .slice(0, 6)
                  .map((point, index) => (
                    <li key={index} className="flex gap-2">
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-teal-500" />
                      {point}
                    </li>
                  ))}
              </ul>
            ) : (
              <span className="text-ink-400">Benefit details are not available in the scheme record.</span>
            )}
          </SECTION>

          <SECTION title="Documents commonly required" icon={FileText}>
            {scheme.documents_required_text ? (
              scheme.documents_required_text
            ) : (
              <span className="text-ink-400">
                The required-document list is generated when you begin the evidence step.
              </span>
            )}
          </SECTION>

          <div className="rounded-xl border border-ink-100 bg-surface-tint p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">Source transparency</p>
            <p className="mt-1.5 text-[12px] leading-relaxed text-ink-500">
              Scheme information comes from the indexed government scheme corpus. Missing fields are shown as
              unavailable rather than inferred. Final eligibility is determined by the official scheme authority.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 border-t border-ink-100 bg-white px-6 py-4">
          {scheme.application_url && (
            <a
              href={scheme.application_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-500 transition hover:text-ink-800"
            >
              Official page <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          <div className="ml-auto">
            <Link to={primaryTo} onClick={onClose}>
              <Button size="sm">
                {primaryLabel} <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </div>
        </div>
      </aside>
    </div>
  )
}
