import { useCallback, useEffect, useMemo, useState } from 'react'
import { Pencil, Plus, Trash2, X } from 'lucide-react'
import {
  bulkAssignAllocations,
  deleteAllocation,
  getApiErrorMessage,
  listAllocations,
  listLeaveTypes,
  updateAllocation,
} from '../api/leave.api'
import { listDepartments } from '../api/department.api'
import { listEmployees } from '../api/employee.api'
import { useToast } from '../context/ToastContext'
import { useDebouncedValue } from '../utils/useDebouncedValue'
import { cn } from '../utils/cn'
import { DataTable } from '../components/tables/DataTable'
import { Breadcrumbs } from '../components/layout/Breadcrumbs'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { Input } from '../components/ui/Input'
import { Modal } from '../components/ui/Modal'
import { PageHeader } from '../components/ui/PageHeader'
import { Pagination } from '../components/ui/Pagination'
import { SearchInput } from '../components/ui/SearchInput'
import { Select } from '../components/ui/Select'

const thisYear = new Date().getFullYear()
const yearOptions = [thisYear - 1, thisYear, thisYear + 1].map((y) => ({ value: String(y), label: String(y) }))

const isValidDays = (v) => {
  const n = Number(v)
  return v !== '' && Number.isFinite(n) && n >= 0 && n <= 365 && Number.isInteger(n * 2)
}

