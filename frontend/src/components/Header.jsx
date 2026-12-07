import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Activity, ChevronDown, Cpu, Focus, Menu, UserRound, X } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { cx } from '../lib/cx'
import { initials } from '../lib/format'
import { supportsSystemView } from '../lib/systemView'

const NAV = [
  { to: '/', label: 'Home', exact: true },
  { to: '/relevant-schemes', label: 'Discover' },
  { to: '/eligible-schemes', label: 'Eligibility' },
  { to: '/guidance', label: 'Guidance' },
  { to: '/map', label: 'Map' },
]

export default function Header() {
  const location = useLocation()
  const { userProfile, activity, setActivityOpen, viewMode, setViewMode } = useApp()
  const [open, setOpen] = useState(false)
  const canSwitchView = supportsSystemView(location.pathname)
  const systemMode = viewMode === 'system'

  const isActive = (item) =>
    item.exact ? location.pathname === item.to : location.pathname.startsWith(item.to)

  return (
    <header className="sticky top-0 z-50 border-b border-ink-100/90 bg-white/85 backdrop-blur-xl">
      <div className="container-page">
        <div className="flex h-16 items-center justify-between gap-4">
          <Link to="/" className="group flex items-center gap-2.5" onClick={() => setOpen(false)}>
            <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-primary-900 text-white shadow-[0_8px_18px_-10px_rgba(33,42,102,0.9)]">
              <Focus className="h-[18px] w-[18px]" strokeWidth={1.9} />
              <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full border-2 border-white bg-teal-400" />
            </span>
            <span className="leading-none">
              <span className="block text-[16px] font-semibold tracking-[-0.015em] text-ink-950">SchemeLens</span>
              <span className="mt-1 block text-[9.5px] font-medium uppercase tracking-[0.14em] text-ink-400">
                Citizen assistance
              </span>
            </span>
          </Link>

          <nav className="hidden items-center gap-1 lg:flex" aria-label="Main">
            {NAV.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={cx(
                  'relative rounded-lg px-3 py-2 text-[13px] font-medium transition',
                  isActive(item) ? 'text-ink-950' : 'text-ink-500 hover:bg-ink-50 hover:text-ink-800',
                )}
              >
                {item.label}
                {isActive(item) && (
                  <span className="absolute inset-x-3 -bottom-[13px] h-[2px] rounded-full bg-primary-700" />
                )}
              </Link>
            ))}
            <Link
              to="/dashboard"
              className={cx(
                'ml-1 rounded-lg px-3 py-2 text-[13px] font-medium transition',
                location.pathname === '/dashboard'
                  ? 'text-ink-950'
                  : 'text-ink-500 hover:bg-ink-50 hover:text-ink-800',
              )}
            >
              My journey
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            {canSwitchView && (
              <button
                type="button"
                onClick={() => setViewMode(systemMode ? 'citizen' : 'system')}
                aria-pressed={systemMode}
                aria-label={systemMode ? 'Switch to citizen view' : 'Switch to system view'}
                title={systemMode ? 'Return to the citizen view' : 'Inspect the backend system view for this page'}
                className={cx(
                  'inline-flex items-center gap-2 rounded-xl border px-2.5 py-2 text-[12px] font-semibold shadow-soft transition',
                  systemMode
                    ? 'border-primary-200 bg-primary-50 text-primary-800 hover:bg-primary-100'
                    : 'border-ink-200 bg-white text-ink-600 hover:border-ink-300 hover:text-ink-900',
                )}
              >
                {systemMode ? (
                  <UserRound className="h-4 w-4" strokeWidth={2} />
                ) : (
                  <Cpu className="h-4 w-4 text-teal-600" strokeWidth={2} />
                )}
                <span className="hidden xl:inline">{systemMode ? 'Citizen' : 'System'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActivityOpen(true)}
              className="group inline-flex items-center gap-2 rounded-xl border border-ink-200 bg-white px-2.5 py-2 text-[12px] font-semibold text-ink-600 shadow-soft transition hover:border-ink-300 hover:text-ink-900"
            >
              <span className="relative flex h-4 w-4 items-center justify-center">
                <Activity className="h-4 w-4 text-teal-600" strokeWidth={2} />
                {activity.length > 0 && (
                  <span className="absolute -right-1 -top-1 h-1.5 w-1.5 rounded-full bg-teal-500 ring-2 ring-white" />
                )}
              </span>
              <span className="hidden sm:inline">Activity</span>
              <span className="rounded-md bg-surface-tint px-1.5 py-0.5 text-[10px] tabular text-ink-500">
                {activity.length}
              </span>
            </button>

            {userProfile ? (
              <Link
                to="/profile"
                className="group hidden items-center gap-2 rounded-xl border border-ink-200 bg-white py-1.5 pl-1.5 pr-3 shadow-soft transition hover:border-ink-300 sm:flex"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary-100 text-[11px] font-bold text-primary-800">
                  {initials(userProfile.name)}
                </span>
                <span className="max-w-[110px] truncate text-[12px] font-semibold text-ink-700">
                  {userProfile.name?.split(' ')[0] || 'Profile'}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-ink-400" />
              </Link>
            ) : (
              <Link
                to="/profile"
                className="hidden rounded-xl bg-primary-900 px-3.5 py-2 text-[12.5px] font-semibold text-white shadow-soft transition hover:bg-primary-800 sm:inline-flex"
              >
                Start
              </Link>
            )}

            <button
              type="button"
              aria-label={open ? 'Close menu' : 'Open menu'}
              aria-expanded={open}
              onClick={() => setOpen((value) => !value)}
              className="rounded-lg p-2 text-ink-500 transition hover:bg-ink-50 hover:text-ink-900 lg:hidden"
            >
              {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </div>

      {open && (
        <div className="border-t border-ink-100 bg-white px-5 py-3 lg:hidden">
          <nav className="grid gap-1" aria-label="Mobile">
            {[...NAV, { to: '/dashboard', label: 'My journey' }].map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setOpen(false)}
                className={cx(
                  'rounded-lg px-3 py-2.5 text-sm font-medium',
                  isActive(item) ? 'bg-primary-50 text-primary-800' : 'text-ink-600 hover:bg-ink-50',
                )}
              >
                {item.label}
              </Link>
            ))}
            <Link
              to="/profile"
              onClick={() => setOpen(false)}
              className="mt-1 rounded-lg border border-ink-200 px-3 py-2.5 text-sm font-semibold text-ink-700"
            >
              {userProfile ? 'View eligibility profile' : 'Build eligibility profile'}
            </Link>
            {canSwitchView && (
              <button
                type="button"
                onClick={() => {
                  setViewMode(systemMode ? 'citizen' : 'system')
                  setOpen(false)
                }}
                className="mt-1 flex items-center justify-between gap-2 rounded-lg border border-ink-200 px-3 py-2.5 text-sm font-semibold text-ink-700"
              >
                <span className="flex items-center gap-2">
                  {systemMode ? <UserRound className="h-4 w-4" /> : <Cpu className="h-4 w-4" />}
                  {systemMode ? 'Return to citizen view' : 'Open system view'}
                </span>
                <span className="text-[10px] font-medium uppercase tracking-wide text-ink-400">
                  {systemMode ? 'Citizen' : 'System'}
                </span>
              </button>
            )}
          </nav>
        </div>
      )}
    </header>
  )
}
