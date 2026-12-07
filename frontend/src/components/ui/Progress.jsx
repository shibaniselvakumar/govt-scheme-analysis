import { cx } from '../../lib/cx'

const tones = {
  primary: 'bg-primary-700',
  teal: 'bg-teal-600',
  success: 'bg-emerald-600',
  warning: 'bg-amber-500',
  danger: 'bg-rose-500',
  ink: 'bg-ink-800',
}

export function ProgressBar({ value = 0, tone = 'primary', className, trackClassName }) {
  const safe = Math.max(0, Math.min(100, Number(value) || 0))
  return (
    <div
      className={cx('h-1.5 w-full overflow-hidden rounded-full bg-ink-100', trackClassName)}
      role="progressbar"
      aria-valuenow={Math.round(safe)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={cx('h-full rounded-full transition-all duration-700 ease-out-expo', tones[tone] || tones.primary, className)}
        style={{ width: `${safe}%` }}
      />
    </div>
  )
}

export function ProgressRing({ value = 0, size = 76, stroke = 6, tone = '#2A3482', children }) {
  const safe = Math.max(0, Math.min(100, Number(value) || 0))
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const offset = circumference - (safe / 100) * circumference
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#E7EAF2" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={tone}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-700 ease-out-expo"
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-sm font-semibold tabular text-ink-900">
        {children ?? `${Math.round(safe)}%`}
      </span>
    </div>
  )
}

export function StepDots({ total = 4, current = 0, className }) {
  return (
    <div className={cx('flex items-center gap-1.5', className)} aria-hidden="true">
      {Array.from({ length: total }).map((_, index) => (
        <span
          key={index}
          className={cx(
            'h-1.5 rounded-full transition-all duration-300',
            index === current ? 'w-6 bg-primary-700' : index < current ? 'w-1.5 bg-primary-400' : 'w-1.5 bg-ink-200',
          )}
        />
      ))}
    </div>
  )
}

export default ProgressBar
