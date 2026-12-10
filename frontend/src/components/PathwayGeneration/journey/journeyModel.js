import { titleCase } from '../../../lib/format'
import { reconciliationSummary, schemeId, schemeName } from '../../../lib/workflow'

/**
 * The journey is a presentation layer over the existing guidance response,
 * eligibility result and evidence workflow. It never invents a stage, a
 * document, a fee or a completion state: every status below is derived from
 * data the backend already returned.
 */

export const DESTINATION_META = [
  {
    id: 'start',
    title: 'Your Starting Point',
    shortTitle: 'Starting Point',
    description:
      'The scheme you are taking forward, what it offers, and who the scheme record says it is for.',
    icon: 'compass',
  },
  {
    id: 'eligibility',
    title: 'Eligibility Checkpoint',
    shortTitle: 'Eligibility',
    description:
      'Why the scheme matched your profile, which conditions passed, and anything the eligibility engine could not confirm.',
    icon: 'scale',
  },
  {
    id: 'documents',
    title: 'Document Centre',
    shortTitle: 'Documents',
    description:
      'The documents this scheme asks for, what the workflow has verified, and what still needs action.',
    icon: 'files',
  },
  {
    id: 'workshop',
    title: 'Application Workshop',
    shortTitle: 'Workshop',
    description:
      'What to prepare before applying and how the scheme’s published application procedure works.',
    icon: 'clipboard',
  },
  {
    id: 'submission',
    title: 'Submission Destination',
    shortTitle: 'Submission',
    description:
      'How to submit through the official channel, what to keep, and what the scheme says happens afterwards.',
    icon: 'send',
  },
]

export const DESTINATION_META_BY_ID = Object.fromEntries(
  DESTINATION_META.map((item) => [item.id, item]),
)

export const STATE_META = {
  completed: { label: 'Completed', tone: 'success' },
  current: { label: 'Next stop', tone: 'primary' },
  upcoming: { label: 'Upcoming', tone: 'neutral' },
  attention: { label: 'Needs attention', tone: 'warning' },
  blocked: { label: 'Blocked', tone: 'danger' },
  unavailable: { label: 'Not available', tone: 'neutral' },
  verified: { label: 'Verified', tone: 'success' },
  invalid: { label: 'Needs attention', tone: 'danger' },
  review: { label: 'Needs review', tone: 'warning' },
  missing: { label: 'Required — not resolved', tone: 'warning' },
  uploaded: { label: 'Uploaded — not validated', tone: 'info' },
  not_seen: { label: 'No upload recorded', tone: 'neutral' },
}

const DOC_ALIASES = [
  { key: 'aadhaar', tokens: ['aadhaar', 'aadhar', 'unique identification'] },
  { key: 'income', tokens: ['income certificate', 'income proof', 'proof of income'] },
  { key: 'ration', tokens: ['ration card', 'ration'] },
  { key: 'caste', tokens: ['caste certificate', 'community certificate', 'caste'] },
  {
    key: 'residence',
    tokens: ['residence certificate', 'residence proof', 'resident proof', 'domicile', 'nativity', 'address proof'],
  },
  { key: 'birth', tokens: ['birth certificate', 'age proof', 'proof of age'] },
  { key: 'bank', tokens: ['bank passbook', 'bank account', 'bank statement', 'passbook'] },
  { key: 'pan', tokens: ['pan card', 'permanent account number'] },
  { key: 'voter', tokens: ['voter', 'electoral'] },
  { key: 'death', tokens: ['death certificate'] },
  { key: 'disability', tokens: ['disability certificate', 'medical board'] },
  {
    key: 'land',
    tokens: ['land ownership', 'land document', 'land record', 'lease deed', 'registered land', 'property document'],
  },
  { key: 'marriage', tokens: ['marriage certificate', 'marriage proof'] },
  { key: 'declaration', tokens: ['self declaration', 'affidavit', 'undertaking', 'declaration'] },
  { key: 'loan', tokens: ['loan sanction', 'sanction letter'] },
  { key: 'project', tokens: ['project report', 'project proposal'] },
  { key: 'noc', tokens: ['no objection', 'noc'] },
  {
    key: 'registration',
    tokens: ['udyam', 'uam', 'entrepreneurs memorandum', 'registration certificate', 'labour card', 'worker registration'],
  },
  {
    key: 'education',
    tokens: ['marksheet', 'mark sheet', 'educational certificate', 'academic record', 'bonafide', 'school certificate'],
  },
  { key: 'photo', tokens: ['photograph', 'photo'] },
]

