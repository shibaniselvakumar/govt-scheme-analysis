import { cx } from '../../lib/cx'

export function Panel({ as: Tag = 'section', className, children, ...props }) {
  return (
    <Tag className={cx('panel', className)} {...props}>
      {children}
    </Tag>
  )
}

export function PanelHeader({ icon: Icon, eyebrow, title, description, action, className }) {
  return (
    <div className={cx('flex flex-wrap items-start justify-between gap-4', className)}>
      <div className="flex min-w-0 items-start gap-3">
        {Icon && (
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-ink-100 bg-surface-tint text-primary-700">
            <Icon className="h-[18px] w-[18px]" strokeWidth={1.8} />
          </span>
        )}
        <div className="min-w-0">
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
          <h2 className={cx('text-[17px] font-semibold text-ink-900', eyebrow && 'mt-1')}>
            {title}
          </h2>
          {description && (
            <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-ink-500">{description}</p>
          )}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}

export function SectionHeading({ eyebrow, title, description, action, className }) {
  return (
    <div className={cx('flex flex-wrap items-end justify-between gap-5', className)}>
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h2 className="mt-2 text-display-md text-ink-950">{title}</h2>
        {description && (
          <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-ink-500">{description}</p>
        )}
      </div>
      {action}
    </div>
  )
}

export default Panel
