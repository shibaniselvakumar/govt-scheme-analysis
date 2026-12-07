import { Link, useLocation } from 'react-router-dom'
import { Check, UserRound, Search, Scale, FileStack, Route } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { cx } from '../../lib/cx'

const STEPS = [
  { key: 'profile', label: 'Profile', hint: 'Your circumstances', path: '/profile', icon: UserRound },
  { key: 'discover', label: 'Discover', hint: 'Relevant schemes', path: '/relevant-schemes', icon: Search },
  { key: 'eligibility', label: 'Eligibility', hint: 'Rule-based checks', path: '/eligible-schemes', icon: Scale },
  { key: 'evidence', label: 'Evidence', hint: 'Documents & review', path: '/documents', icon: FileStack },
  { key: 'guidance', label: 'Guidance', hint: 'Application plan', path: '/guidance', icon: Route },
]

export default function JourneyRail() {
  const location = useLocation()
  const { hasProfile, selectedSchemes, eligibleSchemes, guidanceData, workflow } = useApp()

  const allowed = {
    profile: true,
    discover: hasProfile,
    eligibility: hasProfile,
    evidence: hasProfile && selectedSchemes.length > 0,
    guidance: hasProfile && eligibleSchemes.length > 0,
  }

  const completed = {
    profile: hasProfile,
    discover: eligibleSchemes.length > 0,
    eligibility: selectedSchemes.length > 0,
    evidence: Boolean(guidanceData?.length) || workflow?.status === 'complete',
    guidance: false,
  }

  const activeIndex = Math.max(
    0,
    STEPS.findIndex((step) => location.pathname === step.path),
  )

  return (
    <div className="border-b border-ink-100 bg-white/70 backdrop-blur">
      <div className="container-page">
        <nav aria-label="Application journey" className="scrollbar-thin flex items-stretch gap-1 overflow-x-auto py-2.5">
          {STEPS.map((step, index) => {
            const isActive = location.pathname === step.path
            const isComplete = completed[step.key]
            const isAllowed = allowed[step.key]
            const Icon = step.icon
            const content = (
              <span
                className={cx(
                  'group flex min-w-[124px] items-center gap-2.5 rounded-xl px-3 py-2 transition duration-200',
                  isActive ? 'bg-primary-900 text-white shadow-soft' : isAllowed ? 'text-ink-600 hover:bg-ink-50' : 'text-ink-300',
                )}
              >
                <span
                  className={cx(
                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border text-[11px] font-semibold',
                    isActive
                      ? 'border-white/20 bg-white/10 text-white'
                      : isComplete
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'border-ink-200 bg-white text-ink-400',
                  )}
                >
                  {isComplete && !isActive ? (
                    <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                  ) : (
                    <Icon className="h-3.5 w-3.5" strokeWidth={2} />
                  )}
                </span>
                <span className="min-w-0 text-left">
                  <span className="block text-[12.5px] font-semibold leading-tight">{step.label}</span>
                  <span
                    className={cx(
                      'block truncate text-[10.5px] leading-tight',
                      isActive ? 'text-primary-100/80' : isAllowed ? 'text-ink-400' : 'text-ink-300',
                    )}
                  >
                    {step.hint}
                  </span>
                </span>
              </span>
            )

            return (
              <div key={step.key} className="flex items-center">
                {index > 0 && (
                  <span
                    aria-hidden="true"
                    className={cx('mx-0.5 h-px w-3', index <= activeIndex ? 'bg-primary-300' : 'bg-ink-200')}
                  />
                )}
                {isAllowed ? (
                  <Link to={step.path} aria-current={isActive ? 'step' : undefined}>
                    {content}
                  </Link>
                ) : (
                  <span title="Complete the previous step to unlock" aria-disabled="true">
                    {content}
                  </span>
                )}
              </div>
            )
          })}
        </nav>
      </div>
    </div>
  )
}
