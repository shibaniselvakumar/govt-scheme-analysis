import { FileText, AlertTriangle, UserCheck, Gauge } from 'lucide-react'

const EFFORT_STYLES = {
  low: 'bg-green-100 text-green-700',
  medium: 'bg-amber-100 text-amber-700',
  high: 'bg-red-100 text-red-700',
}

function ProgressBar({ label, value, caption }) {
  const known = typeof value === 'number' && Number.isFinite(value)
  const pct = known ? Math.round(Math.max(0, Math.min(1, value)) * 100) : null
  return (
    <div>
      <div className="flex justify-between text-xs text-gray-500 mb-1">
        <span>{label}</span>
        <span>{known ? `${pct}%` : 'Unknown'}</span>
      </div>
      <div className="h-2 w-full bg-gray-100 rounded-full overflow-hidden">
        {known && <div className="h-full bg-blue-500 rounded-full" style={{ width: `${pct}%` }} />}
      </div>
      {caption && <p className="text-[11px] text-gray-400 mt-1">{caption}</p>}
    </div>
  )
}

// Renders one scheme's `completion_ranking` entry in plain language.
// Renders nothing if `ranking` is missing (e.g. the ranking pipeline fell back to empty).
function SchemeReadinessSummary({ ranking }) {
  if (!ranking) return null
  const burden = ranking.burden || {}

  const missingMandatory = burden.missing_mandatory_document_names || []
  const missingOptional = burden.missing_optional_document_names || []
  const effort = burden.estimated_effort
  const effortStyle = EFFORT_STYLES[effort] || 'bg-gray-100 text-gray-600'

  return (
    <div className="mt-4 pt-4 border-t border-gray-100 space-y-3">
      <div className="grid grid-cols-2 gap-4">
        <ProgressBar label="Suitability match" value={ranking.normalized_suitability} />
        <ProgressBar
          label="Application readiness"
          value={ranking.readiness_score}
          caption="A guide to how much work is left — not a guarantee of approval."
        />
      </div>
      <p className="text-sm text-gray-700">
        Completion-aware score: <strong>{typeof ranking.extended_score === 'number' ? `${Math.round(ranking.extended_score * 100)}%` : 'Unknown'}</strong>
      </p>

      <div className="flex flex-wrap gap-2 text-xs">
        {effort && (
          <span className={`px-2 py-1 rounded-full font-medium capitalize ${effortStyle}`}>
            <Gauge className="inline w-3 h-3 mr-1" />
            {effort} effort
          </span>
        )}
        {typeof burden.remaining_steps === 'number' && (
          <span className="px-2 py-1 rounded-full bg-gray-100 text-gray-600 font-medium">
            {burden.remaining_steps} step(s) remaining
          </span>
        )}
        {burden.remaining_steps == null && (
          <span className="px-2 py-1 rounded-full bg-gray-100 text-gray-600 font-medium">
            Remaining steps unknown
          </span>
        )}
        {typeof burden.known_remaining_document_actions === 'number' && burden.known_remaining_document_actions > 0 && (
          <span className="px-2 py-1 rounded-full bg-amber-50 text-amber-700 font-medium">
            {burden.known_remaining_document_actions} missing document action(s)
          </span>
        )}
        {burden.registration_pending && (
          <span className="px-2 py-1 rounded-full bg-purple-100 text-purple-700 font-medium">
            <UserCheck className="inline w-3 h-3 mr-1" />
            Registration needed
          </span>
        )}
        {burden.external_action_required && (
          <span className="px-2 py-1 rounded-full bg-orange-100 text-orange-700 font-medium">
            <AlertTriangle className="inline w-3 h-3 mr-1" />
            Needs outside authority
          </span>
        )}
      </div>

      {missingMandatory.length > 0 && (
        <p className="text-sm text-gray-700 flex items-start gap-2">
          <FileText className="w-4 h-4 mt-0.5 text-red-500 shrink-0" />
          <span><strong>Still needed:</strong> {missingMandatory.join(', ')}</span>
        </p>
      )}
      {missingOptional.length > 0 && (
        <p className="text-xs text-gray-500 flex items-start gap-2">
          <FileText className="w-4 h-4 mt-0.5 text-gray-400 shrink-0" />
          <span>Optional: {missingOptional.join(', ')}</span>
        </p>
      )}
      {(burden.conditional_document_names || []).length > 0 && (
        <p className="text-xs text-amber-700">Conditional: {burden.conditional_document_names.join(', ')}</p>
      )}
      {(burden.unclassified_document_names || []).length > 0 && (
        <p className="text-xs text-gray-500">Unclear requirement status: {burden.unclassified_document_names.join(', ')}</p>
      )}
      {burden.requirements_status !== 'known' && (
        <p className="text-xs text-amber-700">Required document status is {burden.requirements_status || 'unknown'} for this scheme.</p>
      )}
      {burden.registration_status === 'unknown' && (
        <p className="text-xs text-gray-500">Registration requirement or completion status is unknown.</p>
      )}
      {ranking.data_quality?.conflicts === 'unknown' && (
        <p className="text-xs text-gray-500">Profile conflict status has not been verified.</p>
      )}
    </div>
  )
}

export default SchemeReadinessSummary
