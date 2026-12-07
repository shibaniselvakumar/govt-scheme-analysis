import { cx } from '../../lib/cx'

const tones = {
  neutral: 'border-ink-200 bg-white text-ink-600',
  primary: 'border-primary-200 bg-primary-50 text-primary-800',
  teal: 'border-teal-200 bg-teal-50 text-teal-800',
  success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  warning: 'border-amber-200 bg-amber-50 text-amber-800',
  danger: 'border-rose-200 bg-rose-50 text-rose-700',
  info: 'border-sky-200 bg-sky-50 text-sky-800',
  ink: 'border-ink-700 bg-ink-900 text-white',
}

const dots = {
  neutral: 'bg-ink-300',
  primary: 'bg-primary-500',
  teal: 'bg-teal-500',
  success: 'bg-emerald-500',
  warning: 'bg-amber-500',
  danger: 'bg-rose-500',
  info: 'bg-sky-500',
  ink: 'bg-white',
}

export function Badge({ tone = 'neutral', dot = false, className, children }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-[0.01em]',
        tones[tone] || tones.neutral,
        className,
      )}
    >
      {dot && <span className={cx('h-1.5 w-1.5 rounded-full', dots[tone] || dots.neutral)} />}
      {children}
    </span>
  )
}

export function Tag({ className, children }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-md border border-ink-100 bg-surface-tint px-2 py-1 text-[11px] font-medium text-ink-600',
        className,
      )}
    >
      {children}
    </span>
  )
}

export default Badge
