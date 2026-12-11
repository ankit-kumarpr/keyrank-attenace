import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'

export function Breadcrumbs({ items }) {
  if (!items?.length) return null
  return (
    <nav aria-label="Breadcrumb" className="mb-4 flex flex-wrap items-center gap-1 text-sm text-muted">
      {items.map((item, i) => {
        const last = i === items.length - 1
        return (
          <span key={item.label} className="inline-flex items-center gap-1">
            {i > 0 ? <ChevronRight className="h-3.5 w-3.5" /> : null}
            {last || !item.href ? (
              <span className={last ? 'font-medium text-ink' : undefined}>{item.label}</span>
            ) : (
              <Link to={item.href} className="hover:text-primary">
                {item.label}
              </Link>
            )}
          </span>
        )
      })}
    </nav>
  )
}