const DOC_STOPWORDS = new Set([
  'a',
  'an',
  'and',
  'of',
  'or',
  'the',
  'for',
  'with',
  'copy',
  'copies',
  'self',
  'attested',
  'photocopy',
  'original',
  'valid',
  'recent',
  'if',
  'applicable',
  'size',
  'cm',
  'mm',
  'passport',
  'required',
  'document',
  'documents',
  'proof',
  'certificate',
])

const normalizeText = (value) =>
  String(value || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

const tokenSet = (value) =>
  new Set(
    normalizeText(value)
      .split(' ')
      .filter((token) => token.length > 1 && !DOC_STOPWORDS.has(token)),
  )

export function canonicalDocumentKey(value) {
  const normalized = normalizeText(value)
  if (!normalized) return ''
  for (const alias of DOC_ALIASES) {
    if (alias.tokens.some((token) => normalized.includes(token))) return alias.key
  }
  return [...tokenSet(value)].slice(0, 3).join(' ')
}

export function documentMatches(a, b) {
  const na = normalizeText(a)
  const nb = normalizeText(b)
  if (!na || !nb) return false
  const ca = canonicalDocumentKey(a)
  const cb = canonicalDocumentKey(b)
  if (ca && cb && (ca === cb || ca.includes(cb) || cb.includes(ca))) return true
  if (na === nb || na.includes(nb) || nb.includes(na)) return true
  const ta = tokenSet(a)
  const tb = tokenSet(b)
  const shared = [...ta].filter((token) => tb.has(token))
  return shared.length >= 2 || (shared.length === 1 && shared[0].length >= 6)
}

function splitTopLevel(text, delimiters) {
  const parts = []
  let current = ''
  let depth = 0
  for (const char of String(text || '')) {
    if (char === '(' || char === '[') depth += 1
    if (char === ')' || char === ']') depth = Math.max(0, depth - 1)
    if (depth === 0 && delimiters.includes(char)) {
      if (current.trim()) parts.push(current)
      current = ''
      continue
    }
    current += char
  }
  if (current.trim()) parts.push(current)
  return parts
}

const dedupe = (values) => {
  const seen = new Set()
  return values.filter((value) => {
    const key = value.toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function splitRequiredDocuments(text) {
  const raw = String(text || '').trim()
  if (!raw || /^(none|not applicable|n\/a|no documents)/i.test(raw)) return []
  const parts = splitTopLevel(raw, [',', ';', '\n', '•'])
  const names = []
  const seen = new Set()
  parts.forEach((part) => {
    const cleaned = part
      .replace(/^[\s\-*•]+/, '')
      .replace(/^(and|&)\s+/i, '')
      .replace(/\s+/g, ' ')
      .trim()
    if (cleaned.length < 3) return
    if (/^(documents? required|required documents?)$/i.test(cleaned)) return
    const key = canonicalDocumentKey(cleaned) || cleaned.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    names.push(cleaned)
  })
  return names
}

export function parseMissingEntry(entry) {
  if (typeof entry === 'string') {
    const index = entry.indexOf(': ')
    if (index > 0) {
      return { name: entry.slice(0, index).trim(), instruction: entry.slice(index + 2).trim() }
    }
    return { name: entry.trim(), instruction: '' }
  }
  if (entry && typeof entry === 'object') {
    const name = entry.name || entry.document || entry.document_type || entry.description || ''
    const instruction = entry.instructions || entry.instruction || entry.guidance || entry.detail || ''
    return { name: String(name), instruction: String(instruction) }
  }
  return { name: '', instruction: '' }
}

export function splitSentences(text, limit = 40) {
  const raw = String(text || '').trim()
  if (!raw) return []
  const parts = raw
    .split(/\r?\n+/)
    .flatMap((line) => line.split(/(?<=[.!?])\s+(?=[A-Z0-9])/))
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
  return parts.slice(0, limit)
}

export function splitIntoSteps(text) {
  const raw = String(text || '').trim()
  if (!raw) return []
  let steps
  if (/(?:^|\s)(?:step|stage)\s*\d+/i.test(raw)) {
    steps = raw.split(/(?:^|\s)(?:step|stage)\s*\d+\s*[:.)-]?\s*/i)
  } else if (/\r?\n/.test(raw)) {
    steps = raw.split(/\r?\n+/)
  } else if (/\b\d+[.)]\s+/.test(raw)) {
    steps = raw.split(/(?=\b\d+[.)]\s+)/)
  } else {
    steps = raw.split(/(?<=[.!?])\s+(?=[A-Z0-9])/)
  }
  return dedupe(
    steps
      .map((step) =>
        step
          .replace(/^[\s\-*•]+/, '')
          .replace(/^\d+[.)]\s*/, '')
          .replace(/\s+/g, ' ')
          .trim(),
      )
      .filter((step) => step.length > 2),
  )
}

