import { Link } from 'react-router-dom'
import { ArrowRight, Database, Search, ShieldCheck, UserRound } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import Button from '../ui/Button'
import { Badge } from '../ui/Badge'
import { EmptyState } from '../ui/EmptyState'
import { cx } from '../../lib/cx'
import { formatCurrency, formatDate, formatNumber, titleCase } from '../../lib/format'
import { schemeId, schemeName } from '../../lib/workflow'
import {
  AgentRail,
  AuthorityNote,
  KeyValueList,
  RawPayload,
  Stat,
  SystemPanel,
  SystemShell,
  TraceList,
} from './SystemPrimitives'

const DECISION_TONE = {
  eligible: 'success',
  rejected: 'danger',
  unknown: 'warning',
}

export default function DiscoverSystemView() {
  const { userProfile, discovery, systemSnapshot } = useApp()
  const trace = systemSnapshot?.trace || []
  const topSchemes = discovery?.topSchemes || []
  const eligible = discovery?.eligibleSchemes || []
  const rejected = discovery?.rejectedSchemes || []
  const eligibleIds = new Set(eligible.map((item) => schemeId(item)))
  const rejectedIds = new Set(rejected.map((item) => schemeId(item)))
  const candidateStep = trace.find((step) => step.event === 'CANDIDATE_SPACE_REDUCED')
  const candidates = candidateStep?.details?.candidates_considered
  const query = discovery?.query || systemSnapshot?.metrics?.query || '—'

  if (!discovery && !systemSnapshot) {
    return (
      <SystemShell
        eyebrow="System view · Discovery"
        title="No retrieval response yet."
        description="The discovery pipeline reports its real trace after a scheme search. Until then, this view remains empty rather than displaying illustrative metrics."
        badges={<Badge tone="neutral">Not run</Badge>}
        aside={
          <SystemPanel eyebrow="Authority" title="Read-only trace">
            <AuthorityNote />
          </SystemPanel>
        }
      >
        <EmptyState
          icon={Search}
          title="Awaiting a scheme search"
          description="Run discovery to see the query construction, candidate reduction, retrieval, and reranking steps returned by the backend."
          action={
            <Link to="/relevant-schemes">
              <Button size="sm">
                Open discovery <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          }
        />
      </SystemShell>
    )
  }

  return (
    <SystemShell
      eyebrow="System view · Discovery"
      title="From intent to ranked schemes."
      description="The real retrieval trace and the ranked candidates returned for this query. Scores and counts are reported by the backend; nothing is estimated in the browser."
      badges={
        <>
          <Badge tone="info" dot>
            {systemSnapshot?.active_phase || 'Search'}
          </Badge>
          <Badge tone="ink">Backend trace</Badge>
        </>
      }
      aside={
        <>
          <SystemPanel eyebrow="Interaction" title={systemSnapshot?.interaction_id ? 'Retrieval recorded' : 'No interaction ID'}>
            <KeyValueList
              className="sm:grid-cols-1"
              items={[
                { label: 'Query', value: query },
                { label: 'Phase', value: systemSnapshot?.active_phase },
                { label: 'Active agent', value: systemSnapshot?.active_agent },
                {
                  label: 'Interaction ID',
                  value: systemSnapshot?.interaction_id,
                  mono: true,
                },
                {
                  label: 'Recorded at',
                  value: discovery?.updatedAt
                    ? formatDate(discovery.updatedAt, { withTime: true })
                    : '',
                },
              ]}
            />
          </SystemPanel>

          {userProfile && (
            <SystemPanel icon={UserRound} eyebrow="Query context" title="Profile used for retrieval">
              <KeyValueList
                className="sm:grid-cols-1"
                items={[
                  { label: 'Name', value: userProfile.name },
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

          <SystemPanel icon={ShieldCheck} eyebrow="Authority" title="Deterministic view">
            <AuthorityNote />
          </SystemPanel>
        </>
      }
    >
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Retrieved" value={topSchemes.length || systemSnapshot?.metrics?.schemes_found || 0} hint="Final top-K candidates" />
        <Stat
          label="Eligible"
          value={eligible.length}
          hint="Rule check passed"
          tone={eligible.length ? 'success' : 'default'}
        />
        <Stat
          label="Not eligible"
          value={rejected.length}
          hint="Rule check failed"
          tone={rejected.length ? 'danger' : 'default'}
        />
        <Stat
          label="Candidates considered"
          value={candidates !== undefined ? formatNumber(candidates) : '—'}
          hint="Before reranking, if reported"
        />
      </div>

      <SystemPanel
        icon={Search}
        eyebrow="Agent activity"
        title="Reported retrieval nodes"
        description="Only nodes that appear in the backend trace are listed."
      >
        <AgentRail trace={trace} activeAgent={systemSnapshot?.active_agent} />
      </SystemPanel>

      <SystemPanel
        icon={Database}
        eyebrow="Retrieval trace"
        title="Every reported step"
        description="Step order, node, latency, and the details returned with each event."
      >
        <TraceList trace={trace} />
      </SystemPanel>

      <SystemPanel
        icon={ShieldCheck}
        eyebrow="Ranked candidates"
        title="What the retriever returned"
        description="The decision shown next to each scheme is the backend's rule outcome for the current profile, not a client-side guess."
      >
        {topSchemes.length ? (
          <ul className="divide-y divide-ink-100 overflow-hidden rounded-xl border border-ink-100 bg-white">
            {topSchemes.map((scheme, index) => {
              const id = schemeId(scheme)
              const decision = eligibleIds.has(id)
                ? 'eligible'
                : rejectedIds.has(id)
                  ? 'rejected'
                  : 'unknown'
              return (
                <li key={id || index} className="flex flex-wrap items-start justify-between gap-3 px-3.5 py-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-ink-100 bg-surface-tint font-mono text-[9.5px] text-ink-500">
                      {scheme.rank ?? index + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[12.5px] font-semibold leading-snug text-ink-800">
                        {schemeName(scheme)}
                      </p>
                      <p className="mt-0.5 text-[10.5px] text-ink-400">
                        {scheme.category || 'Uncategorised'}
                        {Number.isFinite(Number(scheme.semantic_score)) && (
                          <> · semantic score {Number(scheme.semantic_score).toFixed(3)}</>
                        )}
                      </p>
                      <p className="font-mono text-[9.5px] text-ink-300">{id}</p>
                    </div>
                  </div>
                  <Badge tone={DECISION_TONE[decision]}>
                    {decision === 'eligible'
                      ? 'Eligible'
                      : decision === 'rejected'
                        ? 'Not eligible'
                        : 'Decision not returned'}
                  </Badge>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="text-[12px] text-ink-400">The response did not include ranked schemes.</p>
        )}
      </SystemPanel>

      {systemSnapshot && <RawPayload label="Raw retrieval payload" value={systemSnapshot} />}

      <div
        className={cx(
          'flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink-100 bg-white px-3.5 py-3',
        )}
      >
        <p className="text-[11.5px] text-ink-500">
          {eligible.length} scheme(s) can be taken forward to evidence review.
        </p>
        <Link
          to="/eligible-schemes"
          className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-primary-700 hover:text-primary-800"
        >
          Open eligibility <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
    </SystemShell>
  )
}
