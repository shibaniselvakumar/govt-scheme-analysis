import { titleCase } from './format'

export const WORKFLOW_STATUS = {
  ready: { label: 'Evidence checked', tone: 'info' },
  awaiting_input: { label: 'Waiting for your input', tone: 'warning' },
  escalated: { label: 'Needs confirmation', tone: 'warning' },
  complete: { label: 'Eligibility resolved', tone: 'success' },
}

export const ACTION_LABELS = {
  continue: 'Continue',
  request_clarification: 'Clarification requested',
  request_missing_information: 'Missing information requested',
  escalate: 'Additional confirmation needed',
}

export const ACTION_COPY = {
  continue: {
    title: 'Your evidence is consistent',
    description:
      'The submitted documents agree with your profile closely enough for the affected schemes to be re-evaluated.',
  },
  request_clarification: {
    title: 'We need one clarification',
    description:
      'A document value differs from your profile. Confirm the correct value so eligibility can be checked safely.',
  },
  request_missing_information: {
    title: 'Some required information is missing',
    description:
      'A required value could not be read from the submitted evidence. Add the missing detail to continue.',
  },
  escalate: {
    title: 'Some values still need confirmation',
    description:
      'The backend keeps this value visible but does not stop the journey. Schemes it cannot fully verify are marked as unresolved instead of sending you to a reviewer.',
  },
}

export const RELEVANCE_LABELS = {
  relevant: {
    label: 'Changes eligibility',
    tone: 'danger',
    description: 'The profile and document values produce different eligibility decisions.',
  },
  indeterminate: {
    label: 'Cannot be determined',
    tone: 'warning',
    description: 'Eligibility impact could not be determined from the available rules.',
  },
  unavailable: {
    label: 'Rules unavailable',
    tone: 'warning',
    description: 'No usable structured eligibility rules are available for this scheme.',
  },
  not_relevant: {
    label: 'No eligibility impact',
    tone: 'neutral',
    description: 'The difference does not change the evaluated eligibility decision.',
  },
}

export const RECONCILIATION_STATUS = {
  consistent: { label: 'Agree', tone: 'success', icon: 'check' },
  benign: { label: 'Minor difference', tone: 'info', icon: 'approx' },
  conflicting: { label: 'Conflict', tone: 'danger', icon: 'alert' },
  missing: { label: 'Missing', tone: 'warning', icon: 'minus' },
  not_comparable: { label: 'Not comparable', tone: 'warning', icon: 'minus' },
}

export const EVENT_LABELS = {
  profile_snapshot: 'Eligibility profile captured',
  document_observation: 'Document analysed',
  document_upload: 'Document uploaded',
  reconciliation_outcome: 'Evidence compared',
  clarification_submission: 'Clarification recorded as evidence',
  selective_reevaluation: 'Affected schemes re-evaluated',
  workflow_continuation: 'Linked workflow started',
}

export const SOURCE_LABELS = {
  citizen_profile: 'Your profile',
  document_ocr: 'Document OCR',
  document_upload: 'Uploaded document',
  citizen_clarification: 'Your clarification',
  deterministic_reconciliation: 'Evidence comparison',
  existing_eligibility_agent: 'Eligibility engine',
  resolved_prior_workflow: 'Previous workflow',
}

export const screenForWorkflow = (workflow) => {
  const action = workflow?.action?.action
  if (action === 'escalate') {
    // Legacy persisted workflows may still carry the old escalation action.
    // They are treated as a clarification when attributes are available and
    // otherwise continue straight to the existing re-evaluation result.
    if ((workflow?.action?.attributes || []).length) return 'clarification'
    return workflow?.reevaluation ? 'eligibility' : 'documents'
  }
  if (['request_clarification', 'request_missing_information'].includes(action)) {
    return 'clarification'
  }
  if (workflow?.reevaluation) return 'eligibility'
  return 'documents'
}

export const reconciliationStatus = (item) => {
  if (!item) return 'missing'
  if (item.status === 'missing' && item.document_evidence) return 'not_comparable'
  return item.status || 'missing'
}

export const reconciliationSummary = (workflow) => {
  const attributes = workflow?.reconciliation?.attributes || []
  return attributes.reduce(
    (acc, item) => {
      const status = reconciliationStatus(item)
      acc[status] = (acc[status] || 0) + 1
      acc.total += 1
      return acc
    },
    { total: 0 },
  )
}

