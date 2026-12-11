import { cn } from '../../utils/cn'

const variants = {
  primary: 'btn-primary px-4 py-2.5 text-sm',
  secondary: 'bg-white border border-border text-ink px-4 py-2.5 text-sm font-semibold hover:bg-app rounded-[10px]',
  ghost: 'text-muted hover:text-ink hover:bg-app px-3 py-2 text-sm font-medium rounded-[10px]',
  danger: 'bg-danger text-white px-4 py-2.5 text-sm font-semibold rounded-[10px] hover:opacity-90',
}

export function Button({ variant = 'primary', className, type = 'button', ...props }) {
  return (
    <button
      type={type}
      className={cn('inline-flex items-center justify-center gap-2 transition disabled:opacity-60', variants[variant], className)}
      {...props}
    />
  )
}