export function extractSupportNotes(text) {
  return splitSentences(text, 80)
    .filter((sentence) =>
      /(track|status|grievance|complaint|acknowledg|helpline|contact|receipt|verify|verification)/i.test(
        sentence,
      ),
    )
    .slice(0, 6)
}

function normalizeRule(rule) {
  return {
    field: titleCase(rule?.field || rule?.attribute || 'condition'),
    status: String(rule?.status || 'UNKNOWN').toUpperCase(),
    reason: String(rule?.reason || '').trim(),
    citizenValue:
      rule?.citizen_value ?? rule?.profile_value ?? rule?.user_value ?? rule?.citizenValue ?? '',
    requiredValue: rule?.rule_value ?? rule?.value ?? rule?.requiredValue ?? '',
  }
}

function collectRules(eligibility, scheme) {
  const source = eligibility && Object.keys(eligibility).length ? eligibility : scheme || {}
  const perRule = Array.isArray(source.per_rule_results) ? source.per_rule_results : []
  if (perRule.length) return perRule.map(normalizeRule)
  const matrix = source.eligibility_matrix
  if (matrix && typeof matrix === 'object' && !Array.isArray(matrix)) {
    return Object.entries(matrix).map(([field, info]) => normalizeRule({ field, ...(info || {}) }))
  }
  return []
}

const findById = (list, id) =>
  (Array.isArray(list) ? list : []).find(
    (item) => String(item?.scheme_id || item?._id) === String(id),
  ) || null

function inferDecision(id, eligibility, scheme, workflow) {
  const direct = String(eligibility?.final_decision || scheme?.final_decision || '').toUpperCase()
  if (direct) return direct
  if (findById(workflow?.reevaluation?.eligible_schemes, id)) return 'ELIGIBLE'
  if (findById(workflow?.reevaluation?.rejected_schemes, id)) return 'REJECTED'
  if (findById(workflow?.reevaluation?.unresolved_schemes, id)) return 'UNKNOWN'
  return ''
}

function buildEligibility({ eligibility, scheme, workflow, id }) {
  const source = eligibility && Object.keys(eligibility).length ? eligibility : scheme || {}
  const rules = collectRules(source)
  const decision = inferDecision(id, eligibility, scheme, workflow)
  const unresolvedEntry = findById(workflow?.reevaluation?.unresolved_schemes, id)
  const rejected = Boolean(
    decision === 'REJECTED' || findById(workflow?.reevaluation?.rejected_schemes, id),
  )
  const passed = rules.filter((rule) => rule.status === 'PASS')
  const failed = rules.filter((rule) => rule.status === 'FAIL')
  const unknown = rules.filter((rule) => rule.status !== 'PASS' && rule.status !== 'FAIL')
  const confirmed = decision === 'ELIGIBLE' && !unresolvedEntry && unknown.length === 0
  const unresolved = Boolean(unresolvedEntry) || decision === 'UNKNOWN' || unknown.length > 0
  return {
    decision,
    rejected,
    confirmed,
    unresolved,
    unresolvedEntry,
    rules,
    passed,
    failed,
    unknown,
    available: rules.length > 0 || Boolean(decision),
    sourceLabel: rules.length
      ? source.per_rule_results
        ? 'Structured rule results'
        : 'Eligibility matrix'
      : 'No rule-level detail returned',
    reason: String(source.reason || '').trim(),
  }
}

