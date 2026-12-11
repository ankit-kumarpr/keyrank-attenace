import { useMemo, useState } from 'react'

export function useListQuery(items, { searchKeys = [], pageSize = 10, initialSort = { key: null, dir: 'asc' } } = {}) {
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState({})
  const [sort, setSort] = useState(initialSort)
  const [page, setPage] = useState(1)

  const filtered = useMemo(() => {
    let list = [...items]
    const q = search.trim().toLowerCase()
    if (q) {
      list = list.filter((row) =>
        searchKeys.some((key) => String(row[key] ?? '').toLowerCase().includes(q)),
      )
    }
    Object.entries(filters).forEach(([key, value]) => {
      if (!value) return
      list = list.filter((row) => row[key] === value)
    })
    if (sort.key) {
      list.sort((a, b) => {
        const av = a[sort.key]
        const bv = b[sort.key]
        if (av === bv) return 0
        if (av == null) return 1
        if (bv == null) return -1
        const cmp = av > bv ? 1 : -1
        return sort.dir === 'asc' ? cmp : -cmp
      })
    }
    return list
  }, [items, search, searchKeys, filters, sort])

  const total = filtered.length
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const safePage = Math.min(page, pageCount)

  const paged = useMemo(() => {
    const start = (safePage - 1) * pageSize
    return filtered.slice(start, start + pageSize)
  }, [filtered, safePage, pageSize])

  const toggleSort = (key) => {
    setPage(1)
    setSort((prev) => {
      if (prev.key !== key) return { key, dir: 'asc' }
      return { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
    })
  }

  return {
    search,
    setSearch,
    filters,
    setFilters,
    sort,
    toggleSort,
    page: safePage,
    setPage,
    pageSize,
    total,
    rows: paged,
  }
}