import { cn } from '../../utils/cn'

export function StatCard({ title, value, icon: Icon, trend, trendLabel, className }) {
  const positive = trend >= 0
  return (
    <div className={cn('card p-5', className)}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted">{title}</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-ink">{value}</p>
        </div>
        {Icon ? (
          <div className="rounded-xl bg-primary/10 p-2.5 text-primary">
            <Icon className="h-5 w-5" />
          </div>
        ) : null}
      </div>
      {typeof trend === 'number' && trendLabel ? (
        <p className={cn('mt-3 text-xs font-medium', positive ? 'text-success' : 'text-danger')}>
          {positive ? '+' : ''}
          {trend}% {trendLabel}
        </p>
      ) : trendLabel && typeof trend !== 'number' ? (
        <p className="mt-3 text-xs font-medium text-muted">{trendLabel}</p>
      ) : null}
    </div>
  )
}