const isPassingObservation = (observation) => {
  const status = String(observation?.validation?.status || '').toLowerCase()
  return ['pass', 'valid', 'verified'].includes(status)
}

function makeDocumentItem({
  name,
  missingEntry,
  observation,
  issue,
  requiredByScheme,
  extra = false,
}) {
  let state = 'not_seen'
  if (issue) {
    state = 'review'
  } else if (observation) {
    const status = String(observation?.validation?.status || '').toLowerCase()
    if (!status) state = 'uploaded'
    else state = isPassingObservation(observation) ? 'verified' : 'invalid'
  } else if (missingEntry) {
    state = 'missing'
  }

  const extracted = (observation?.extracted_values || []).slice(0, 6).map((value) => ({
    attribute: titleCase(value?.attribute || 'value'),
    value: value?.normalized_value ?? value?.original_value ?? '',
  }))

  return {
    name: name || 'Required document',
    state,
    label: STATE_META[state]?.label || 'Document',
    tone: STATE_META[state]?.tone || 'neutral',
    instruction: missingEntry?.instruction || '',
    reason: String(issue?.reason || observation?.validation?.reason || '').trim(),
    mandatory: Boolean(missingEntry),
    requiredByScheme: Boolean(requiredByScheme),
    extra: Boolean(extra),
    extracted,
    documentType: observation?.document_type || '',
  }
}

export function buildDocuments({ plan, scheme, workflow }) {
  const missingEntries = (plan?.guidance?.missing_documents || [])
    .map(parseMissingEntry)
    .filter((entry) => entry.name)
  const requiredNames = splitRequiredDocuments(scheme?.documents_required_text)
  const observations = (workflow?.evidence_history || []).filter(
    (event) => event?.kind === 'document_observation',
  )
  const attributes = workflow?.reconciliation?.attributes || []
  const items = []
  const usedMissing = new Set()
  const usedObservations = new Set()

  const issueFor = (name) =>
    attributes.find((attribute) => {
      if (!attribute?.document_evidence) return false
      if (!['conflicting', 'missing', 'not_comparable'].includes(attribute.status)) return false
      const documentType = attribute.document_evidence?.source?.document_type
      return documentType ? documentMatches(documentType, name) : false
    }) || null

  const observationFor = (name) => {
    for (let index = 0; index < observations.length; index += 1) {
      if (usedObservations.has(index)) continue
      if (documentMatches(observations[index].document_type, name)) {
        return { observation: observations[index], index }
      }
    }
    return { observation: null, index: -1 }
  }

  requiredNames.forEach((name) => {
    let missingIndex = -1
    for (let index = 0; index < missingEntries.length; index += 1) {
      if (!usedMissing.has(index) && documentMatches(missingEntries[index].name, name)) {
        missingIndex = index
        break
      }
    }
    if (missingIndex >= 0) usedMissing.add(missingIndex)
    const { observation, index } = observationFor(name)
    if (index >= 0) usedObservations.add(index)
    items.push(
      makeDocumentItem({
        name,
        missingEntry: missingIndex >= 0 ? missingEntries[missingIndex] : null,
        observation,
        issue: issueFor(name),
        requiredByScheme: true,
      }),
    )
  })

  missingEntries.forEach((entry, index) => {
    if (usedMissing.has(index)) return
    items.push(
      makeDocumentItem({
        name: entry.name,
        missingEntry: entry,
        observation: null,
        issue: issueFor(entry.name),
        requiredByScheme: false,
      }),
    )
  })

  observations.forEach((observation, index) => {
    if (usedObservations.has(index)) return
    if (!observation.document_type) return
    items.push(
      makeDocumentItem({
        name: titleCase(observation.document_type),
        missingEntry: null,
        observation,
        issue: issueFor(observation.document_type),
        requiredByScheme: false,
        extra: true,
      }),
    )
  })

  const counts = items.reduce(
    (accumulator, item) => {
      accumulator[item.state] = (accumulator[item.state] || 0) + 1
      accumulator.total += 1
      return accumulator
    },
    { total: 0 },
  )

  return {
    items,
    counts,
    available: items.length > 0,
    missingCount: missingEntries.length,
    conflictCount: attributes.filter((attribute) => attribute.status === 'conflicting').length,
  }
}

