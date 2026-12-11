import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react'
import { useToast } from '../../context/ToastContext'
import { cn } from '../../utils/cn'

const icons = {
  default: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  danger: AlertTriangle,
}

const borders = {
  default: 'border-border',
  success: 'border-success/30',
  warning: 'border-warning/30',
  danger: 'border-danger/30',
}

export function ToastViewport() {
  const { toasts, dismiss } = useToast()

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-full max-w-sm flex-col gap-2">
      {toasts.map((t) => {
        const Icon = icons[t.variant] || Info
        return (
          <div
            key={t.id}
            className={cn(
              'pointer-events-auto card flex items-start gap-3 border p-4 shadow-float',
              borders[t.variant] || borders.default,
            )}
          >
            <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink">{t.title}</p>
              {t.description ? <p className="mt-0.5 text-xs text-muted">{t.description}</p> : null}
            </div>
            <button type="button" className="text-muted hover:text-ink" onClick={() => dismiss(t.id)}>
              <X className="h-4 w-4" />
            </button>
          </div>
        )
      })}
    </div>
  )
}