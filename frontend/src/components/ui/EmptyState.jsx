import { cx } from '../../lib/cx'

export function EmptyState({ icon: Icon, title, description, action, className }) {
  return (
    <div
      className={cx(
        'flex flex-col items-center justify-center rounded-2xl border border-dashed border-ink-200 bg-white/60 px-6 py-14 text-center',
        className,
      )}
    >
      {Icon && (
        <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-ink-100 bg-surface-tint text-ink-400">
          <Icon className="h-5 w-5" strokeWidth={1.8} />
        </span>
      )}
      <h3 className="text-[15px] font-semibold text-ink-800">{title}</h3>
      {description && <p className="mt-1.5 max-w-md text-[13px] leading-relaxed text-ink-500">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export function Skeleton({ className }) {
  return <div className={cx('skeleton', className)} />
}

export function LoadingBlock({ label = 'Loading' }) {
  return (
    <div className="flex items-center gap-3 text-sm text-ink-500">
      <span className="relative flex h-5 w-5 items-center justify-center">
        <span className="absolute h-5 w-5 animate-ping rounded-full bg-primary-200 opacity-60" />
        <span className="h-2.5 w-2.5 rounded-full bg-primary-700" />
      </span>
      {label}
    </div>
  )
}

export default EmptyState
