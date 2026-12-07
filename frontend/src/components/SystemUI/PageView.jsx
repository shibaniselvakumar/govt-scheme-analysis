import { useEffect } from 'react'
import { useApp } from '../../context/AppContext'

/**
 * Keeps the citizen page mounted while the page-level system view is open.
 * This preserves in-progress form and evidence state when the mode changes.
 */
export default function PageView({ system, children }) {
  const { viewMode } = useApp()
  const showSystem = viewMode === 'system' && Boolean(system)

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [viewMode])

  return (
    <>
      <div className={showSystem ? 'hidden' : undefined}>{children}</div>
      {showSystem && system}
    </>
  )
}
