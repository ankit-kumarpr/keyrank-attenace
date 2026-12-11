import { cn } from '../../utils/cn'

export function Textarea({ label, error, className, id, ...props }) {
  const inputId = id || props.name
  return (
    <label className="block space-y-1.5">
      {label ? <span className="text-sm font-medium text-ink">{label}</span> : null}
      <textarea
        id={inputId}
        rows={4}
        className={cn(
          'w-full rounded-[10px] border border-border bg-white px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 resize-y min-h-[96px]',
          error && 'border-danger',
          className,
        )}
        {...props}
      />
      {error ? <span className="text-xs text-danger">{error}</span> : null}
    </label>
  )
}