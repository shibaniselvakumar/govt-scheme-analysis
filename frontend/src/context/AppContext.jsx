import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'

const AppContext = createContext(null)

const STORAGE_KEY = 'schemelens.profile.v1'

const readStoredProfile = () => {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

const makeId = () =>
  (typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`)

export function AppProvider({ children }) {
  const [userProfile, setUserProfile] = useState(() => readStoredProfile())
  const [selectedSchemes, setSelectedSchemes] = useState([])
  const [eligibleSchemes, setEligibleSchemes] = useState([])
  const [eligibilityOutputs, setEligibilityOutputs] = useState({})
  const [guidanceData, setGuidanceData] = useState([])
  const [workflowId, setWorkflowId] = useState(null)
  const [workflow, setWorkflow] = useState(null)
  const [systemSnapshot, setSystemSnapshot] = useState(null)
  const [discovery, setDiscovery] = useState(null)
  const [eligibilityRun, setEligibilityRun] = useState(null)
  const [activity, setActivity] = useState([])
  const [activityOpen, setActivityOpen] = useState(false)
  // 'citizen' is the default product view. 'system' exposes the same backend
  // values in an operator-oriented layout. It is never used to change data.
  const [viewMode, setViewMode] = useState('citizen')

  useEffect(() => {
    try {
      if (userProfile) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(userProfile))
      else sessionStorage.removeItem(STORAGE_KEY)
    } catch {
      /* session storage may be unavailable */
    }
  }, [userProfile])

  const addActivity = useCallback((eventOrEvents) => {
    const events = Array.isArray(eventOrEvents) ? eventOrEvents : [eventOrEvents]
    const prepared = events
      .filter(Boolean)
      .map((event) => ({
        id: event.id || makeId(),
        timestamp: event.timestamp || new Date().toISOString(),
        status: event.status || 'complete',
        ...event,
      }))
    if (!prepared.length) return
    setActivity((previous) => {
      const seen = new Set(previous.map((item) => item.id))
      const next = prepared.filter((item) => !seen.has(item.id))
      return [...next, ...previous].slice(0, 60)
    })
  }, [])

  const clearActivity = useCallback(() => setActivity([]), [])

  const applyEligibilityUpdate = useCallback((results) => {
    const eligibleUpdates = results?.eligible_schemes || []
    const rejectedUpdates = results?.rejected_schemes || []
    const rejectedIds = new Set(rejectedUpdates.map((item) => String(item.scheme_id || item._id)))
    const merge = (existing) => {
      const replacements = new Map(
        eligibleUpdates.map((item) => [String(item.scheme_id || item._id), item]),
      )
      const merged = existing
        .filter((item) => !rejectedIds.has(String(item.scheme_id || item._id)))
        .map((item) => ({
          ...item,
          ...(replacements.get(String(item.scheme_id || item._id)) || {}),
        }))
      const present = new Set(merged.map((item) => String(item.scheme_id || item._id)))
      eligibleUpdates.forEach((item) => {
        const id = String(item.scheme_id || item._id)
        if (!present.has(id)) merged.push(item)
      })
      return merged
    }
    setEligibleSchemes(merge)
    setSelectedSchemes((previous) => {
      const byId = new Map(
        eligibleUpdates.map((item) => [String(item.scheme_id || item._id), item]),
      )
      return previous.map((item) => ({
        ...item,
        ...(byId.get(String(item.scheme_id || item._id)) || {}),
      }))
    })
    if (results?.workflow_id) setWorkflowId(results.workflow_id)
  }, [])

  const value = useMemo(
    () => ({
      userProfile,
      setUserProfile,
      selectedSchemes,
      setSelectedSchemes,
      eligibleSchemes,
      setEligibleSchemes,
      eligibilityOutputs,
      setEligibilityOutputs,
      guidanceData,
      setGuidanceData,
      workflowId,
      setWorkflowId,
      workflow,
      setWorkflow,
      systemSnapshot,
      setSystemSnapshot,
      discovery,
      setDiscovery,
      eligibilityRun,
      setEligibilityRun,
      viewMode,
      setViewMode,
      activity,
      addActivity,
      clearActivity,
      activityOpen,
      setActivityOpen,
      applyEligibilityUpdate,
      hasProfile: Boolean(userProfile),
    }),
    [
      userProfile,
      selectedSchemes,
      eligibleSchemes,
      eligibilityOutputs,
      guidanceData,
      workflowId,
      workflow,
      systemSnapshot,
      discovery,
      eligibilityRun,
      viewMode,
      activity,
      addActivity,
      clearActivity,
      activityOpen,
      applyEligibilityUpdate,
    ],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const context = useContext(AppContext)
  if (!context) throw new Error('useApp must be used inside AppProvider')
  return context
}
