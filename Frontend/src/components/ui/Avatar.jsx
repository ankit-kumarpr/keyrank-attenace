import { cn } from '../../utils/cn'

export function Avatar({ name, src, size = 'md', className }) {
  const initials = (name || '?')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  const sizes = {
    sm: 'h-8 w-8 text-xs',
    md: 'h-10 w-10 text-sm',
    lg: 'h-12 w-12 text-base',
  }

  return src ? (
    <img src={src} alt={name} className={cn('rounded-full object-cover', sizes[size], className)} />
  ) : (
    <span
      className={cn(
        'inline-flex items-center justify-center rounded-full bg-primary/10 font-semibold text-primary',
        sizes[size],
        className,
      )}
    >
      {initials}
    </span>
  )
}