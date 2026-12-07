import { forwardRef } from 'react'
import { cx } from '../../lib/cx'

const base =
  'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition duration-200 ease-out-expo focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50'

const variants = {
  primary:
    'bg-primary-900 text-white shadow-[0_10px_24px_-14px_rgba(33,42,102,0.9)] hover:bg-primary-800 active:translate-y-px',
  secondary:
    'border border-ink-200 bg-white text-ink-800 shadow-soft hover:border-ink-300 hover:bg-surface-tint active:translate-y-px',
  ghost: 'text-ink-600 hover:bg-ink-50 hover:text-ink-900',
  subtle: 'bg-primary-50 text-primary-800 hover:bg-primary-100',
  teal: 'bg-teal-700 text-white shadow-[0_10px_24px_-14px_rgba(23,88,83,0.9)] hover:bg-teal-600 active:translate-y-px',
  danger: 'bg-rose-600 text-white hover:bg-rose-700 active:translate-y-px',
  'danger-soft': 'bg-rose-50 text-rose-700 hover:bg-rose-100',
  'warning-soft': 'bg-amber-50 text-amber-800 hover:bg-amber-100',
}

const sizes = {
  xs: 'px-2.5 py-1.5 text-xs',
  sm: 'px-3 py-2 text-[13px]',
  md: 'px-4 py-2.5 text-sm',
  lg: 'px-5 py-3 text-sm',
  xl: 'px-6 py-3.5 text-[15px]',
}

export const buttonStyles = ({ variant = 'primary', size = 'md', full = false, className } = {}) =>
  cx(base, variants[variant] || variants.primary, sizes[size] || sizes.md, full && 'w-full', className)

const Button = forwardRef(function Button(
  { variant = 'primary', size = 'md', full = false, className, type = 'button', children, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={buttonStyles({ variant, size, full, className })}
      {...props}
    >
      {children}
    </button>
  )
})

export default Button
