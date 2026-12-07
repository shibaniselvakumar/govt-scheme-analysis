import { Link } from 'react-router-dom'
import { ArrowRight, Check, Database, Scale, ShieldCheck, UserRound, X } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import Button from '../ui/Button'
import { Badge } from '../ui/Badge'
import { EmptyState } from '../ui/EmptyState'
import { cx } from '../../lib/cx'
import { formatCurrency, formatDate, titleCase } from '../../lib/format'
import {
  WORKFLOW_STATUS,
  eligibilityReason,
  passedRules,
  schemeId,
  schemeName,
} from '../../lib/workflow'
import {
  AuthorityNote,
  KeyValueList,
  RawPayload,
  Stat,
  SystemPanel,
  SystemShell,
} from './SystemPrimitives'

const RULE_TONE = {
  PASS: 'success',
  FAIL: 'danger',
  UNKNOWN: 'warning',
  SKIPPED: 'neutral',
}

function rulesFor(scheme) {
  const matrix = Object.entries(scheme?.eligibility_matrix || {}).map(([field, value]) => ({
    field,
    status: value?.status,
    reason: value?.reason,
    expected: value?.expected,
    actual: value?.actual ?? value?.value,
  }))
  if (matrix.length) return matrix
  return (scheme?.per_rule_results || []).map((rule) => ({
    field: rule.field || rule.rule,
    status: rule.status,
    reason: rule.reason,
    expected: rule.expected,
    actual: rule.actual ?? rule.value,
  }))
}

