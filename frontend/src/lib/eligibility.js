export function eligibilityStatus(scheme, eligibleSchemes = []) {
  const supplied = scheme?.component_scores?.eligibility?.status
  if (['eligible', 'ineligible', 'unknown'].includes(supplied)) return supplied
  const id = String(scheme?.scheme_id || scheme?._id || '')
  if (eligibleSchemes.some((item) => String(item?.scheme_id || item?._id || '') === id)) return 'eligible'
  const hasUnknownRule = Boolean(scheme?.unknown_fields?.length) ||
    (scheme?.per_rule_results || []).some((rule) => rule?.status === 'UNKNOWN') ||
    Object.values(scheme?.eligibility_matrix || {}).some((rule) => rule?.status === 'UNKNOWN')
  return hasUnknownRule ? 'unknown' : 'ineligible'
}
