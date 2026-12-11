import { cn } from '../../utils/cn'

const sizes = {
  sm: 'h-9 w-9',
  md: 'h-11 w-11',
}

/** Square Keyrank key icon, for tight spaces such as the collapsed sidebar. */
export function BrandMark({ size = 'sm', className }) {
  return (
    <img
      src="/keyrank-icon.png"
      alt="Keyrank"
      className={cn('shrink-0 rounded-xl bg-white object-contain p-0.5 shadow-card ring-1 ring-border', sizes[size], className)}
    />
  )
}

/** Full Keyrank wordmark logo. */
export function BrandLogo({ className }) {
  return <img src="/Keyrank-Logo.webp" alt="Keyrank" className={cn('h-10 w-auto object-contain', className)} />
}