export default function LeaveAllocations() {
  const { toast } = useToast()

  const [rows, setRows] = useState([])
  const [pagination, setPagination] = useState({ total: 0, page: 1, pages: 1, limit: 10 })
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search)
  const [year, setYear] = useState(String(thisYear))
  const [leaveTypeFilter, setLeaveTypeFilter] = useState('')
  const [department, setDepartment] = useState('')
  const [sort, setSort] = useState({ key: 'createdAt', dir: 'desc' })
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const [leaveTypes, setLeaveTypes] = useState([])
  const [departments, setDepartments] = useState([])

  const [editTarget, setEditTarget] = useState(null)
  const [editForm, setEditForm] = useState({ allocated: '', note: '' })
  const [deleteTarget, setDeleteTarget] = useState(null)

  // Assign modal
  const [assignOpen, setAssignOpen] = useState(false)
  const [assign, setAssign] = useState({ year: String(thisYear), mode: 'selected', department: '' })
  // { [leaveTypeId]: { checked, days } }
  const [typeDays, setTypeDays] = useState({})
  // [{ _id, name, employeeId, days: { [leaveTypeId]: string } }]
  const [picked, setPicked] = useState([])
  const [empSearch, setEmpSearch] = useState('')
  const debouncedEmpSearch = useDebouncedValue(empSearch)
  const [empOptions, setEmpOptions] = useState([])
  const [empLoading, setEmpLoading] = useState(false)

  useEffect(() => {
    listLeaveTypes({ limit: 100, sortBy: 'name', sortOrder: 'asc' })
      .then((d) => setLeaveTypes(d.data || []))
      .catch(() => setLeaveTypes([]))
    listDepartments({ limit: 100, status: 'ACTIVE' })
      .then((d) => setDepartments(d.data || []))
      .catch(() => setDepartments([]))
  }, [])

  const fetchList = useCallback(async () => {
    setLoading(true)
    try {
      const data = await listAllocations({
        page,
        limit: 10,
        year: year || undefined,
        leaveType: leaveTypeFilter || undefined,
        department: department || undefined,
        search: debouncedSearch.trim() || undefined,
        sortBy: sort.key,
        sortOrder: sort.dir,
      })
      setRows(data.data || [])
      setPagination(data.pagination || { total: 0, page: 1, pages: 1, limit: 10 })
    } catch (error) {
      toast({ title: 'Failed to load allocations', description: getApiErrorMessage(error), variant: 'danger' })
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [page, year, leaveTypeFilter, department, debouncedSearch, sort, toast])

  useEffect(() => {
    fetchList()
  }, [fetchList])

  useEffect(() => {
    setPage(1)
  }, [debouncedSearch])

  useEffect(() => {
    if (!assignOpen || assign.mode !== 'selected') return
    let cancelled = false
    setEmpLoading(true)
    listEmployees({ limit: 50, status: 'ACTIVE', search: debouncedEmpSearch.trim() || undefined })
      .then((d) => !cancelled && setEmpOptions(d.data || []))
      .catch(() => !cancelled && setEmpOptions([]))
      .finally(() => !cancelled && setEmpLoading(false))
    return () => {
      cancelled = true
    }
  }, [assignOpen, assign.mode, debouncedEmpSearch])

  const activeTypes = useMemo(() => leaveTypes.filter((t) => t.status === 'ACTIVE'), [leaveTypes])
  const chosenTypes = activeTypes.filter((t) => typeDays[t._id]?.checked)

  const onSort = (key) => {
    setPage(1)
    setSort((prev) => (prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' }))
  }

  const openAssign = () => {
    setAssign({ year: year || String(thisYear), mode: 'selected', department: '' })
    setTypeDays(
      Object.fromEntries(activeTypes.map((t) => [t._id, { checked: true, days: String(t.defaultDays ?? 0) }])),
    )
    setPicked([])
    setEmpSearch('')
    setAssignOpen(true)
  }

  const setTypeField = (id, patch) => setTypeDays((m) => ({ ...m, [id]: { ...m[id], ...patch } }))

  // A type-level change is copied to every picked employee so the common case needs no per-row edits
  const setTypeDefaultDays = (id, days) => {
    setTypeField(id, { days })
    setPicked((list) => list.map((p) => ({ ...p, days: { ...p.days, [id]: days } })))
  }

  const togglePick = (emp) => {
    setPicked((list) =>
      list.some((p) => p._id === emp._id)
        ? list.filter((p) => p._id !== emp._id)
        : [
            ...list,
            {
              _id: emp._id,
              name: emp.name,
              employeeId: emp.employeeId,
              days: Object.fromEntries(activeTypes.map((t) => [t._id, typeDays[t._id]?.days ?? ''])),
            },
          ],
    )
  }

  const submitAssign = async (e) => {
    e.preventDefault()
    if (!chosenTypes.length) {
      toast({ title: 'Select at least one leave type', variant: 'danger' })
      return
    }
    const badType = chosenTypes.find((t) => !isValidDays(typeDays[t._id]?.days ?? ''))
    if (badType) {
      toast({ title: 'Invalid days', description: `Enter 0-365 (steps of 0.5) for ${badType.code}`, variant: 'danger' })
      return
    }
    const leaveTypesPayload = chosenTypes.map((t) => ({ leaveType: t._id, allocated: Number(typeDays[t._id].days) }))

    let payload
    if (assign.mode === 'selected') {
      if (!picked.length) {
        toast({ title: 'Select at least one employee', variant: 'danger' })
        return
      }
      for (const p of picked) {
        const bad = chosenTypes.find((t) => !isValidDays(p.days[t._id] ?? ''))
        if (bad) {
          toast({ title: 'Invalid days', description: `Enter 0-365 (steps of 0.5) for ${p.name} · ${bad.code}`, variant: 'danger' })
          return
        }
      }
      payload = {
        year: Number(assign.year),
        leaveTypes: leaveTypesPayload,
        allocations: picked.map((p) => ({
          employee: p._id,
          days: Object.fromEntries(chosenTypes.map((t) => [t._id, Number(p.days[t._id])])),
        })),
      }
    } else {
      payload = {
        year: Number(assign.year),
        leaveTypes: leaveTypesPayload,
        allEmployees: true,
        ...(assign.department ? { department: assign.department } : {}),
      }
    }

    setSaving(true)
    try {
      const res = await bulkAssignAllocations(payload)
      toast({
        title: 'Leave assigned',
        description: `${res.message || ''} · ${res.data?.created || 0} new, ${res.data?.updated || 0} updated`,
        variant: 'success',
      })
      setAssignOpen(false)
      await fetchList()
    } catch (error) {
      toast({ title: 'Assign failed', description: getApiErrorMessage(error), variant: 'danger' })
    } finally {
      setSaving(false)
    }
  }

  const openEdit = (row) => {
    setEditTarget(row)
    setEditForm({ allocated: String(row.allocated), note: row.note || '' })
  }

  const submitEdit = async (e) => {
    e.preventDefault()
    if (!isValidDays(editForm.allocated)) {
      toast({ title: 'Invalid days', description: 'Enter 0-365 in steps of 0.5', variant: 'danger' })
      return
    }
    setSaving(true)
    try {
      await updateAllocation(editTarget._id, { allocated: Number(editForm.allocated), note: editForm.note.trim() })
      toast({ title: 'Allocation updated', variant: 'success' })
      setEditTarget(null)
      await fetchList()
    } catch (error) {
      toast({ title: 'Update failed', description: getApiErrorMessage(error), variant: 'danger' })
    } finally {
      setSaving(false)
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    setSaving(true)
    try {
      await deleteAllocation(deleteTarget._id)
      toast({ title: 'Allocation deleted', variant: 'success' })
      setDeleteTarget(null)
      if (rows.length === 1 && page > 1) setPage((p) => p - 1)
      else await fetchList()
    } catch (error) {
      toast({ title: 'Delete failed', description: getApiErrorMessage(error), variant: 'danger' })
    } finally {
      setSaving(false)
    }
  }

  const columns = [
    {
      id: 'employee',
      header: 'Employee',
      cell: (r) => (
        <div>
          <p className="font-medium text-ink">{r.employee?.name || 'Deleted employee'}</p>
          <p className="text-xs text-muted">
            {r.employee?.employeeId || '—'}
            {r.employee?.department?.name ? ` · ${r.employee.department.name}` : ''}
          </p>
        </div>
      ),
    },
    {
      id: 'type',
      header: 'Leave type',
      cell: (r) => (
        <div className="flex items-center gap-2">
          <Badge tone="primary">{r.leaveType?.code}</Badge>
          <span className="text-sm text-muted">{r.leaveType?.name}</span>
        </div>
      ),
    },
    { id: 'year', header: 'Year', sortKey: 'year', cell: (r) => r.year },
    { id: 'allocated', header: 'Allocated', sortKey: 'allocated', cell: (r) => <span className="font-semibold">{r.allocated}</span> },
    { id: 'used', header: 'Used', cell: (r) => r.used },
    { id: 'pending', header: 'Pending', cell: (r) => (r.pending ? <span className="text-warning-ink">{r.pending}</span> : 0) },
    {
      id: 'remaining',
      header: 'Remaining',
      cell: (r) => (
        <span className={cn('font-semibold', r.remaining > 0 ? 'text-success' : 'text-danger')}>{r.remaining}</span>
      ),
    },
    {
      id: 'actions',
      header: '',
      cell: (row) => (
        <div className="flex justify-end gap-1">
          <Button variant="ghost" title="Edit" onClick={() => openEdit(row)}>
            <Pencil className="h-4 w-4" />
          </Button>
          <Button variant="ghost" title="Delete" onClick={() => setDeleteTarget(row)}>
            <Trash2 className="h-4 w-4 text-danger" />
          </Button>
        </div>
      ),
    },
  ]

  const pickedIds = new Set(picked.map((p) => p._id))

  return (
    <div>
      <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Leave Allocation' }]} />
      <PageHeader
        title="Leave Allocation"
        description="Assign yearly leave quotas per employee — e.g. CL 7 for one employee and CL 8 for another."
        actions={
          <Button onClick={openAssign}>
            <Plus className="h-4 w-4" />
            Assign leave
          </Button>
        }
      />

      <div className="card p-4">
        <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <SearchInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search employee name, ID, email…"
          />
          <Select
            value={year}
            onChange={(e) => {
              setYear(e.target.value)
              setPage(1)
            }}
            placeholder="All years"
            options={yearOptions}
          />
          <Select
            value={leaveTypeFilter}
            onChange={(e) => {
              setLeaveTypeFilter(e.target.value)
              setPage(1)
            }}
            placeholder="All leave types"
            options={leaveTypes.map((t) => ({ value: t._id, label: `${t.code} — ${t.name}` }))}
          />
          <Select
            value={department}
            onChange={(e) => {
              setDepartment(e.target.value)
              setPage(1)
            }}
            placeholder="All departments"
            options={departments.map((d) => ({ value: d._id, label: d.name }))}
          />
        </div>

        {loading ? (
          <div className="py-16 text-center text-sm text-muted">Loading allocations…</div>
        ) : (
          <>
            <DataTable
              columns={columns}
              rows={rows}
              sortKey={sort.key}
              sortDir={sort.dir}
              onSort={onSort}
              emptyTitle="No leave allocations found"
              emptyDescription="Use “Assign leave” to give employees their yearly quota."
              rowKey={(r) => r._id}
            />
            <Pagination
              page={pagination.page}
              pageSize={pagination.limit || 10}
              total={pagination.total}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      <Modal open={assignOpen} onClose={() => setAssignOpen(false)} title="Assign leave" size="lg">
        <form className="space-y-4" onSubmit={submitAssign}>
          <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-sm font-medium text-ink">Leave types & days</span>
                {activeTypes.length ? (
                  <button
                    type="button"
                    className="text-xs font-medium text-primary hover:underline"
                    onClick={() => {
                      const allOn = chosenTypes.length === activeTypes.length
                      activeTypes.forEach((t) => setTypeField(t._id, { checked: !allOn }))
                    }}
                  >
                    {chosenTypes.length === activeTypes.length ? 'Unselect all' : 'Select all'}
                  </button>
                ) : null}
              </div>
              {activeTypes.length ? (
                <div className="space-y-2 rounded-lg border border-border p-2">
                  {activeTypes.map((t) => {
                    const entry = typeDays[t._id] || { checked: false, days: '' }
                    return (
                      <div key={t._id} className="flex items-center gap-3 rounded-md px-1 py-0.5">
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={entry.checked}
                            onChange={(e) => setTypeField(t._id, { checked: e.target.checked })}
                          />
                          <Badge tone="primary">{t.code}</Badge>
                          <span className="truncate text-ink">{t.name}</span>
                        </label>
                        <input
                          type="number"
                          min="0"
                          max="365"
                          step="0.5"
                          disabled={!entry.checked}
                          value={entry.days}
                          onChange={(e) => setTypeDefaultDays(t._id, e.target.value)}
                          className={cn(
                            'w-24 rounded-[10px] border bg-white px-3 py-1.5 text-sm outline-none focus:border-primary disabled:opacity-40',
                            !entry.checked || isValidDays(entry.days) ? 'border-border' : 'border-danger',
                          )}
                          title={`Days of ${t.code}`}
                        />
                        <span className="w-8 text-xs text-muted">days</span>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <p className="rounded-lg border border-border p-3 text-sm text-muted">
                  No active leave types. Create one in Leave Types first.
                </p>
              )}
            </div>
            <Select
              label="Year"
              value={assign.year}
              onChange={(e) => setAssign((a) => ({ ...a, year: e.target.value }))}
              options={yearOptions}
            />
          </div>

          <div className="flex gap-2">
            {[
              { id: 'selected', label: 'Selected employees' },
              { id: 'all', label: 'All active employees' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setAssign((a) => ({ ...a, mode: m.id }))}
                className={cn(
                  'rounded-lg border px-3 py-2 text-sm font-medium transition',
                  assign.mode === m.id ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted hover:text-ink',
                )}
              >
                {m.label}
              </button>
            ))}
          </div>

          {assign.mode === 'all' ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Select
                label="Department (optional)"
                value={assign.department}
                onChange={(e) => setAssign((a) => ({ ...a, department: e.target.value }))}
                placeholder="All departments"
                options={departments.map((d) => ({ value: d._id, label: d.name }))}
              />
              <p className="self-end text-xs text-muted">
                Every active employee gets the days above for each selected type. Existing allocations for the same type
                and year are overwritten.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <SearchInput
                value={empSearch}
                onChange={(e) => setEmpSearch(e.target.value)}
                placeholder="Search employees to add…"
              />
              <div className="max-h-44 overflow-y-auto rounded-lg border border-border">
                {empLoading ? (
                  <p className="p-3 text-sm text-muted">Loading employees…</p>
                ) : empOptions.length ? (
                  empOptions.map((emp) => (
                    <label
                      key={emp._id}
                      className="flex cursor-pointer items-center gap-3 border-b border-border px-3 py-2 text-sm last:border-0 hover:bg-app"
                    >
                      <input type="checkbox" checked={pickedIds.has(emp._id)} onChange={() => togglePick(emp)} />
                      <span className="font-medium text-ink">{emp.name}</span>
                      <span className="text-xs text-muted">
                        {emp.employeeId}
                        {emp.department?.name ? ` · ${emp.department.name}` : ''}
                      </span>
                    </label>
                  ))
                ) : (
                  <p className="p-3 text-sm text-muted">No employees found</p>
                )}
              </div>

              {picked.length ? (
                <div>
                  <p className="mb-2 text-sm font-medium text-ink">
                    Days per employee ({picked.length}) — change a number only if one employee needs a different quota
                  </p>
                  <div className="max-h-56 space-y-2 overflow-y-auto">
                    {picked.map((p) => (
                      <div key={p._id} className="flex flex-wrap items-center gap-3 rounded-lg border border-border px-3 py-2">
                        <div className="min-w-[120px] flex-1">
                          <p className="truncate text-sm font-medium text-ink">{p.name}</p>
                          <p className="text-xs text-muted">{p.employeeId}</p>
                        </div>
                        {chosenTypes.map((t) => (
                          <label key={t._id} className="flex items-center gap-1 text-xs font-medium text-muted">
                            {t.code}
                            <input
                              type="number"
                              min="0"
                              max="365"
                              step="0.5"
                              value={p.days[t._id] ?? ''}
                              onChange={(e) =>
                                setPicked((list) =>
                                  list.map((x) => (x._id === p._id ? { ...x, days: { ...x.days, [t._id]: e.target.value } } : x)),
                                )
                              }
                              className={cn(
                                'w-16 rounded-[10px] border bg-white px-2 py-1.5 text-sm text-ink outline-none focus:border-primary',
                                isValidDays(p.days[t._id] ?? '') ? 'border-border' : 'border-danger',
                              )}
                            />
                          </label>
                        ))}
                        <button
                          type="button"
                          onClick={() => togglePick(p)}
                          className="rounded-lg p-1 text-muted hover:bg-app hover:text-danger"
                          title="Remove"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAssignOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Assigning…' : 'Assign'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(editTarget)} onClose={() => setEditTarget(null)} title="Edit allocation" size="sm">
        {editTarget ? (
          <form className="space-y-4" onSubmit={submitEdit}>
            <p className="text-sm text-muted">
              {editTarget.employee?.name} · {editTarget.leaveType?.code} · {editTarget.year}
              <br />
              Used {editTarget.used}, pending {editTarget.pending}. Allocated cannot be lower than {editTarget.used + editTarget.pending}.
            </p>
            <Input
              label="Allocated days"
              type="number"
              min="0"
              max="365"
              step="0.5"
              value={editForm.allocated}
              onChange={(e) => setEditForm((f) => ({ ...f, allocated: e.target.value }))}
            />
            <Input
              label="Note (optional)"
              value={editForm.note}
              maxLength={300}
              onChange={(e) => setEditForm((f) => ({ ...f, note: e.target.value }))}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setEditTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving…' : 'Update'}
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete allocation?"
        description={
          deleteTarget
            ? `Remove ${deleteTarget.leaveType?.code} ${deleteTarget.year} from ${deleteTarget.employee?.name}? This fails if pending or approved leaves use it.`
            : ''
        }
        confirmLabel={saving ? 'Deleting…' : 'Delete'}
        danger
        loading={saving}
        onConfirm={confirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  )
}