export default function EligibilitySystemView() {
  const {
    userProfile,
    eligibilityRun,
    eligibilityOutputs,
    selectedSchemes,
    workflow,
  } = useApp()

  if (!eligibilityRun) {
    return (
      <SystemShell
        eyebrow="System view · Eligibility"
        title="No rule evaluation yet."
        description="Eligibility results appear after the backend evaluates the scheme rules against the saved profile. This view will not estimate a decision."
        badges={<Badge tone="neutral">Rules not evaluated</Badge>}
        aside={
          <SystemPanel eyebrow="Authority" title="Deterministic rules">
            <AuthorityNote />
          </SystemPanel>
        }
      >
        <EmptyState
          icon={Scale}
          title="Awaiting an eligibility run"
          description="Open eligibility to evaluate the scheme rules, or return to discovery first if no schemes have been retrieved."
          action={
            <Link to="/eligible-schemes">
              <Button size="sm">
                Open eligibility <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          }
        />
      </SystemShell>
    )
  }

  const eligible = eligibilityRun.eligibleSchemes || []
  const rejected = eligibilityRun.rejectedSchemes || []
  const evaluated = eligible.length + rejected.length
  const selectedOutputs = selectedSchemes
    .map((scheme) => ({
      scheme,
      output: eligibilityOutputs[schemeId(scheme)] || scheme,
    }))
    .filter((entry) => entry.scheme)
  const workflowMeta = WORKFLOW_STATUS[workflow?.status] || {
    label: workflow?.status ? titleCase(workflow.status) : 'Not started',
    tone: 'neutral',
  }

  return (
    <SystemShell
      eyebrow="System view · Eligibility"
      title="The rule outcomes, not a score."
      description="Each decision below was produced by the backend's structured eligibility rules for the current profile. The client only groups and displays the returned values."
      badges={
        <>
          <Badge tone={eligible.length ? 'success' : 'neutral'} dot>
            {eligible.length} eligible
          </Badge>
          <Badge tone="ink">Rule engine</Badge>
        </>
      }
      aside={
        <>
          {userProfile && (
            <SystemPanel icon={UserRound} eyebrow="Profile used" title={userProfile.name || 'Citizen record'}>
              <KeyValueList
                className="sm:grid-cols-1"
                items={[
                  { label: 'Age', value: userProfile.age },
                  { label: 'State', value: userProfile.state },
                  { label: 'Occupation', value: userProfile.occupation },
                  { label: 'Gender', value: userProfile.gender ? titleCase(userProfile.gender) : '' },
                  {
                    label: 'Monthly income',
                    value:
                      userProfile.monthly_income === undefined || userProfile.monthly_income === ''
                        ? ''
                        : formatCurrency(userProfile.monthly_income),
                  },
                ]}
              />
            </SystemPanel>
          )}

          <SystemPanel eyebrow="Evidence workflow" title={workflowMeta.label}>
            <p className="text-[12px] leading-relaxed text-ink-600">
              {workflow
                ? `${workflow.evidence_history?.length || 0} evidence event(s) recorded for ${
                    workflow.scheme_ids?.length || 0
                  } scheme(s).`
                : 'No evidence workflow has been started for the selected schemes.'}
            </p>
            <Link
              to="/documents"
              className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-primary-700 hover:text-primary-800"
            >
              Open evidence workflow <ArrowRight className="h-3 w-3" />
            </Link>
          </SystemPanel>

          <SystemPanel icon={ShieldCheck} eyebrow="Authority" title="No client override">
            <AuthorityNote />
          </SystemPanel>
        </>
      }
    >
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Evaluated" value={evaluated} hint="Decisions returned" />
        <Stat label="Eligible" value={eligible.length} hint="Passed all rules" tone="success" />
        <Stat label="Not eligible" value={rejected.length} hint="Failed at least one rule" tone="danger" />
        <Stat
          label="Selected for evidence"
          value={selectedSchemes.length}
          hint="Citizen selection"
          tone={selectedSchemes.length ? 'info' : 'default'}
        />
      </div>

      <SystemPanel
        icon={Check}
        eyebrow="Eligible outcomes"
        title="Schemes that passed"
        description="Reason text is returned by the rule engine. An empty reason means every comparable rule passed."
      >
        {eligible.length ? (
          <ul className="divide-y divide-ink-100 overflow-hidden rounded-xl border border-ink-100 bg-white">
            {eligible.map((scheme) => {
              const reason = eligibilityReason(scheme)
              const passed = passedRules(scheme)
              return (
                <li key={schemeId(scheme)} className="px-3.5 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[12.5px] font-semibold text-ink-800">{schemeName(scheme)}</p>
                      <p className="font-mono text-[9.5px] text-ink-400">
                        {schemeId(scheme)} · {scheme.category || 'Uncategorised'}
                      </p>
                    </div>
                    <Badge tone="success" dot>
                      Eligible
                    </Badge>
                  </div>
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-500">
                    {reason || `All ${passed.length || 'comparable'} rule(s) passed.`}
                  </p>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="text-[12px] text-ink-400">No scheme passed the rules for this profile.</p>
        )}
      </SystemPanel>

      <SystemPanel
        icon={X}
        eyebrow="Rejected outcomes"
        title="Schemes that did not pass"
        description={
          rejected.length > 10
            ? `Showing the first 10 of ${rejected.length} rejected schemes. The full list remains available in the citizen view.`
            : 'Every rejected scheme returned by the rule engine is listed.'
        }
      >
        {rejected.length ? (
          <ul className="divide-y divide-ink-100 overflow-hidden rounded-xl border border-ink-100 bg-white">
            {rejected.slice(0, 10).map((scheme) => {
              const reason = eligibilityReason(scheme)
              return (
                <li key={schemeId(scheme)} className="px-3.5 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[12.5px] font-semibold text-ink-800">{schemeName(scheme)}</p>
                      <p className="font-mono text-[9.5px] text-ink-400">
                        {schemeId(scheme)} · {scheme.category || 'Uncategorised'}
                      </p>
                    </div>
                    <Badge tone="danger" dot>
                      Not eligible
                    </Badge>
                  </div>
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-500">
                    {reason || 'A rule did not pass. The backend did not include a longer reason.'}
                  </p>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="text-[12px] text-ink-400">No rejected schemes were returned.</p>
        )}
      </SystemPanel>

      <SystemPanel
        icon={Scale}
        eyebrow="Rule matrix"
        title="Selected schemes in detail"
        description="Structured rule results for the schemes the citizen chose to carry into evidence review."
      >
        {selectedOutputs.length ? (
          <div className="space-y-3">
            {selectedOutputs.map(({ scheme, output }) => {
              const rules = rulesFor(output)
              return (
                <div key={schemeId(scheme)} className="rounded-xl border border-ink-100 bg-white p-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-[12.5px] font-semibold text-ink-800">{schemeName(scheme)}</p>
                      <p className="font-mono text-[9.5px] text-ink-400">{schemeId(scheme)}</p>
                    </div>
                    <Badge tone={output.final_decision === 'ELIGIBLE' ? 'success' : 'neutral'}>
                      {output.final_decision ? titleCase(output.final_decision) : 'Decision not returned'}
                    </Badge>
                  </div>
                  {rules.length ? (
                    <ul className="mt-2.5 space-y-1.5">
                      {rules.map((rule, index) => (
                        <li
                          key={`${rule.field || 'rule'}-${index}`}
                          className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-ink-100 bg-surface-tint/40 px-2.5 py-2"
                        >
                          <div className="min-w-0">
                            <p className="text-[11.5px] font-semibold text-ink-700">
                              {titleCase(rule.field || 'Rule')}
                            </p>
                            {rule.reason && (
                              <p className="text-[10.5px] leading-relaxed text-ink-500">{rule.reason}</p>
                            )}
                            {(rule.expected !== undefined || rule.actual !== undefined) && (
                              <p className="mt-0.5 font-mono text-[9.5px] text-ink-400">
                                expected={String(rule.expected ?? '—')} · actual={String(rule.actual ?? '—')}
                              </p>
                            )}
                          </div>
                          <Badge tone={RULE_TONE[rule.status] || 'neutral'}>
                            {rule.status || 'UNKNOWN'}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-[11.5px] text-ink-400">
                      The backend returned no structured rule matrix for this scheme.
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        ) : (
          <p className="text-[12px] text-ink-400">
            No scheme has been selected for evidence review yet.
          </p>
        )}
      </SystemPanel>

      <div className={cx('grid gap-3 sm:grid-cols-2')}>
        <div className="rounded-xl border border-ink-100 bg-white px-3.5 py-3">
          <p className="eyebrow">Run recorded</p>
          <p className="mt-1 text-[12px] text-ink-600">
            {eligibilityRun.updatedAt
              ? formatDate(eligibilityRun.updatedAt, { withTime: true })
              : 'Timestamp not reported'}
          </p>
        </div>
        <div className="rounded-xl border border-ink-100 bg-white px-3.5 py-3">
          <p className="eyebrow">Retrieved candidates</p>
          <p className="mt-1 text-[12px] text-ink-600">
            {eligibilityRun.schemes?.length || 0} scheme(s) accompanied this evaluation.
          </p>
        </div>
      </div>

      <RawPayload label="Raw eligibility payload" value={eligibilityRun} />

      <div className="flex justify-end">
        <Link
          to="/documents"
          className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-primary-700 hover:text-primary-800"
        >
          Continue to evidence <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
    </SystemShell>
  )
}