export function normalizePlan(item) {
  const guidance = item?.guidance || {}
  return {
    ...item,
    scheme_id: item?.scheme_id || item?._id || '',
    scheme_name: item?.scheme_name || 'Unnamed scheme',
    guidance: {
      pre_application: Array.isArray(guidance.pre_application) ? guidance.pre_application : [],
      application_steps: Array.isArray(guidance.application_steps)
        ? guidance.application_steps
        : [],
      missing_documents: Array.isArray(guidance.missing_documents)
        ? guidance.missing_documents
        : [],
      post_application: Array.isArray(guidance.post_application) ? guidance.post_application : [],
    },
  }
}

export const planStepCount = (plan) =>
  plan?.guidance
    ? plan.guidance.pre_application.length +
      plan.guidance.application_steps.length +
      plan.guidance.missing_documents.length +
      plan.guidance.post_application.length
    : 0

export function buildJourney({ plan, scheme, eligibility, workflow }) {
  const id = String(plan?.scheme_id || schemeId(scheme) || '')
  const eligibilityState = buildEligibility({ eligibility, scheme, workflow, id })
  const documents = buildDocuments({ plan, scheme, workflow })
  const reconciliation = reconciliationSummary(workflow)
  const action = workflow?.action?.action || ''
  const needsClarification =
    workflow?.status === 'awaiting_input' ||
    ['request_clarification', 'request_missing_information'].includes(action)
  const actionSchemes = (workflow?.action?.scheme_ids || []).map(String)
  const clarificationApplies =
    needsClarification && (!actionSchemes.length || actionSchemes.includes(id))
  const relevance =
    (workflow?.decision_relevance?.schemes || []).find(
      (item) => String(item?.scheme_id) === id,
    ) || null
  const relevanceNeedsReview =
    Boolean(relevance?.review_required) &&
    !['not_relevant', 'unavailable'].includes(relevance?.assessment)

  const blocked = eligibilityState.rejected
  const eligibilityAttention =
    !blocked &&
    (eligibilityState.unresolved || clarificationApplies || relevanceNeedsReview)
  const blockingItems = documents.items.filter(
    (item) =>
      (item.requiredByScheme || item.mandatory) &&
      ['missing', 'review', 'invalid'].includes(item.state),
  )
  const documentAttention =
    !blocked &&
    (documents.missingCount > 0 ||
      clarificationApplies ||
      blockingItems.length > 0 ||
      relevanceNeedsReview)
  const prerequisitesSatisfied = !blocked && !eligibilityAttention && !documentAttention

  // The earliest unresolved stop wins, so the route never jumps past a
  // checkpoint the backend has not settled yet.
  let currentDestinationId = 'workshop'
  if (blocked) currentDestinationId = 'eligibility'
  else if (eligibilityAttention) currentDestinationId = 'eligibility'
  else if (documentAttention) currentDestinationId = 'documents'

  // A stop with no backend detail is "unavailable", never "completed": the
  // interface must not claim a check that never happened.
  const eligibilityStateValue = blocked
    ? 'blocked'
    : !eligibilityState.available
      ? 'unavailable'
      : eligibilityAttention
        ? 'attention'
        : 'completed'
  const documentsStateValue = blocked
    ? 'blocked'
    : !documents.available
      ? 'unavailable'
      : documentAttention
        ? 'attention'
        : 'completed'

  const destinationStates = {
    start: 'completed',
    eligibility: eligibilityStateValue,
    documents: documentsStateValue,
    workshop: blocked ? 'blocked' : prerequisitesSatisfied ? 'current' : 'upcoming',
    submission: blocked ? 'blocked' : 'upcoming',
  }

  const mandatoryLabel =
    documents.missingCount === 1 ? 'document still needs action' : 'documents still need action'
  const destinationReasons = {
    start: 'This scheme is selected and its guidance has been generated from the current workflow.',
    eligibility: blocked
      ? 'A required condition is not met on the current profile.'
      : !eligibilityState.available
        ? 'The backend did not return rule-level detail for this scheme, so no condition is marked as cleared here.'
        : eligibilityAttention
          ? 'One or more eligibility values still need confirmation before this scheme is fully resolved.'
          : 'The eligibility engine resolved the published conditions it could use.',
    documents: blocked
      ? 'Resolve the eligibility question first.'
      : !documents.available
        ? 'Neither the scheme record nor the workflow returned a document checklist for this scheme.'
        : documentAttention
          ? documents.missingCount > 0
            ? `${documents.missingCount} mandatory ${mandatoryLabel}.`
            : 'An uploaded document could not be validated or its value conflicts with your profile.'
          : 'No mandatory document remains unresolved in the backend workflow.',
    workshop: blocked
      ? 'Complete the earlier stops first.'
      : prerequisitesSatisfied
        ? 'Prerequisites are satisfied. Prepare the application and submit through the official channel.'
        : 'Complete the earlier stops before preparing the application.',
    submission: blocked
      ? 'Resolve the eligibility question first.'
      : 'Submission happens on the official channel. This platform cannot confirm or track it.',
  }

  const destinations = DESTINATION_META.map((meta) => ({
    ...meta,
    state: destinationStates[meta.id],
    reason: destinationReasons[meta.id],
    isCurrent: meta.id === currentDestinationId,
  }))

  const officialUrl = plan?.application_url || scheme?.application_url || ''
  const benefitsText = plan?.benefits_text || plan?.scheme_benefits || scheme?.benefits_text || ''
  const description = plan?.description || scheme?.description || ''
  const eligibilityText = scheme?.eligibility_text || ''
  const applicationStepsText =
    scheme?.application_steps_text || plan?.application_steps_text || ''

  return {
    id,
    schemeName: plan?.scheme_name || schemeName(scheme),
    description,
    benefitsText,
    eligibilityText,
    category: plan?.category || scheme?.category || '',
    ministry: plan?.ministry || scheme?.ministry || scheme?.department || '',
    state: plan?.state || scheme?.state || '',
    maxIncome: plan?.max_income ?? scheme?.max_income ?? '',
    officialUrl,
    hasOfficialChannel: Boolean(officialUrl),
    applicationStepsText,
    schemeSteps: splitIntoSteps(applicationStepsText),
    supportNotes: extractSupportNotes(applicationStepsText),
    guidance: {
      preApplication: plan?.guidance?.pre_application || [],
      applicationSteps: plan?.guidance?.application_steps || [],
      postApplication: plan?.guidance?.post_application || [],
      missingDocuments: plan?.guidance?.missing_documents || [],
    },
    eligibility: eligibilityState,
    documents,
    workflow: {
      status: workflow?.status || '',
      action,
      needsClarification,
      clarificationApplies,
      compared: reconciliation.total || 0,
      conflicts: reconciliation.conflicting || 0,
      evidenceCount: (workflow?.extracted_evidence || []).length,
      reevaluatedEligible: workflow?.reevaluation?.eligible_schemes?.length || 0,
      relevance,
    },
    destinations,
    currentDestinationId,
  }
}

export const destinationById = (journey, id) =>
  (journey?.destinations || []).find((item) => item.id === id) || null
