import { useEffect } from 'react'
import { BrowserRouter as Router, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import Header from './components/Header'
import Footer from './components/Footer'
import HomePage from './components/Home/HomePage'
import ProfilePage from './components/Profile/ProfilePage'
import SchemesPage from './components/RelevantSchemes/SchemesPage'
import EligibleSchemesPage from './components/EligibleSchemes/EligibleSchemesPage'
import DocumentValidationPage from './components/DocumentValidation/DocumentValidationPage'
import GuidancePage from './components/PathwayGeneration/GuidancePage'
import GeographicalMap from './components/GeographicalMap'
import Dashboard from './components/Dashboard'
import SystemUIPage from './components/SystemUI/SystemUIPage'
import ActivityDrawer from './components/ui/ActivityDrawer'
import JourneyRail from './components/ui/JourneyRail'
import { AppProvider, useApp } from './context/AppContext'
import { supportsSystemView } from './lib/systemView'

const RAIL_ROUTES = ['/relevant-schemes', '/eligible-schemes', '/documents', '/guidance']

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [pathname])
  return null
}

function AppShell() {
  const location = useLocation()
  const { hasProfile, selectedSchemes, eligibleSchemes, viewMode, setViewMode } = useApp()
  const showRail = RAIL_ROUTES.includes(location.pathname) && viewMode !== 'system'

  useEffect(() => {
    if (viewMode === 'system' && !supportsSystemView(location.pathname)) {
      setViewMode('citizen')
    }
  }, [location.pathname, viewMode, setViewMode])

  return (
    <div className="flex min-h-screen flex-col bg-surface">
      <ScrollToTop />
      <Header />
      {showRail && <JourneyRail />}
      <main className="flex-1">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route
            path="/relevant-schemes"
            element={hasProfile ? <SchemesPage /> : <Navigate to="/profile" replace />}
          />
          <Route
            path="/eligible-schemes"
            element={hasProfile ? <EligibleSchemesPage /> : <Navigate to="/profile" replace />}
          />
          <Route
            path="/documents"
            element={
              hasProfile && selectedSchemes.length > 0 ? (
                <DocumentValidationPage />
              ) : (
                <Navigate to={hasProfile ? '/eligible-schemes' : '/profile'} replace />
              )
            }
          />
          <Route
            path="/guidance"
            element={
              hasProfile && eligibleSchemes.length > 0 ? (
                <GuidancePage />
              ) : (
                <Navigate to={hasProfile ? '/eligible-schemes' : '/profile'} replace />
              )
            }
          />
          <Route path="/map" element={<GeographicalMap />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/system-ui" element={<SystemUIPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <Footer />
      <ActivityDrawer />
    </div>
  )
}

function App() {
  return (
    <AppProvider>
      <Router>
        <AppShell />
      </Router>
    </AppProvider>
  )
}

export default App
