import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock3,
  ExternalLink,
  FileText,
  History,
  Loader2,
  RefreshCw,
  Scale,
  ShieldCheck,
  Sparkles,
  Target,
  Upload,
  UserRound,
  X,
} from 'lucide-react'
import { useDropzone } from 'react-dropzone'
import axios from 'axios'
import api from '../../utils/api'
import { useApp } from '../../context/AppContext'
import Button from '../ui/Button'
import { Badge } from '../ui/Badge'
import { Panel } from '../ui/Panel'
import { EmptyState, LoadingBlock } from '../ui/EmptyState'
import {
  ComparisonList,
  DecisionRelevanceRow,
  EvidenceTimeline,
  ExtractedValueCard,
} from '../ui/Evidence'
import { cx } from '../../lib/cx'
import { formatDate, relativeTime, titleCase } from '../../lib/format'
import {
  ACTION_COPY,
  ACTION_LABELS,
  WORKFLOW_STATUS,
  buildActivityFromWorkflow,
  describeEvent,
  reconciliationStatus,
  reconciliationSummary,
  schemeId,
  schemeName,
  screenForWorkflow,
} from '../../lib/workflow'

const MAX_FILE_SIZE = 5 * 1024 * 1024

const ATTRIBUTE_LABELS = {
  income: 'Current personal monthly income (INR)',
  monthly_income: 'Current personal monthly income (INR)',
  age: 'Age',
  date_of_birth: 'Date of birth',
  state: 'State',
}

const CLARIFICATION_ACTIONS = ['request_clarification', 'request_missing_information']

function documentKey(scheme, docType) {
  return `${scheme}_${docType}`
}

function statusBadge(validation) {
  if (!validation) return <Badge tone="neutral">Not uploaded</Badge>
  return validation.status === 'valid' ? (
    <Badge tone="success" dot>Verified</Badge>
  ) : (
    <Badge tone="danger" dot>Needs attention</Badge>
  )
}

