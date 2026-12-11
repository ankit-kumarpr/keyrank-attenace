import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { cn } from '../../utils/cn'
import { EmptyState } from '../ui/EmptyState'

export function DataTable({
  columns,
  rows,
  sortKey,
  sortDir,
  onSort,
  emptyTitle,
  emptyDescription,
  rowKey = (row) => row.id,
}) {
  if (!rows.length) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead>
          <tr className="border-b border-border bg-app/60 text-xs font-semibold uppercase tracking-wide text-muted">
            {columns.map((col) => {
              const sortable = col.sortKey && onSort
              const active = sortKey === col.sortKey
              return (
                <th key={col.id} className="px-4 py-3">
                  {sortable ? (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 hover:text-ink"
                      onClick={() => onSort(col.sortKey)}
                    >
                      {col.header}
                      {active ? (
                        sortDir === 'asc' ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />
                      ) : (
                        <ArrowUpDown className="h-3.5 w-3.5 opacity-50" />
                      )}
                    </button>
                  ) : (
                    col.header
                  )}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className={cn('border-b border-border last:border-0 hover:bg-app/40')}>
              {columns.map((col) => (
                <td key={col.id} className="px-4 py-3 align-middle text-ink">
                  {col.cell ? col.cell(row) : row[col.accessor]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}