import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Database,
  FileText,
  GitBranch,
  RefreshCw,
  Scale,
  ShieldCheck,
} from 'lucide-react'
import { useApp } from '../../context/AppContext'
import Button from '../ui/Button'
import { Badge } from '../ui/Badge'
import { EmptyState } from '../ui/EmptyState'
import {
  ComparisonList,
  DecisionRelevanceRow,
  EvidenceTimeline,
  ExtractedValueCard,
} from '../ui/Evidence'
import { formatDate, titleCase } from '../../lib/format'
import {
  ACTION_LABELS,
  WORKFLOW_STATUS,
  reconciliationSummary,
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

export default function DocumentsSystemView() {
  const { workflow, workflowId, selectedSchemes, eligibilityOutputs, activity } = useApp()

  if (!workflow) {
    return (
      <SystemShell
        eyebrow="System view · Evidence"
        title="No evidence workflow yet."
        description="Evidence telemetry appears after the workflow is created and documents are processed. This view never fabricates extraction, comparison, or validation results."
        badges={<Badge tone="neutral">Workflow not started</Badge>}
        aside={
          <SystemPanel eyebrow="Authority" title="Deterministic evidence">
            <AuthorityNote />
          </SystemPanel>
        }
      >
        <EmptyState
          icon={FileText}
          title="Awaiting an evidence workflow"
          description="Select eligible schemes and open the evidence workspace. Uploaded documents and their reconciliation results will be inspectable here."
          action={
            <Link to="/eligible-schemes">
              <Button size="sm">
                Choose schemes <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          }
        />
      </SystemShell>
    )
  }

  const summary = reconciliationSummary(workflow)
  const workflowMeta = WORKFLOW_STATUS[workflow.status] || {
    label: titleCase(workflow.status),
    tone: 'neutral',
  }
  const extracted = workflow.extracted_evidence || []
  const comparisons = workflow.reconciliation?.attributes || []
  const relevance = workflow.decision_relevance?.schemes || []
  const reevaluation = workflow.reevaluation
  const unresolved = reevaluation?.unresolved_schemes || []
  const evidenceEvents = workflow.evidence_history || []
  const evidenceActivity = activity.filter((event) => event.kind === 'evidence' || event.kind === 'workflow')

  const schemeItems = (workflow.scheme_ids || []).map((id) => {
    const fromSelection = (selectedSchemes || []).find((scheme) => schemeId(scheme) === String(id))
    const fromOutputs = eligibilityOutputs?.[String(id)]
    return (
      fromSelection || fromOutputs || {
        scheme_id: id,
        scheme_name: `Scheme ${id}`,
      }
    )
  })

  return (
    <SystemShell
      eyebrow="System view · Evidence"
      title="What the documents actually established."
      description="Extraction, reconciliation, decision relevance, and selective re-evaluation are reported here exactly as the backend returned them. Once an unresolved scheme is recorded, this view explains it without blocking the journey."
      badges={
        <>
          <Badge tone={workflowMeta.tone} dot>
            {workflowMeta.label}
          </Badge>
          <Badge tone="ink">Backend authority</Badge>
        </>
      }
      aside={
        <>
          <SystemPanel icon={GitBranch} eyebrow="Workflow" title="Identifiers and scope">
            <KeyValueList
              className="sm:grid-cols-1"
              items={[
                { label: 'Workflow ID', value: workflowId, mono: true },
                {
                  label: 'Updated',
                  value: workflow.updated_at
                    ? formatDate(workflow.updated_at, { withTime: true })
                    : '',
                },
                { label: 'Schemes', value: (workflow.scheme_ids || []).length },
                {
                  label: 'Action',
                  value:
                    ACTION_LABELS[workflow.action?.action] || workflow.action?.action || 'None pending',
                },
              ]}
            />
          </SystemPanel>

          <SystemPanel icon={FileText} eyebrow="Scheme scope" title="Schemes under review">
            {schemeItems.length ? (
              <ul className="space-y-1.5">
                {schemeItems.map((scheme) => (
                  <li
                    key={schemeId(scheme)}
                    className="rounded-lg border border-ink-100 bg-white px-2.5 py-2"
                  >
                    <p className="text-[11.5px] font-semibold leading-snug text-ink-700">
                      {schemeName(scheme)}
                    </p>
                    <p className="font-mono text-[9.5px] text-ink-400">{schemeId(scheme)}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[12px] text-ink-400">The workflow returned no scheme IDs.</p>
            )}
          </SystemPanel>

          <SystemPanel icon={ShieldCheck} eyebrow="Authority" title="No inferred evidence">
            <AuthorityNote>
              Document values keep their source, confidence, and period. The interface does not overwrite
              the profile, assume the document is correct, or resolve a conflict on its own.
            </AuthorityNote>
            <Link
              to="/system-ui"
              className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-primary-700 hover:text-primary-800"
            >
              Open consolidated trace <ArrowRight className="h-3 w-3" />
            </Link>
          </SystemPanel>
        </>
      }
    >
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Evidence events" value={evidenceEvents.length} hint="Recorded by workflow" />
        <Stat label="Extracted values" value={extracted.length} hint="Supported fields only" />
        <Stat label="Compared" value={summary.total || 0} hint={`${summary.conflicting || 0} conflict(s)`} />
        <Stat
          label="Unresolved schemes"
          value={unresolved.length}
          hint="Surfaced, never blocking"
          tone={unresolved.length ? 'warning' : 'success'}
        />
      </div>

      <SystemPanel icon={GitBranch} eyebrow="Workflow state" title={workflowMeta.label}>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={workflowMeta.tone} dot>
            {workflowMeta.label}
          </Badge>
          {workflow.action?.action && (
            <Badge tone="neutral">
              {ACTION_LABELS[workflow.action.action] || workflow.action.action}
            </Badge>
          )}
          <span className="font-mono text-[10px] text-ink-400">{workflowId}</span>
        </div>
        {workflow.action?.reason && (
          <p className="mt-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-amber-800">
            {workflow.action.reason}
          </p>
        )}
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <Stat label="Consistent" value={summary.consistent || 0} tone="success" />
          <Stat label="Minor difference" value={summary.benign || 0} tone="info" />
          <Stat label="Conflicts" value={summary.conflicting || 0} tone="danger" />
        </div>
      </SystemPanel>

      {extracted.length > 0 && (
        <SystemPanel
          icon={Database}
          eyebrow="Extraction"
          title="Values read from documents"
          description="Each value retains the parser source, confidence, unit, and financial period returned with it."
        >
          <div className="grid gap-2 sm:grid-cols-2">
            {extracted.map((observation, index) => (
              <ExtractedValueCard
                key={`${observation.attribute || 'value'}-${index}`}
                observation={observation}
              />
            ))}
          </div>
        </SystemPanel>
      )}

      <SystemPanel
        icon={Scale}
        eyebrow="Reconciliation"
        title="Profile and document values"
        description="The deterministic comparison step. Expand a row to see both sources and the reason for its status."
      >
        <ComparisonList
          attributes={comparisons}
          emptyLabel="No profile-to-document comparison has been performed yet."
        />
      </SystemPanel>

      {relevance.length > 0 && (
        <SystemPanel
          icon={ShieldCheck}
          eyebrow="Decision relevance"
          title="Whether a difference changes eligibility"
          description="Each affected scheme is assessed by the backend, not by the browser."
        >
          <div className="grid gap-2 sm:grid-cols-2">
            {relevance.map((item) => (
              <DecisionRelevanceRow key={item.scheme_id} item={item} />
            ))}
          </div>
        </SystemPanel>
      )}

      {reevaluation && (
        <SystemPanel
          icon={RefreshCw}
          eyebrow="Selective re-evaluation"
          title="Only affected schemes were rechecked"
          description="The workflow does not restart the whole pipeline when a clarification is confirmed."
        >
          <div className="grid gap-2 sm:grid-cols-3">
            <Stat label="Eligible" value={reevaluation.eligible_schemes?.length || 0} tone="success" />
            <Stat label="Not eligible" value={reevaluation.rejected_schemes?.length || 0} tone="danger" />
            <Stat label="Unresolved" value={unresolved.length} tone="warning" />
          </div>
          {(workflow.reevaluated_scheme_ids || []).length > 0 && (
            <p className="mt-2.5 font-mono text-[10px] text-ink-400">
              re-evaluated: {workflow.reevaluated_scheme_ids.join(', ')}
            </p>
          )}
          {unresolved.length > 0 && (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5">
              <p className="text-[11.5px] font-semibold text-amber-800">
                Unresolved schemes remain visible in the citizen journey.
              </p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-amber-700">
                {unresolved
                  .map((item) => item.scheme_name || item.scheme_id)
                  .filter(Boolean)
                  .join(' · ') || 'The backend returned unresolved entries without scheme names.'}
              </p>
            </div>
          )}
        </SystemPanel>
      )}

      <SystemPanel
        icon={FileText}
        eyebrow="Evidence history"
        title="What the workflow recorded"
        description="The latest recorded events, in reverse order."
      >
        <EvidenceTimeline events={evidenceEvents} limit={10} />
      </SystemPanel>

      {evidenceActivity.length > 0 && (
        <SystemPanel
          icon={GitBranch}
          eyebrow="Client-confirmed events"
          title="Events emitted after backend responses"
        >
          <ol className="space-y-2.5">
            {evidenceActivity.slice(0, 10).map((event) => (
              <li key={event.id} className="flex items-start gap-2.5">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-500" />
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
        </SystemPanel>
      )}

      <RawPayload label="Raw evidence workflow" value={workflow} />
    </SystemShell>
  )
}
