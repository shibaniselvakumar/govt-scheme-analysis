import { ListChecks, ArrowRight } from 'lucide-react'

const ACTION_LABELS = {
  obtain_mandatory_document: 'Obtain a document',
  upload_optional_document: 'Upload optional document',
  complete_registration: 'Complete registration',
  resolve_conflict: 'Resolve a conflict',
  submit_application: 'Submit application',
}

// Renders the backend's already-prioritized `readiness_recommendations` list.
// `schemesById` maps scheme_id -> scheme_name, used to resolve the (possibly
// comma-joined, cross-scheme) rec.scheme_id into readable names.
function ReadinessRecommendations({ recommendations = [], schemesById = {} }) {
  // Backend already dedupes by description; this is a defensive client-side safety net.
  const deduped = Array.from(new Map(recommendations.map((r) => [r.description, r])).values())

  if (!deduped.length) {
    return (
      <div className="bg-white rounded-2xl border border-gray-200 p-6 text-center text-gray-500">
        No further action needed right now — you're ready to apply.
      </div>
    )
  }

  const total = deduped.length

  return (
    <div className="bg-white rounded-2xl border border-gray-200 p-6 space-y-4">
      <h3 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
        <ListChecks className="w-5 h-5 text-blue-600" />
        Recommended Next Steps
      </h3>

      <ol className="space-y-3">
        {deduped.map((rec, index) => {
          const relatedSchemeNames = (rec.scheme_id || '')
            .split(',')
            .map((id) => schemesById[id] || id)
            .filter(Boolean)
          const priority =
            index < Math.ceil(total / 3) ? 'High' : index < Math.ceil((2 * total) / 3) ? 'Medium' : 'Low'
          const priorityStyle =
            priority === 'High'
              ? 'bg-red-100 text-red-700'
              : priority === 'Medium'
              ? 'bg-amber-100 text-amber-700'
              : 'bg-gray-100 text-gray-600'

          return (
            <li
              key={`${rec.description}-${index}`}
              className="flex gap-3 items-start border-b last:border-b-0 border-gray-100 pb-3 last:pb-0"
            >
              <span className="mt-0.5 w-6 h-6 shrink-0 rounded-full bg-blue-50 text-blue-700 text-xs font-bold flex items-center justify-center">
                {index + 1}
              </span>
              <div className="flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium text-gray-900">{rec.description}</p>
                  <span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${priorityStyle}`}>
                    {priority} priority
                  </span>
                </div>
                <p className="text-xs text-gray-500 mt-1">
                  {ACTION_LABELS[rec.action_type] || rec.action_type}
                  {relatedSchemeNames.length > 0 && <> · Relevant to: {relatedSchemeNames.join(', ')}</>}
                  {(rec.schemes_affected || 0) > 1 && <> · Helps {rec.schemes_affected} schemes</>}
                </p>
              </div>
              <ArrowRight className="w-4 h-4 text-gray-300 mt-1 shrink-0" />
            </li>
          )
        })}
      </ol>
    </div>
  )
}

export default ReadinessRecommendations