export const hasDocumentEvidence = (workflow) =>
  (workflow?.extracted_evidence || []).length > 0

export const unresolvedSchemes = (workflow) =>
  workflow?.reevaluation?.unresolved_schemes || []

export const documentEvents = (workflow) =>
  (workflow?.evidence_history || []).filter(
    (event) => event.kind === 'document_observation' || event.kind === 'document_upload',
  )

export const describeEvent = (event) => {
  if (!event) return { title: 'Workflow event', detail: '' }
  if (event.kind && EVENT_LABELS[event.kind]) {
    const detailParts = []
    if (event.kind === 'document_observation') {
      if (event.document_type) detailParts.push(titleCase(event.document_type))
      if (event.validation?.status) detailParts.push(event.validation.status)
      if (event.extracted_values?.length) {
        detailParts.push(`${event.extracted_values.length} value(s) extracted`)
      } else {
        detailParts.push('No supported values extracted')
      }
    }
    if (event.kind === 'clarification_submission') {
      const accepted = event.accepted_values || []
      detailParts.push(
        accepted.length
          ? accepted.map((item) => titleCase(item.attribute)).join(', ')
          : 'Recorded',
      )
    }
    if (event.kind === 'selective_reevaluation') {
      const result = event.payload?.result || {}
      detailParts.push(
        `${result.eligible_schemes?.length || 0} eligible · ${
          result.rejected_schemes?.length || 0
        } not eligible`,
      )
    }
    if (event.kind === 'reconciliation_outcome') {
      const attributes = event.payload?.reconciliation?.attributes || []
      detailParts.push(`${attributes.length} attribute(s) compared`)
    }
    if (event.kind === 'profile_snapshot') {
      detailParts.push('Original values retained')
    }
    return {
      title: EVENT_LABELS[event.kind],
      detail: detailParts.filter(Boolean).join(' · '),
    }
  }
  if (event.attribute) {
    const source = event.source?.kind
    return {
      title: `Extracted ${titleCase(event.attribute)}`,
      detail: [
        event.original_value !== undefined ? String(event.original_value) : '',
        source ? SOURCE_LABELS[source] || titleCase(source) : '',
      ]
        .filter(Boolean)
        .join(' · '),
    }
  }
  return { title: 'Workflow event', detail: '' }
}

export const buildActivityFromWorkflow = (workflow) => {
  if (!workflow?.evidence_history?.length) return []
  return [...workflow.evidence_history]
    .reverse()
    .slice(0, 8)
    .map((event, index) => {
      const described = describeEvent(event)
      return {
        kind: 'workflow',
        eventKind: event.kind || (event.attribute ? 'extracted_evidence' : 'workflow'),
        title: described.title,
        detail: described.detail,
        timestamp: event.timestamp,
        status:
          event.kind === 'reconciliation_outcome'
            ? 'complete'
            : event.kind === 'clarification_submission'
              ? 'recorded'
              : 'complete',
        id: `${event.timestamp || 'event'}-${index}-${event.kind || event.attribute || 'x'}`,
      }
    })
}

export const schemeId = (scheme) => String(scheme?.scheme_id || scheme?._id || '')

export const schemeName = (scheme) =>
  scheme?.scheme_name || scheme?.name || `Scheme ${schemeId(scheme)}`

export const eligibilityReason = (scheme) => {
  if (scheme?.reason) return scheme.reason
  const failed = (scheme?.per_rule_results || []).filter((rule) =>
    ['FAIL', 'UNKNOWN'].includes(rule.status),
  )
  if (failed.length) {
    return failed
      .map((rule) => `${titleCase(rule.field || 'rule')}: ${rule.reason || rule.status}`)
      .join('; ')
  }
  const failedMatrix = Object.entries(scheme?.eligibility_matrix || {}).filter(
    ([, value]) => value?.status === 'FAIL',
  )
  if (failedMatrix.length) {
    return failedMatrix
      .map(([key, value]) => `${titleCase(key)}: ${value.reason || 'Did not pass'}`)
      .join('; ')
  }
  return ''
}

export const passedRules = (scheme) => {
  const rules = scheme?.per_rule_results || []
  if (rules.length) return rules.filter((rule) => rule.status === 'PASS')
  return Object.entries(scheme?.eligibility_matrix || {})
    .filter(([, value]) => value?.status === 'PASS')
    .map(([field, value]) => ({ field, reason: value.reason, status: 'PASS' }))
}