export default function DocumentUpload() {
  const navigate = useNavigate()
  const {
    userProfile,
    selectedSchemes: schemes,
    eligibilityOutputs,
    setEligibilityOutputs,
    workflowId,
    setWorkflowId,
    workflow,
    setWorkflow,
    setSelectedSchemes,
    setGuidanceData,
    setSystemSnapshot,
    applyEligibilityUpdate,
    addActivity,
  } = useApp()

  const [requiredDocs, setRequiredDocs] = useState({})
  const [uploadedFiles, setUploadedFiles] = useState({})
  const [validationStatus, setValidationStatus] = useState({})
  const [docsLoading, setDocsLoading] = useState(true)
  const [uploadingKey, setUploadingKey] = useState(null)
  const [generatingGuidance, setGeneratingGuidance] = useState(false)
  const [workflowLoading, setWorkflowLoading] = useState(false)
  const [workflowError, setWorkflowError] = useState('')
  const [workflowNotice, setWorkflowNotice] = useState(null)
  const [clarificationValues, setClarificationValues] = useState({})
  const [submittingClarification, setSubmittingClarification] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [workflowHistory, setWorkflowHistory] = useState([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [selectedHistory, setSelectedHistory] = useState(null)
  const [workflowScreen, setWorkflowScreen] = useState('documents')
  const [alternativeSchemes, setAlternativeSchemes] = useState([])
  const [selectedAlternativeIds, setSelectedAlternativeIds] = useState([])
  const [alternativesLoading, setAlternativesLoading] = useState(false)
  const [selectingAlternatives, setSelectingAlternatives] = useState(false)
  const [reloadToken, setReloadToken] = useState(0)
  const bootstrapRef = useRef({ key: null, promise: null })

  const schemeIdsKey = useMemo(
    () => (schemes || []).map(schemeId).filter(Boolean).sort().join('|'),
    [schemes],
  )

  const rawAction = workflow?.status === 'escalated' ? 'escalate' : workflow?.action?.action
  const responseAttributes = useMemo(
    () => [
      ...new Set([
        ...(workflow?.action?.attributes || []),
        ...(rawAction === 'escalate'
          ? (workflow?.reconciliation?.attributes || [])
              .filter(
                (item) =>
                  item.attribute === 'income' &&
                  item.status === 'missing' &&
                  item.document_evidence &&
                  /parent|family|financial year|ownership|period/i.test(item.reason || ''),
              )
              .map((item) => item.attribute)
          : []),
      ]),
    ],
    [workflow, rawAction],
  )
  // Escalation is retired. If an older persisted workflow still carries it,
  // prefer a confirmation when there is a value to confirm; otherwise continue.
  const action =
    rawAction === 'escalate'
      ? responseAttributes.length
        ? 'request_clarification'
        : 'continue'
      : rawAction

  /* ------------------------------------------------------------------
     Required documents for the selected schemes
  ------------------------------------------------------------------ */
  useEffect(() => {
    let cancelled = false
    const fetchDocs = async () => {
      if (!schemeIdsKey) {
        setRequiredDocs({})
        setDocsLoading(false)
        return
      }
      setDocsLoading(true)
      try {
        const ids = schemeIdsKey.split('|')
        const responses = await Promise.all(
          ids.map((id) => axios.post('/api/get-required-documents', { scheme_id: id })),
        )
        if (cancelled) return
        const next = {}
        ids.forEach((id, index) => {
          next[id] = responses[index].data?.required_documents || {}
        })
        setRequiredDocs(next)
      } catch (error) {
        if (!cancelled) {
          setWorkflowError(
            error.response?.data?.error || 'Required documents could not be loaded.',
          )
        }
      } finally {
        if (!cancelled) setDocsLoading(false)
      }
    }
    fetchDocs()
    return () => {
      cancelled = true
    }
  }, [schemeIdsKey])

  /* ------------------------------------------------------------------
     Create or restore the evidence workflow
  ------------------------------------------------------------------ */
  useEffect(() => {
    let active = true

    if (!userProfile?.user_id) {
      setWorkflowError('Save your profile before starting an evidence review.')
      return undefined
    }
    if (!schemeIdsKey) return undefined

    const existingIds = (workflow?.scheme_ids || []).map(String).sort().join('|')
    if (workflowId && workflow && existingIds === schemeIdsKey) return undefined

    const bootstrapKey = `${userProfile.user_id}|${schemeIdsKey}|${reloadToken}`
    if (!bootstrapRef.current.promise || bootstrapRef.current.key !== bootstrapKey) {
      const load = async () => {
        const historyResponse = await api.get(
          `/api/users/${userProfile.user_id}/evidence-workflows`,
        )
        const resumable = (historyResponse.data?.workflows || []).find(
          (item) =>
            ['ready', 'awaiting_input', 'escalated'].includes(item.status) &&
            (item.scheme_ids || []).map(String).sort().join('|') === schemeIdsKey,
        )
        if (resumable) {
          const response = await api.get(`/api/evidence/workflows/${resumable.workflow_id}`, {
            params: { user_id: userProfile.user_id },
          })
          return response.data
        }
        const response = await api.post('/api/evidence/workflows', {
          user_id: userProfile.user_id,
          scheme_ids: schemeIdsKey.split('|'),
        })
        return response.data
      }
      bootstrapRef.current = { key: bootstrapKey, promise: load() }
    }

    setWorkflowLoading(true)
    setWorkflowError('')
    bootstrapRef.current.promise
      .then((data) => {
        if (!active) return
        const nextWorkflow = data.workflow || null
        setWorkflowId(data.workflow_id || nextWorkflow?.workflow_id || null)
        setWorkflow(nextWorkflow)
        setWorkflowScreen(screenForWorkflow(nextWorkflow))
        setWorkflowNotice(null)
        if (nextWorkflow) addActivity(buildActivityFromWorkflow(nextWorkflow))
      })
      .catch((error) => {
        if (!active) return
        bootstrapRef.current = { key: null, promise: null }
        setWorkflowError(
          error.response?.data?.error ||
            'The evidence workflow could not be created or restored.',
        )
      })
      .finally(() => {
        if (active) setWorkflowLoading(false)
      })

    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userProfile?.user_id, schemeIdsKey, reloadToken])

  const syncWorkflow = (updated) => {
    if (!updated) return
    setWorkflow(updated)
    if (updated.workflow_id) setWorkflowId(updated.workflow_id)
    setWorkflowScreen(screenForWorkflow(updated))
    if (updated.reevaluation) applyEligibilityUpdate(updated.reevaluation)
    addActivity(buildActivityFromWorkflow(updated))
  }

  const findEligibleAlternatives = async (updatedWorkflow) => {
    const rejected = updatedWorkflow?.reevaluation?.rejected_schemes || []
    if (!rejected.length || !updatedWorkflow?.current_profile) return []
    setWorkflowScreen('alternatives')
    setAlternativesLoading(true)
    try {
      const response = await api.post('/api/search-schemes', {
        query: 'all',
        userProfile: updatedWorkflow.current_profile,
      })
      const rejectedIds = new Set(rejected.map((item) => String(item.scheme_id || item._id)))
      const candidates = (response.data.eligible_schemes || []).filter(
        (item) => !rejectedIds.has(String(item.scheme_id || item._id)),
      )
      setAlternativeSchemes(candidates)
      setSelectedAlternativeIds([])
      if (!candidates.length) {
        setWorkflowScreen('eligibility')
        setWorkflowNotice({
          type: 'warning',
          message:
            'No eligible alternative schemes were found for your updated profile. Guidance remains blocked.',
        })
      }
      return candidates
    } catch (error) {
      setWorkflowScreen('eligibility')
      setWorkflowNotice({
        type: 'warning',
        message:
          error.response?.data?.error ||
          'Eligible alternatives could not be checked. You can retry from the eligibility step.',
      })
      return []
    } finally {
      setAlternativesLoading(false)
    }
  }

  /* ------------------------------------------------------------------
     Upload + validate one document
  ------------------------------------------------------------------ */
  const onDrop = async (acceptedFiles, docType, scheme) => {
    const file = acceptedFiles[0]
    if (!file) return
    if (!workflowId || workflowLoading) {
      setWorkflowError('The evidence workflow is still being prepared. Try again in a moment.')
      return
    }
    const key = documentKey(scheme, docType)
    setWorkflowNotice(null)
    setUploadingKey(key)
    setWorkflowError('')

    try {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('scheme_id', scheme)
      formData.append('document_type', docType)
      formData.append('workflow_id', workflowId)
      formData.append('user_id', String(userProfile.user_id))
      formData.append('user_profile', JSON.stringify(userProfile || {}))

      const response = await axios.post('/api/validate-document', formData)
      const payload = response.data || {}

      setUploadedFiles((current) => ({ ...current, [key]: file }))
      setValidationStatus((current) => ({
        ...current,
        [key]: {
          status: payload.status,
          reason: payload.status === 'valid' ? 'Valid document' : 'Improper document',
          ocr_text: payload.ocr_text || '',
          ocr_text_length: payload.ocr_text_length || 0,
          extracted_keywords: payload.extracted_keywords || [],
          matching_keywords: payload.matching_keywords || [],
          file_type: payload.file_type || '',
          file_size: payload.file_size || 0,
          processing_timestamp: payload.processing_timestamp,
          validation_details: payload.validation_details || {},
          extracted_evidence: payload.extracted_evidence || [],
          reconciliation: payload.reconciliation || {},
          decision_relevance: payload.decision_relevance || {},
        },
      }))

      addActivity({
        kind: 'evidence',
        title: payload.status === 'valid' ? 'Document verified' : 'Document needs attention',
        detail: `${titleCase(docType)} · ${schemeName(
          (schemes || []).find((item) => schemeId(item) === scheme),
        )}`,
        timestamp: payload.processing_timestamp || new Date().toISOString(),
      })

      if (payload.workflow) {
        syncWorkflow(payload.workflow)
        if (
          !(payload.workflow.reevaluation?.unresolved_schemes || []).length &&
          payload.workflow.reevaluation?.rejected_schemes?.length
        ) {
          await findEligibleAlternatives(payload.workflow)
        }
      }
    } catch (error) {
      setWorkflowError(
        error.response?.data?.error ||
          `The document could not be validated. Check the file and try again.`,
      )
    } finally {
      setUploadingKey(null)
    }
  }

  const removeFile = (scheme, docType) => {
    const key = documentKey(scheme, docType)
    setUploadedFiles((current) => {
      const copy = { ...current }
      delete copy[key]
      return copy
    })
    setValidationStatus((current) => {
      const copy = { ...current }
      delete copy[key]
      return copy
    })
  }

  /* ------------------------------------------------------------------
     Clarification + alternatives
  ------------------------------------------------------------------ */
  const submitWorkflowResponse = async () => {
    if (!workflow || !workflowId || submittingClarification) return
    const responses = {}
    for (const attribute of responseAttributes) {
      const value = clarificationValues[attribute]
      if (value === undefined || String(value).trim() === '') {
        setWorkflowError(`Enter a value for ${titleCase(attribute)}.`)
        return
      }
      responses[attribute] = ['income', 'monthly_income', 'age'].includes(attribute)
        ? Number(value)
        : value
    }
    if (!Object.keys(responses).length) {
      setWorkflowError('No clarification fields were requested. Refresh the workflow status.')
      return
    }

    setSubmittingClarification(true)
    setWorkflowError('')
    try {
      const endpoint =
        action === 'request_missing_information'
          ? `/api/evidence/workflows/${workflowId}/missing-information`
          : `/api/evidence/workflows/${workflowId}/clarifications`
      const response = await api.post(endpoint, {
        user_id: userProfile.user_id,
        responses,
      })
      const updated = response.data.workflow
      setClarificationValues({})
      syncWorkflow(updated)

      const unresolved = updated?.reevaluation?.unresolved_schemes || []
      const reevaluated = updated?.reevaluated_scheme_ids || []
      if (updated?.reevaluation) {
        setWorkflowNotice({
          type: 'success',
          message: `Your confirmation was saved and ${
            reevaluated.length
              ? `${reevaluated.join(', ')} ${reevaluated.length === 1 ? 'was' : 'were'} re-evaluated`
              : 'eligibility was re-evaluated'
          }.${
            unresolved.length
              ? ` ${unresolved.length} scheme${
                  unresolved.length === 1 ? '' : 's'
                } could not be fully verified with the available rules and are marked unresolved.`
              : ''
          }`,
        })
        if (updated.reevaluation.rejected_schemes?.length) {
          await findEligibleAlternatives(updated)
        } else {
          setWorkflowScreen('eligibility')
        }
      } else {
        setWorkflowNotice({
          type: 'warning',
          message:
            'Your clarification was saved, but no re-evaluation result was returned. Guidance remains unavailable until the workflow is resolved.',
        })
        setWorkflowScreen(screenForWorkflow(updated))
      }
    } catch (error) {
      setWorkflowError(
        error.response?.data?.error || 'The clarification could not be submitted.',
      )
    } finally {
      setSubmittingClarification(false)
    }
  }

  const chooseAlternativeSchemes = async () => {
    const selected = alternativeSchemes.filter((item) =>
      selectedAlternativeIds.includes(String(item.scheme_id || item._id)),
    )
    if (!selected.length) {
      setWorkflowError('Choose at least one eligible alternative scheme.')
      return
    }
    setSelectingAlternatives(true)
    setWorkflowError('')
    try {
      const response = await api.post('/api/evidence/workflows', {
        user_id: userProfile.user_id,
        scheme_ids: selected.map((item) => String(item.scheme_id || item._id)),
        based_on_workflow_id: workflowId,
      })
      const nextWorkflow = response.data.workflow
      setWorkflowId(response.data.workflow_id || nextWorkflow?.workflow_id)
      setWorkflow(nextWorkflow || null)
      setWorkflowScreen(screenForWorkflow(nextWorkflow))
      setSelectedSchemes(selected)
      setEligibilityOutputs((current) => ({
        ...current,
        ...Object.fromEntries(selected.map((item) => [schemeId(item), item])),
      }))
      setWorkflowNotice({
        type: 'success',
        message:
          'A linked evidence workflow was started for your selected alternatives. The previous workflow and its evidence remain in history.',
      })
      addActivity({
        kind: 'evidence',
        title: 'Alternative schemes selected',
        detail: selected.map(schemeName).join(' · '),
        timestamp: new Date().toISOString(),
      })
    } catch (error) {
      setWorkflowError(
        error.response?.data?.error ||
          'A workflow could not be started for the selected alternatives.',
      )
    } finally {
      setSelectingAlternatives(false)
    }
  }

  /* ------------------------------------------------------------------
     Workflow history
  ------------------------------------------------------------------ */
  const loadWorkflowHistory = async () => {
    if (!userProfile?.user_id) return
    setHistoryLoading(true)
    setWorkflowError('')
    try {
      const response = await api.get(`/api/users/${userProfile.user_id}/evidence-workflows`)
      setWorkflowHistory(response.data?.workflows || [])
      setHistoryOpen(true)
    } catch (error) {
      setWorkflowError(
        error.response?.data?.error || 'Workflow history could not be loaded.',
      )
    } finally {
      setHistoryLoading(false)
    }
  }

  const openWorkflowHistory = async (id) => {
    try {
      const response = await api.get(`/api/evidence/workflows/${id}`, {
        params: { user_id: userProfile.user_id },
      })
      setSelectedHistory(response.data.workflow)
    } catch (error) {
      setWorkflowError(
        error.response?.data?.error || 'Workflow details could not be loaded.',
      )
    }
  }

  /* ------------------------------------------------------------------
     Guidance gate
  ------------------------------------------------------------------ */
  const buildDocumentStatusForScheme = (id) => {
    const matrix = {}
    Object.entries(requiredDocs[id] || {}).forEach(([docType, docInfo]) => {
      const validation = validationStatus[documentKey(id, docType)]
      matrix[docType] = {
        status: validation?.status === 'valid' ? 'PASS' : 'FAIL',
        mandatory: docInfo?.mandatory !== false,
        reason: validation?.reason || null,
      }
    })
    const hasFailingMandatory = Object.values(matrix).some(
      (entry) => entry.mandatory !== false && entry.status !== 'PASS',
    )
    return {
      final_document_status: hasFailingMandatory ? 'INCOMPLETE' : 'COMPLETE',
      document_validation_matrix: matrix,
    }
  }

  const handleContinue = async () => {
    if (!schemes?.length) return
    if (CLARIFICATION_ACTIONS.includes(action)) {
      setWorkflowScreen('clarification')
      return
    }
    if (missingDocuments.length > 0) {
      setWorkflowScreen('documents')
      setWorkflowError(
        `Upload the remaining required document(s) first: ${missingDocuments
          .map((item) => titleCase(item.docType))
          .join(', ')}.`,
      )
      return
    }
    if (!workflow || workflowLoading || action !== 'continue') {
      setWorkflowError('Confirm the remaining evidence value before generating guidance.')
      return
    }

    const rejectedIds = new Set(
      (workflow.reevaluation?.rejected_schemes || []).map((item) =>
        String(item.scheme_id || item._id),
      ),
    )
    const guidanceSchemes = (schemes || []).filter(
      (item) => !rejectedIds.has(schemeId(item)),
    )
    if (!guidanceSchemes.length) {
      setWorkflowError('The updated eligibility results contain no schemes to guide you through.')
      return
    }

    setGeneratingGuidance(true)
    setWorkflowError('')
    try {
      const results = []
      for (const scheme of guidanceSchemes) {
        const id = schemeId(scheme)
        const eligibilityOutput = eligibilityOutputs[id] || {}
        const docStatus = buildDocumentStatusForScheme(id)
        const enrichedEligibilityOutput = {
          ...eligibilityOutput,
          scheme_details: {
            description: scheme.description || '',
            benefits_text: scheme.benefits_text || '',
            application_url: scheme.application_url || '',
          },
        }
        try {
          const response = await axios.post(
            '/api/generate-guidance',
            {
              eligibility_output: enrichedEligibilityOutput,
              document_status: docStatus,
            },
            { timeout: 600000 },
          )
          if (response.data.success && response.data.pathway) {
            const pathway = response.data.pathway
            const schemeInfo = response.data.scheme || {}
            results.push({
              scheme_id: id,
              scheme_name: schemeInfo.scheme_name || scheme.scheme_name,
              description: schemeInfo.description || scheme.description || '',
              scheme_benefits: schemeInfo.benefits_text || scheme.benefits_text || '',
              benefits_text: schemeInfo.benefits_text || scheme.benefits_text || '',
              category: schemeInfo.category || scheme.category || '',
              ministry: schemeInfo.ministry || scheme.ministry || '',
              max_income: schemeInfo.max_income || scheme.max_income || '',
              state: schemeInfo.state || scheme.state || '',
              application_url: schemeInfo.application_url || scheme.application_url || '',
              guidance: pathway,
              _system: response.data._system || {},
            })
          } else {
            results.push({
              scheme_id: id,
              scheme_name: scheme.scheme_name,
              guidance: {},
              error: 'No pathway data returned',
            })
          }
        } catch (error) {
          results.push({
            scheme_id: id,
            scheme_name: scheme.scheme_name,
            guidance: {},
            error: error.response?.data?.error || error.message,
          })
        }
      }

      setGuidanceData(results)
      const guidanceSystem = results.find((item) => item._system)?._system
      if (guidanceSystem) setSystemSnapshot(guidanceSystem)
      addActivity({
        kind: 'guidance',
        title: 'Application guidance prepared',
        detail: `${results.filter((item) => !item.error).length} scheme plan(s) ready`,
        timestamp: new Date().toISOString(),
      })
      navigate('/guidance')
    } catch (error) {
      setWorkflowError(
        error.response?.data?.error || 'Application guidance could not be generated.',
      )
    } finally {
      setGeneratingGuidance(false)
    }
  }

  /* ------------------------------------------------------------------
     Derived state
  ------------------------------------------------------------------ */
  const reevaluation = workflow?.reevaluation
  const eligibleAfterReevaluation = reevaluation?.eligible_schemes || []
  const eligibleIds = new Set(eligibleAfterReevaluation.map((item) => String(item.scheme_id || item._id)))
  const documentSchemes = reevaluation
    ? (schemes || []).filter((item) => eligibleIds.has(schemeId(item)))
    : schemes || []

  const missingDocuments = useMemo(() => {
    const missing = []
    for (const scheme of documentSchemes) {
      const id = schemeId(scheme)
      for (const [docType, docInfo] of Object.entries(requiredDocs[id] || {})) {
        if (
          docInfo?.mandatory !== false &&
          validationStatus[documentKey(id, docType)]?.status !== 'valid'
        ) {
          missing.push({ schemeId: id, docType, schemeName: schemeName(scheme) })
        }
      }
    }
    return missing
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentSchemes, requiredDocs, validationStatus])

  const allCurrentSchemesRejected =
    Boolean(reevaluation?.rejected_schemes?.length) && eligibleAfterReevaluation.length === 0
  const hasUpload = (workflow?.evidence_history || []).some(
    (event) => event.kind === 'document_observation' || event.kind === 'document_upload',
  )
  const unresolved = reevaluation?.unresolved_schemes || []
  const summary = reconciliationSummary(workflow)
  const workflowMeta = WORKFLOW_STATUS[workflow?.status] || {
    label: workflow?.status ? titleCase(workflow.status) : 'Preparing workflow',
    tone: 'neutral',
  }
  const actionCopy = ACTION_COPY[action] || null

  const canContinue =
    Boolean(workflow) &&
    !workflowLoading &&
    !uploadingKey &&
    !generatingGuidance &&
    action === 'continue' &&
    missingDocuments.length === 0

  const gateChecks = [
    {
      label: 'Evidence submitted',
      done: hasUpload,
      detail: hasUpload
        ? `${(workflow?.extracted_evidence || []).length} value(s) extracted`
        : 'Upload at least one required document',
    },
    {
      label: 'Comparisons resolved',
      done: hasUpload && !CLARIFICATION_ACTIONS.includes(action),
      detail: hasUpload
        ? `${summary.total || 0} attribute(s) compared`
        : 'Waiting for document analysis',
    },
    {
      label: 'Mandatory documents verified',
      done: missingDocuments.length === 0 && Object.keys(requiredDocs).length > 0,
      detail: missingDocuments.length
        ? `${missingDocuments.length} still required`
        : 'All mandatory documents verified',
    },
    {
      label: 'Eligibility re-checked',
      done: Boolean(reevaluation),
      detail: reevaluation
        ? `${
            eligibleAfterReevaluation.length
          } eligible · ${reevaluation.rejected_schemes?.length || 0} not eligible${
            unresolved.length ? ` · ${unresolved.length} could not be fully verified` : ''
          }`
        : 'Runs after evidence is compared',
    },
    {
      label: 'Ready for guidance',
      done: canContinue,
      detail: canContinue ? 'The application plan can be generated' : 'Blocked until the checks above pass',
    },
  ]

  /* ------------------------------------------------------------------
     Render
  ------------------------------------------------------------------ */
  return (
    <div className="bg-surface pb-24">
      <header className="border-b border-ink-100 bg-white">
        <div className="container-page py-9 lg:py-11">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="max-w-2xl">
              <p className="eyebrow">Step 4 · Evidence review</p>
              <h1 className="mt-2 text-display-md text-ink-950">
                Prove it with documents. Keep control of the outcome.
              </h1>
              <p className="mt-3 text-[14px] leading-relaxed text-ink-500">
                The system reads each document, compares it with your profile and checks whether
                the difference changes eligibility. Nothing is decided here that the backend
                has not verified.
              </p>
            </div>
            <div className="flex flex-col items-start gap-3 sm:items-end">
              <Badge tone={workflowMeta.tone} dot>
                {workflowLoading ? 'Preparing workflow' : workflowMeta.label}
              </Badge>
              {workflowId && (
                <p className="font-mono text-[10.5px] text-ink-400">Workflow {workflowId}</p>
              )}
              <Button
                variant="secondary"
                size="sm"
                onClick={loadWorkflowHistory}
                disabled={historyLoading || !userProfile?.user_id}
              >
                {historyLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <History className="h-3.5 w-3.5" />
                )}
                Workflow history
              </Button>
            </div>
          </div>

          {(workflow?.target_scheme_ids || []).length > 0 && (
            <div className="mt-6 flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">
                Affected schemes
              </span>
              {workflow.target_scheme_ids.map((id) => (
                <span
                  key={id}
                  className="rounded-md border border-ink-100 bg-surface-tint px-2 py-1 font-mono text-[10.5px] text-ink-500"
                >
                  {id}
                </span>
              ))}
            </div>
          )}
        </div>
      </header>

      <div className="container-page pt-6">
        {workflowError && (
          <div
            role="alert"
            className="mb-5 flex flex-wrap items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3"
          >
            <p className="flex items-start gap-2 text-[12.5px] text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              {workflowError}
            </p>
            <Button size="xs" variant="danger-soft" onClick={() => setReloadToken((n) => n + 1)}>
              <RefreshCw className="h-3 w-3" /> Retry
            </Button>
          </div>
        )}
        {workflowNotice && (
          <div
            role="status"
            className={cx(
              'mb-5 flex items-start gap-2 rounded-xl border px-4 py-3 text-[12.5px]',
              workflowNotice.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-amber-200 bg-amber-50 text-amber-800',
            )}
          >
            {workflowNotice.type === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            {workflowNotice.message}
          </div>
        )}

        {!schemes?.length ? (
          <EmptyState
            icon={FileText}
            title="No schemes selected for evidence review"
            description="Choose the schemes you want to take forward, then come back to upload their documents."
            action={
              <Link to="/eligible-schemes">
                <Button size="sm">Choose schemes <ArrowRight className="h-3.5 w-3.5" /></Button>
              </Link>
            }
          />
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="min-w-0 space-y-6">
              <WorkflowStageRail workflow={workflow} loading={workflowLoading} />

              {workflowScreen === 'clarification' && (
                <ClarificationStep
                  action={action}
                  workflow={workflow}
                  attributes={responseAttributes}
                  values={clarificationValues}
                  onChange={(attribute, value) =>
                    setClarificationValues((current) => ({ ...current, [attribute]: value }))
                  }
                  onSubmit={submitWorkflowResponse}
                  submitting={submittingClarification}
                />
              )}

              {workflowScreen === 'eligibility' && reevaluation && (
                <EligibilityStep
                  reevaluation={reevaluation}
                  eligible={eligibleAfterReevaluation}
                  missingDocuments={missingDocuments}
                  allRejected={allCurrentSchemesRejected}
                  onUpload={() => setWorkflowScreen('documents')}
                  onContinue={handleContinue}
                  generating={generatingGuidance}
                />
              )}

              {workflowScreen === 'alternatives' && (
                <AlternativesStep
                  schemes={alternativeSchemes}
                  loading={alternativesLoading}
                  selectedIds={selectedAlternativeIds}
                  onToggle={(id) =>
                    setSelectedAlternativeIds((current) =>
                      current.includes(id)
                        ? current.filter((value) => value !== id)
                        : [...current, id],
                    )
                  }
                  onContinue={chooseAlternativeSchemes}
                  submitting={selectingAlternatives}
                />
              )}

              {workflowScreen === 'documents' && (
                <>
                  <DocumentsWorkspace
                    schemes={schemes}
                    requiredDocs={requiredDocs}
                    uploadedFiles={uploadedFiles}
                    validationStatus={validationStatus}
                    loading={docsLoading}
                    uploadingKey={uploadingKey}
                    disabled={workflowLoading || !workflowId}
                    onDrop={onDrop}
                    onRemove={removeFile}
                  />

                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-ink-100 bg-white px-4 py-4 shadow-soft">
                    <div className="min-w-0">
                      <p className="text-[12.5px] font-semibold text-ink-800">
                        {missingDocuments.length > 0
                          ? `${missingDocuments.length} mandatory document${
                              missingDocuments.length === 1 ? '' : 's'
                            } remaining`
                          : CLARIFICATION_ACTIONS.includes(action)
                            ? 'A clarification is needed before guidance'
                            : canContinue
                              ? 'All checks passed — guidance is unlocked'
                              : 'Waiting for the workflow to finish checking'}
                      </p>
                      <p className="mt-0.5 text-[11.5px] text-ink-500">
                        {missingDocuments.length > 0
                          ? missingDocuments.map((item) => titleCase(item.docType)).join(' · ')
                          : 'Guidance is generated from the verified workflow state only.'}
                      </p>
                    </div>
                    <Button
                      onClick={handleContinue}
                      disabled={
                        uploadingKey ||
                        generatingGuidance ||
                        workflowLoading ||
                        !workflow ||
                        (!canContinue && !CLARIFICATION_ACTIONS.includes(action))
                      }
                    >
                      {generatingGuidance ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" /> Preparing guidance…
                        </>
                      ) : CLARIFICATION_ACTIONS.includes(action) ? (
                        <>Answer clarification <ArrowRight className="h-4 w-4" /></>
                      ) : (
                        <>Continue to guidance <ArrowRight className="h-4 w-4" /></>
                      )}
                    </Button>
                  </div>
                </>
              )}
            </div>

            <aside className="min-w-0 space-y-4 lg:sticky lg:top-32 lg:self-start">
              <DecisionSummary
                workflow={workflow}
                workflowMeta={workflowMeta}
                actionCopy={actionCopy}
                summary={summary}
                reevaluation={reevaluation}
                unresolved={unresolved}
                schemes={schemes}
                gateChecks={gateChecks}
              />

              <Panel className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="eyebrow">Evidence history</p>
                  <span className="tabular text-[10.5px] text-ink-400">
                    {(workflow?.evidence_history || []).length} events
                  </span>
                </div>
                <div className="mt-3">
                  <EvidenceTimeline events={workflow?.evidence_history || []} limit={4} />
                </div>
                <Link
                  to="/system-ui"
                  className="mt-3 inline-flex items-center gap-1 text-[11.5px] font-semibold text-primary-700 hover:text-primary-800"
                >
                  Inspect technical trace <ExternalLink className="h-3 w-3" />
                </Link>
              </Panel>

              {historyOpen && (
                <HistoryPanel
                  workflows={workflowHistory}
                  selected={selectedHistory}
                  onSelect={openWorkflowHistory}
                  onClose={() => setHistoryOpen(false)}
                />
              )}
            </aside>
          </div>
        )}
      </div>
    </div>
  )
}

/* --------------------------------------------------------------------
   Workflow stage rail
-------------------------------------------------------------------- */
function WorkflowStageRail({ workflow, loading }) {
  if (!workflow) {
    return (
      <Panel className="p-5">
        {loading ? (
          <LoadingBlock label="Preparing your evidence workflow" />
        ) : (
          <p className="text-[13px] text-ink-500">
            The workflow will appear once your profile and selected schemes are available.
          </p>
        )}
      </Panel>
    )
  }

  const evidence = workflow.extracted_evidence || []
  const history = workflow.evidence_history || []
  const hasUpload = history.some((event) => event.kind === 'document_observation')
  const comparisons = workflow.reconciliation?.attributes || []
  const relevance = workflow.decision_relevance?.schemes || []
  const action = workflow.action?.action
  const targets = workflow.target_scheme_ids || []
  const reevaluation = workflow.reevaluation
  const unresolved = reevaluation?.unresolved_schemes || []
  const counts = comparisons.reduce((result, item) => {
    const status = reconciliationStatus(item)
    result[status] = (result[status] || 0) + 1
    return result
  }, {})
  const unknownRules = relevance.filter((item) =>
    ['unavailable', 'indeterminate'].includes(item.assessment),
  )

  let relevanceDetail = 'Waiting for document evidence'
  if (hasUpload && unknownRules.length) {
    relevanceDetail = `Unknown or incomplete for ${unknownRules.map((item) => item.scheme_id).join(', ')}`
  } else if (hasUpload && relevance.some((item) => item.assessment === 'relevant')) {
    relevanceDetail = `Relevant for ${relevance
      .filter((item) => item.assessment === 'relevant')
      .map((item) => item.scheme_id)
      .join(', ')}`
  } else if (hasUpload && relevance.length) {
    relevanceDetail = 'No effect found under the available structured rules'
  }

  let reevaluationDetail = 'Waiting for document evidence'
  let reevaluationTone = 'waiting'
  if (reevaluation) {
    if (unresolved.length) {
      reevaluationDetail = `Still unresolved for ${unresolved.map((item) => item.scheme_id).join(', ')}`
      reevaluationTone = 'review'
    } else {
      const ids = workflow.reevaluated_scheme_ids || []
      reevaluationDetail = ids.length ? `Completed for ${ids.join(', ')}` : 'Completed'
      reevaluationTone = 'complete'
    }
  } else if (!hasUpload) {
    reevaluationDetail = 'Not started'
  } else if (action === 'continue' && targets.length) {
    reevaluationDetail = `Pending for ${targets.join(', ')}`
    reevaluationTone = 'current'
  } else if (action === 'continue') {
    reevaluationDetail = 'No affected scheme was identified'
    reevaluationTone = 'complete'
  }

  const stages = [
    {
      title: 'Profile snapshot',
      detail: workflow.original_profile ? 'Saved; original values retained' : 'Waiting for profile',
      state: workflow.original_profile ? 'complete' : 'waiting',
      icon: UserRound,
    },
    {
      title: 'Document evidence',
      detail: evidence.length
        ? `${evidence.length} extracted value(s)`
        : hasUpload
          ? 'Uploaded; no supported values extracted'
          : 'Waiting for upload',
      state: evidence.length ? 'complete' : hasUpload ? 'review' : 'current',
      icon: FileText,
    },
    {
      title: 'Reconciliation',
      detail: hasUpload
        ? Object.entries(counts)
            .map(([name, count]) => `${count} ${name}`)
            .join(' · ') || 'Compared; no attributes extracted'
        : 'Waiting for document evidence',
      state: hasUpload ? 'complete' : 'waiting',
      icon: Scale,
    },
    {
      title: 'Scheme relevance',
      detail: hasUpload ? relevanceDetail : 'Not assessed against document evidence',
      state: hasUpload && unknownRules.length ? 'review' : hasUpload ? 'complete' : 'waiting',
      icon: Target,
    },
    {
      title: 'Adaptive action',
      detail: !hasUpload
        ? 'Ready for document evidence'
        : `${ACTION_LABELS[action] || titleCase(action || 'pending')}${
            workflow.action?.reason ? ` · ${workflow.action.reason}` : ''
          }`,
      state: !hasUpload
        ? 'current'
        : CLARIFICATION_ACTIONS.includes(action)
          ? 'current'
          : 'complete',
      icon: ShieldCheck,
    },
    {
      title: 'Selective re-evaluation',
      detail: reevaluationDetail,
      state: reevaluationTone,
      icon: RefreshCw,
    },
  ]

  const stateStyles = {
    complete: 'border-emerald-100 bg-emerald-50/70',
    current: 'border-primary-100 bg-primary-50/60',
    review: 'border-amber-200 bg-amber-50/70',
    waiting: 'border-ink-100 bg-surface-tint/50',
  }
  const dotStyles = {
    complete: 'bg-emerald-500',
    current: 'bg-primary-500',
    review: 'bg-amber-500',
    waiting: 'bg-ink-200',
  }
  const recentEvents = [...history].reverse().slice(0, 3)

  return (
    <Panel className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow">Adaptive orchestration</p>
          <h2 className="mt-1 text-[17px] font-semibold text-ink-900">What the system checked</h2>
          <p className="mt-1 text-[12.5px] text-ink-500">
            Live status from this workflow’s evidence and eligibility checks.
          </p>
        </div>
        {loading && (
          <span className="inline-flex items-center gap-1.5 text-[11.5px] text-primary-700">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Refreshing
          </span>
        )}
      </div>

      <ol className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {stages.map((stage, index) => {
          const Icon = stage.icon
          return (
            <li
              key={stage.title}
              className={cx('rounded-xl border p-3 transition', stateStyles[stage.state])}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <Icon className="h-3.5 w-3.5 text-ink-500" strokeWidth={1.9} />
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">
                    {index + 1}. {stage.title}
                  </span>
                </span>
                <span className={cx('h-1.5 w-1.5 rounded-full', dotStyles[stage.state])} />
              </div>
              <p className="mt-1.5 break-words text-[12px] leading-relaxed text-ink-700">
                {stage.detail}
              </p>
            </li>
          )
        })}
      </ol>

      {recentEvents.length > 0 && (
        <details className="group mt-3">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[11.5px] font-semibold text-ink-500 hover:text-ink-800">
            <ChevronDown className="h-3.5 w-3.5 transition group-open:rotate-180" />
            Recent evidence events ({history.length})
          </summary>
          <ol className="mt-2 space-y-1.5 border-l border-ink-100 pl-3">
            {recentEvents.map((event, index) => {
              const described = describeEvent(event)
              return (
                <li key={`${event.timestamp || 'event'}-${index}`} className="text-[11px] text-ink-500">
                  <span className="font-semibold text-ink-700">{described.title}</span>
                  {described.detail ? ` · ${described.detail}` : ''}
                  <span className="block text-[10px] text-ink-400">
                    {formatDate(event.timestamp, { withTime: true })}
                  </span>
                </li>
              )
            })}
          </ol>
        </details>
      )}
    </Panel>
  )
}

/* --------------------------------------------------------------------
   Documents workspace
-------------------------------------------------------------------- */
function DocumentsWorkspace({
  schemes,
  requiredDocs,
  uploadedFiles,
  validationStatus,
  loading,
  uploadingKey,
  disabled,
  onDrop,
  onRemove,
}) {
  if (loading) {
    return (
      <Panel className="p-5">
        <LoadingBlock label="Loading required documents" />
      </Panel>
    )
  }

  return (
    <div className="space-y-4">
      {schemes.map((scheme) => {
        const id = schemeId(scheme)
        const docs = Object.entries(requiredDocs[id] || {})
        const mandatory = docs.filter(([, info]) => info?.mandatory !== false)
        const verified = mandatory.filter(
          ([docType]) => validationStatus[documentKey(id, docType)]?.status === 'valid',
        ).length

        return (
          <Panel key={id} className="overflow-hidden">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-ink-100 px-5 py-4">
              <div className="min-w-0">
                <p className="eyebrow">Scheme documents</p>
                <h2 className="mt-1 text-[15px] font-semibold text-ink-900">{schemeName(scheme)}</h2>
                <p className="mt-0.5 text-[11.5px] text-ink-500">
                  {mandatory.length
                    ? `${verified} of ${mandatory.length} mandatory document${
                        mandatory.length === 1 ? '' : 's'
                      } verified`
                    : 'No document requirements were returned for this scheme.'}
                </p>
              </div>
              <Badge tone={verified === mandatory.length && mandatory.length ? 'success' : 'neutral'}>
                {mandatory.length ? `${verified}/${mandatory.length} verified` : 'No requirements'}
              </Badge>
            </div>

            {docs.length === 0 ? (
              <p className="px-5 py-6 text-[12.5px] text-ink-500">
                This scheme did not return a document checklist.
              </p>
            ) : (
              <ul className="divide-y divide-ink-100">
                {docs.map(([docType, docInfo]) => {
                  const key = documentKey(id, docType)
                  const file = uploadedFiles[key]
                  const validation = validationStatus[key]
                  const isUploading = uploadingKey === key
                  const isMandatory = docInfo?.mandatory !== false

                  return (
                    <li key={docType} className="px-5 py-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-[13.5px] font-semibold text-ink-900">
                              {titleCase(docType)}
                            </h3>
                            {isMandatory ? (
                              <Badge tone="warning">Required</Badge>
                            ) : (
                              <Badge tone="neutral">Optional</Badge>
                            )}
                            {statusBadge(validation)}
                          </div>
                          {docInfo?.description && (
                            <p className="mt-1 max-w-xl text-[11.5px] leading-relaxed text-ink-500">
                              {docInfo.description}
                            </p>
                          )}
                        </div>
                        {file && (
                          <button
                            type="button"
                            onClick={() => onRemove(id, docType)}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-ink-400 transition hover:bg-rose-50 hover:text-rose-600"
                            title="Remove this file from the current view"
                          >
                            <X className="h-3 w-3" /> Remove
                          </button>
                        )}
                      </div>

                      <div className="mt-3">
                        {file ? (
                          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-ink-100 bg-surface-tint/60 px-3.5 py-3">
                            <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-ink-100 bg-white text-primary-700">
                              {isUploading ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <FileText className="h-4 w-4" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-[12.5px] font-semibold text-ink-800">
                                {file.name}
                              </p>
                              <p className="text-[10.5px] text-ink-400">
                                {isUploading
                                  ? 'Reading and comparing the document…'
                                  : `${Math.max(1, Math.round(file.size / 1024))} KB · ${
                                      file.type || 'file'
                                    }`}
                              </p>
                            </div>
                          </div>
                        ) : (
                          <Dropzone
                            onDrop={(files) => onDrop(files, docType, id)}
                            disabled={Boolean(uploadingKey) || disabled}
                          />
                        )}
                      </div>

                      {validation && (
                        <div className="mt-3 space-y-3 border-t border-ink-100 pt-3">
                          {validation.status === 'valid' ? (
                            (validation.extracted_evidence || []).length > 0 ? (
                              <div>
                                <p className="eyebrow">Extracted evidence</p>
                                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                                  {validation.extracted_evidence.map((observation, index) => (
                                    <ExtractedValueCard
                                      key={`${observation.attribute}-${index}`}
                                      observation={observation}
                                    />
                                  ))}
                                </div>
                              </div>
                            ) : (
                              <p className="rounded-lg border border-ink-100 bg-surface-tint px-3 py-2 text-[11.5px] leading-relaxed text-ink-500">
                                The document type was recognised, but no supported income, age,
                                date-of-birth or state value was extracted.
                              </p>
                            )
                          ) : (
                            <p className="flex items-start gap-2 rounded-lg border border-rose-100 bg-rose-50 px-3 py-2 text-[11.5px] leading-relaxed text-rose-700">
                              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                              The document could not be verified. Check that it is the correct
                              document type and that the scan is readable.
                            </p>
                          )}

                          {(validation.reconciliation?.attributes || []).length > 0 && (
                            <div>
                              <p className="eyebrow">Profile vs document</p>
                              <div className="mt-2">
                                <ComparisonList
                                  attributes={validation.reconciliation.attributes}
                                  emptyLabel="No comparable attributes were found in this document."
                                />
                              </div>
                            </div>
                          )}

                          {(validation.decision_relevance?.schemes || []).length > 0 && (
                            <div>
                              <p className="eyebrow">Effect on eligibility</p>
                              <div className="mt-2 space-y-2">
                                {validation.decision_relevance.schemes.map((item) => (
                                  <DecisionRelevanceRow key={item.scheme_id} item={item} />
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </Panel>
        )
      })}
    </div>
  )
}

function Dropzone({ onDrop, disabled }) {
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    maxFiles: 1,
    maxSize: MAX_FILE_SIZE,
    disabled,
  })

  return (
    <div
      {...getRootProps()}
      className={cx(
        'group flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-6 text-center transition duration-200',
        isDragActive
          ? 'border-primary-400 bg-primary-50'
          : 'border-ink-200 bg-surface-tint/40 hover:border-primary-300 hover:bg-primary-50/40',
        disabled && 'cursor-not-allowed opacity-60 hover:border-ink-200 hover:bg-surface-tint/40',
      )}
    >
      <input {...getInputProps()} />
      <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-ink-100 bg-white text-primary-700 shadow-soft transition group-hover:border-primary-200">
        <Upload className="h-4 w-4" strokeWidth={1.8} />
      </span>
      <p className="mt-2 text-[12.5px] font-semibold text-ink-700">
        {isDragActive ? 'Drop to analyse' : 'Drop a file or click to browse'}
      </p>
      <p className="mt-0.5 text-[10.5px] text-ink-400">PDF, JPG or PNG · max 5 MB</p>
    </div>
  )
}

/* --------------------------------------------------------------------
   Adaptive steps
-------------------------------------------------------------------- */
function StepShell({ tone = 'primary', icon: Icon, eyebrow, title, description, children }) {
  const tones = {
    primary: 'border-primary-100 bg-primary-50/40',
    warning: 'border-amber-200 bg-amber-50/60',
    danger: 'border-rose-200 bg-rose-50/60',
    success: 'border-emerald-200 bg-emerald-50/60',
  }
  const iconTones = {
    primary: 'border-primary-200 bg-white text-primary-700',
    warning: 'border-amber-200 bg-white text-amber-700',
    danger: 'border-rose-200 bg-white text-rose-700',
    success: 'border-emerald-200 bg-white text-emerald-700',
  }
  return (
    <section className={cx('rounded-2xl border p-5 shadow-soft', tones[tone])}>
      <div className="flex items-start gap-3">
        <span
          className={cx(
            'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border',
            iconTones[tone],
          )}
        >
          <Icon className="h-[18px] w-[18px]" strokeWidth={1.8} />
        </span>
        <div className="min-w-0">
          <p className="eyebrow">{eyebrow}</p>
          <h2 className="mt-1 text-[17px] font-semibold text-ink-950">{title}</h2>
          {description && (
            <p className="mt-1.5 max-w-2xl text-[12.5px] leading-relaxed text-ink-600">
              {description}
            </p>
          )}
        </div>
      </div>
      <div className="mt-4">{children}</div>
    </section>
  )
}

function ClarificationStep({ action, workflow, attributes, values, onChange, onSubmit, submitting }) {
  return (
    <StepShell
      tone="warning"
      icon={AlertTriangle}
      eyebrow="Adaptive step · Clarification"
      title={
        action === 'request_clarification'
          ? 'Confirm the correct value'
          : 'Some information could not be read'
      }
      description={
        workflow?.action?.reason ||
        'Your response is appended as new evidence. Existing profile and document values are retained.'
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {attributes.map((attribute) => (
          <label key={attribute} className="text-[12.5px] font-semibold text-ink-700">
            {ATTRIBUTE_LABELS[attribute] || titleCase(attribute)}
            <input
              type={['age', 'income', 'monthly_income'].includes(attribute) ? 'number' : 'text'}
              min={['age', 'income', 'monthly_income'].includes(attribute) ? 0 : undefined}
              step={['income', 'monthly_income'].includes(attribute) ? '0.01' : '1'}
              placeholder={
                ['income', 'monthly_income'].includes(attribute)
                  ? 'Enter your own monthly income'
                  : undefined
              }
              value={values[attribute] || ''}
              onChange={(event) => onChange(attribute, event.target.value)}
              className="field"
            />
            {['income', 'monthly_income'].includes(attribute) && (
              <span className="hint">
                Use the applicant’s own income, not a parent or household total.
              </span>
            )}
          </label>
        ))}
      </div>
      <Button className="mt-4" onClick={onSubmit} disabled={submitting}>
        {submitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> Saving evidence…
          </>
        ) : (
          <>
            Submit clarification <ArrowRight className="h-4 w-4" />
          </>
        )}
      </Button>
    </StepShell>
  )
}

function EligibilityStep({
  reevaluation,
  eligible,
  missingDocuments,
  allRejected,
  onUpload,
  onContinue,
  generating,
}) {
  const rejected = reevaluation.rejected_schemes || []
  const unresolved = reevaluation.unresolved_schemes || []

  return (
    <StepShell
      tone="primary"
      icon={RefreshCw}
      eyebrow="Adaptive step · Eligibility agent"
      title="The affected schemes were re-evaluated"
      description="Only the schemes touched by the new evidence were re-checked. The results below come directly from the eligibility engine."
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-emerald-100 bg-white px-3.5 py-3">
          <p className="text-[10.5px] font-semibold uppercase tracking-wide text-emerald-700">
            Eligible
          </p>
          <p className="mt-1 text-2xl font-semibold tabular text-emerald-800">{eligible.length}</p>
          <p className="mt-0.5 text-[11px] text-ink-500">
            {eligible.map((item) => item.scheme_name || item.scheme_id).join(', ') || 'None'}
          </p>
        </div>
        <div className="rounded-xl border border-rose-100 bg-white px-3.5 py-3">
          <p className="text-[10.5px] font-semibold uppercase tracking-wide text-rose-700">
            No longer eligible
          </p>
          <p className="mt-1 text-2xl font-semibold tabular text-rose-800">{rejected.length}</p>
          <p className="mt-0.5 text-[11px] text-ink-500">
            {rejected.map((item) => item.scheme_name || item.scheme_id).join(', ') || 'None'}
          </p>
        </div>
        <div className="rounded-xl border border-amber-100 bg-white px-3.5 py-3">
          <p className="text-[10.5px] font-semibold uppercase tracking-wide text-amber-700">
            Unresolved
          </p>
          <p className="mt-1 text-2xl font-semibold tabular text-amber-800">{unresolved.length}</p>
          <p className="mt-0.5 text-[11px] text-ink-500">
            {unresolved.map((item) => item.scheme_id).join(', ') || 'None'}
          </p>
        </div>
      </div>

      {allRejected ? (
        <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-[12.5px] leading-relaxed text-amber-900">
          None of the schemes in this workflow remains eligible. Guidance is blocked; choose an
          eligible alternative if one was found.
        </p>
      ) : missingDocuments.length > 0 ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3">
          <p className="text-[12.5px] leading-relaxed text-amber-900">
            <span className="font-semibold">Next step · Document agent.</span>{' '}
            {missingDocuments.length} required document
            {missingDocuments.length === 1 ? '' : 's'} still need verification.
          </p>
          <Button size="sm" variant="warning-soft" onClick={onUpload}>
            Continue to upload <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      ) : (
        <Button className="mt-4" onClick={onContinue} disabled={generating}>
          {generating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Preparing guidance…
            </>
          ) : (
            <>
              Continue to application guidance <ArrowRight className="h-4 w-4" />
            </>
          )}
        </Button>
      )}
    </StepShell>
  )
}

function AlternativesStep({ schemes, loading, selectedIds, onToggle, onContinue, submitting }) {
  return (
    <StepShell
      tone="success"
      icon={Sparkles}
      eyebrow="Adaptive step · Alternative discovery"
      title="Choose from eligible alternatives"
      description="The previous scheme was rejected after re-evaluation. These alternatives were checked against your clarified profile."
    >
      {loading ? (
        <LoadingBlock label="Searching eligible alternatives" />
      ) : schemes.length === 0 ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-[12.5px] text-amber-900">
          No eligible alternatives were found. Guidance remains blocked.
        </p>
      ) : (
        <ul className="space-y-2">
          {schemes.map((item) => {
            const id = String(item.scheme_id || item._id)
            const checked = selectedIds.includes(id)
            return (
              <li key={id}>
                <label
                  className={cx(
                    'flex cursor-pointer items-start gap-3 rounded-xl border bg-white p-3.5 transition',
                    checked
                      ? 'border-emerald-300 ring-1 ring-emerald-100'
                      : 'border-ink-100 hover:border-emerald-200',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggle(id)}
                    className="mt-0.5 h-4 w-4 rounded border-ink-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span className="min-w-0">
                    <span className="block text-[13px] font-semibold text-ink-900">
                      {item.scheme_name || id}
                    </span>
                    <span className="mt-0.5 block text-[11.5px] leading-relaxed text-ink-500">
                      {item.description || item.eligibility_text || 'Eligible under the current profile.'}
                    </span>
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
      )}

      {schemes.length > 0 && (
        <Button
          className="mt-4"
          variant="teal"
          onClick={onContinue}
          disabled={submitting || loading || !selectedIds.length}
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Starting workflow…
            </>
          ) : (
            <>
              Continue with selected schemes <ArrowRight className="h-4 w-4" />
            </>
          )}
        </Button>
      )}
    </StepShell>
  )
}

/* --------------------------------------------------------------------
   Right rail
-------------------------------------------------------------------- */
function DecisionSummary({
  workflow,
  workflowMeta,
  actionCopy,
  summary,
  reevaluation,
  unresolved,
  schemes,
  gateChecks,
}) {
  const relevance = workflow?.decision_relevance?.schemes || []
  const reviewRequired = relevance.filter((item) => item.review_required)
  const counts = [
    { key: 'consistent', label: 'Agree', tone: 'text-emerald-700' },
    { key: 'benign', label: 'Minor', tone: 'text-sky-700' },
    { key: 'conflicting', label: 'Conflict', tone: 'text-rose-700' },
    { key: 'not_comparable', label: 'Not comparable', tone: 'text-amber-700' },
    { key: 'missing', label: 'Missing', tone: 'text-amber-700' },
  ].filter((item) => summary[item.key])

  return (
    <Panel className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="eyebrow">Decision status</p>
          <p className="mt-1 text-[13.5px] font-semibold text-ink-900">
            {actionCopy?.title || workflowMeta.label}
          </p>
        </div>
        <Badge tone={workflowMeta.tone} dot>
          {workflowMeta.label}
        </Badge>
      </div>

      {actionCopy?.description && (
        <p className="mt-2 text-[11.5px] leading-relaxed text-ink-500">{actionCopy.description}</p>
      )}

      <div className="mt-4 grid grid-cols-2 gap-2">
        <div className="rounded-lg border border-ink-100 bg-surface-tint/60 px-2.5 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-400">Extracted</p>
          <p className="mt-0.5 text-lg font-semibold tabular text-ink-900">
            {(workflow?.extracted_evidence || []).length}
          </p>
        </div>
        <div className="rounded-lg border border-ink-100 bg-surface-tint/60 px-2.5 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-400">Compared</p>
          <p className="mt-0.5 text-lg font-semibold tabular text-ink-900">{summary.total || 0}</p>
        </div>
      </div>

      {counts.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {counts.map((item) => (
            <span
              key={item.key}
              className={cx(
                'rounded-md border border-ink-100 bg-white px-2 py-1 text-[10.5px] font-semibold',
                item.tone,
              )}
            >
              {summary[item.key]} {item.label}
            </span>
          ))}
        </div>
      )}

      {relevance.length > 0 && (
        <div className="mt-3 rounded-lg border border-ink-100 bg-white px-2.5 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-400">
            Eligibility impact
          </p>
          <p className="mt-0.5 text-[11.5px] text-ink-600">
            {reviewRequired.length
              ? `${reviewRequired.length} scheme(s) could not be fully assessed with the available rules`
              : 'No decision-changing difference was found'}
          </p>
        </div>
      )}

      {reevaluation && (
        <div className="mt-3 rounded-lg border border-ink-100 bg-white px-2.5 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-400">
            After re-evaluation
          </p>
          <p className="mt-0.5 text-[11.5px] text-ink-600">
            {reevaluation.eligible_schemes?.length || 0} eligible ·{' '}
            {reevaluation.rejected_schemes?.length || 0} not eligible
            {unresolved.length ? ` · ${unresolved.length} unresolved` : ''}
          </p>
        </div>
      )}

      <div className="mt-4 border-t border-ink-100 pt-3">
        <p className="eyebrow">Guidance gate</p>
        <ul className="mt-2 space-y-2">
          {gateChecks.map((check) => (
            <li key={check.label} className="flex items-start gap-2">
              <span
                className={cx(
                  'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
                  check.done
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-600'
                    : 'border-ink-200 bg-white text-ink-300',
                )}
              >
                {check.done ? (
                  <Check className="h-2.5 w-2.5" strokeWidth={3} />
                ) : (
                  <Clock3 className="h-2.5 w-2.5" />
                )}
              </span>
              <span className="min-w-0">
                <span
                  className={cx(
                    'block text-[11.5px] font-semibold',
                    check.done ? 'text-ink-800' : 'text-ink-500',
                  )}
                >
                  {check.label}
                </span>
                <span className="block text-[10.5px] text-ink-400">{check.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-4 border-t border-ink-100 pt-3">
        <p className="eyebrow">Schemes in this workflow</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {(schemes || []).map((scheme) => (
            <span
              key={schemeId(scheme)}
              className="rounded-md border border-ink-100 bg-surface-tint px-2 py-1 text-[10.5px] text-ink-600"
            >
              {schemeName(scheme)}
            </span>
          ))}
        </div>
      </div>
    </Panel>
  )
}

function HistoryPanel({ workflows, selected, onSelect, onClose }) {
  return (
    <Panel className="p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="eyebrow">Saved workflows</p>
          <p className="mt-1 text-[12.5px] font-semibold text-ink-800">
            {workflows.length} on record
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-ink-400 transition hover:bg-ink-50 hover:text-ink-700"
          aria-label="Close workflow history"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {workflows.length === 0 ? (
        <p className="mt-3 text-[11.5px] text-ink-500">No workflows found.</p>
      ) : (
        <ul className="mt-3 max-h-64 space-y-1.5 overflow-auto scrollbar-thin">
          {workflows.map((item) => (
            <li key={item.workflow_id}>
              <button
                type="button"
                onClick={() => onSelect(item.workflow_id)}
                className="w-full rounded-lg border border-ink-100 bg-white px-2.5 py-2 text-left transition hover:border-primary-200 hover:bg-primary-50/40"
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] text-ink-500">{item.workflow_id}</span>
                  <Badge tone={WORKFLOW_STATUS[item.status]?.tone || 'neutral'}>
                    {WORKFLOW_STATUS[item.status]?.label || titleCase(item.status || 'unknown')}
                  </Badge>
                </span>
                <span className="mt-1 block truncate text-[10.5px] text-ink-400">
                  {(item.scheme_ids || []).join(', ')}
                </span>
                {item.updated_at && (
                  <span className="mt-0.5 block text-[10px] text-ink-300">
                    {relativeTime(item.updated_at)}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}

      {selected && (
        <div className="mt-3 border-t border-ink-100 pt-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11.5px] font-semibold text-ink-800">Selected workflow</p>
            <Badge tone={WORKFLOW_STATUS[selected.status]?.tone || 'neutral'}>
              {WORKFLOW_STATUS[selected.status]?.label || titleCase(selected.status || 'unknown')}
            </Badge>
          </div>
          <p className="mt-1 text-[10.5px] text-ink-400">
            {(selected.scheme_ids || []).join(' · ') || 'No schemes'}
          </p>
          <div className="mt-2">
            <EvidenceTimeline events={selected.evidence_history || []} limit={4} />
          </div>
        </div>
      )}
    </Panel>
  )
}
