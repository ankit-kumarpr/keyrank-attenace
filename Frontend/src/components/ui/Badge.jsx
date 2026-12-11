import { cn } from '../../utils/cn'

const tones = {
  default: 'bg-app text-muted',
  primary: 'bg-primary/10 text-primary',
  success: 'bg-success/10 text-success',
  warning: 'bg-warning/15 text-warning-ink',
  danger: 'bg-danger/10 text-danger',
  info: 'bg-brand-blue/10 text-brand-blue',
}

export function Badge({ children, tone = 'default', className }) {
  return (
    <span className={cn('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium', tones[tone], className)}>
      {children}
    </span>
  )
}