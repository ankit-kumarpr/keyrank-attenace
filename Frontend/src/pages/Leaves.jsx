import { useCallback, useEffect, useMemo, useState } from 'react'
import { format } from 'date-fns'
import { Ban, Check, Eye, FileText, Paperclip, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react'
import {
  DURATION_LABELS,
  LEAVE_STATUS_TONE,
  SESSION_LABELS,
  buildLeaveFormData,
  changeLeaveStatus,
  createLeave,
  deleteLeave,
  getApiErrorMessage,
  getEmployeeLeaveBalance,
  listLeaveTypes,
  listLeaves,
  updateLeave,
} from '../api/leave.api'
import { listDepartments } from '../api/department.api'
import { listEmployees } from '../api/employee.api'
import { useToast } from '../context/ToastContext'
import { useDebouncedValue } from '../utils/useDebouncedValue'
import { cn } from '../utils/cn'
import { DataTable } from '../components/tables/DataTable'
import { Breadcrumbs } from '../components/layout/Breadcrumbs'
import { Avatar } from '../components/ui/Avatar'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { Drawer } from '../components/ui/Drawer'
import { Input } from '../components/ui/Input'
import { Modal } from '../components/ui/Modal'
import { PageHeader } from '../components/ui/PageHeader'
import { Pagination } from '../components/ui/Pagination'
import { SearchInput } from '../components/ui/SearchInput'
import { Select } from '../components/ui/Select'
import { Textarea } from '../components/ui/Textarea'

const statusTabs = [
  { id: '', label: 'All', countKey: 'total' },
  { id: 'PENDING', label: 'Pending', countKey: 'PENDING' },
  { id: 'APPROVED', label: 'Approved', countKey: 'APPROVED' },
  { id: 'REJECTED', label: 'Rejected', countKey: 'REJECTED' },
]

const sortOptions = [
  { value: 'createdAt:desc', label: 'Newest applied' },
  { value: 'createdAt:asc', label: 'Oldest applied' },
  { value: 'fromDate:desc', label: 'Leave date (latest)' },
  { value: 'fromDate:asc', label: 'Leave date (earliest)' },
  { value: 'totalDays:desc', label: 'Most days' },
]

const emptyForm = {
  employee: '',
  leaveType: '',
  durationType: 'FULL_DAY',
  fromDate: '',
  toDate: '',
  halfDaySession: 'FIRST_HALF',
  reason: '',
  adminRemark: '',
  status: 'APPROVED',
}

const fmtDay = (key) => (key ? format(new Date(`${key}T00:00:00`), 'dd MMM yyyy') : '—')

function leaveDates(leave) {
  if (leave.durationType === 'MULTI_DAY') return `${fmtDay(leave.fromDate)} → ${fmtDay(leave.toDate)}`
  if (leave.durationType === 'HALF_DAY') return `${fmtDay(leave.fromDate)} · ${SESSION_LABELS[leave.halfDaySession] || ''}`
  return fmtDay(leave.fromDate)
}

function previewDays(form) {
  if (form.durationType === 'HALF_DAY') return form.fromDate ? 0.5 : 0
  if (form.durationType === 'FULL_DAY') return form.fromDate ? 1 : 0
  if (!form.fromDate || !form.toDate || form.toDate <= form.fromDate) return 0
  return Math.round((new Date(form.toDate) - new Date(form.fromDate)) / 86400000) + 1
}

export default function Leaves() {
  const { toast } = useToast()

  const [rows, setRows] = useState([])
  const [pagination, setPagination] = useState({ total: 0, page: 1, pages: 1, limit: 10 })
  const [counts, setCounts] = useState({ PENDING: 0, APPROVED: 0, REJECTED: 0, total: 0 })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const [status, setStatus] = useState('PENDING')
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search)
  const [leaveTypeFilter, setLeaveTypeFilter] = useState('')
  const [department, setDepartment] = useState('')
  const [durationType, setDurationType] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [sort, setSort] = useState('createdAt:desc')
  const [page, setPage] = useState(1)

  const [leaveTypes, setLeaveTypes] = useState([])
  const [departments, setDepartments] = useState([])

  const [detail, setDetail] = useState(null)
  const [detailBalance, setDetailBalance] = useState(null)

  const [actionTarget, setActionTarget] = useState(null)
  const [actionForm, setActionForm] = useState({ status: '', rejectionReason: '', adminRemark: '' })
  const [deleteTarget, setDeleteTarget] = useState(null)

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [file, setFile] = useState(null)
  const [removeAttachment, setRemoveAttachment] = useState(false)
  const [empSearch, setEmpSearch] = useState('')
  const debouncedEmpSearch = useDebouncedValue(empSearch)
  const [empOptions, setEmpOptions] = useState([])
  const [formBalance, setFormBalance] = useState(null)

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
    const [sortBy, sortOrder] = sort.split(':')
    try {
      const data = await listLeaves({
        page,
        limit: 10,
        status: status || undefined,
        search: debouncedSearch.trim() || undefined,
        leaveType: leaveTypeFilter || undefined,
        department: department || undefined,
        durationType: durationType || undefined,
        from: from || undefined,
        to: to || undefined,
        sortBy,
        sortOrder,
      })
      setRows(data.data || [])
      setPagination(data.pagination || { total: 0, page: 1, pages: 1, limit: 10 })
      setCounts(data.counts || { PENDING: 0, APPROVED: 0, REJECTED: 0, total: 0 })
    } catch (error) {
      toast({ title: 'Failed to load leaves', description: getApiErrorMessage(error), variant: 'danger' })
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [page, status, debouncedSearch, leaveTypeFilter, department, durationType, from, to, sort, toast])

  useEffect(() => {
    fetchList()
  }, [fetchList])

  useEffect(() => {
    setPage(1)
  }, [debouncedSearch])

  // Employee picker for admin-created leaves
  useEffect(() => {
    if (!formOpen || editing) return
    let cancelled = false
    listEmployees({ limit: 50, status: 'ACTIVE', search: debouncedEmpSearch.trim() || undefined })
      .then((d) => !cancelled && setEmpOptions(d.data || []))
      .catch(() => !cancelled && setEmpOptions([]))
    return () => {
      cancelled = true
    }
  }, [formOpen, editing, debouncedEmpSearch])

  const formEmployeeId = editing ? editing.employee?._id : form.employee
  const formYear = (form.fromDate || '').slice(0, 4) || String(new Date().getFullYear())

  useEffect(() => {
    if (!formOpen || !formEmployeeId) {
      setFormBalance(null)
      return
    }
    let cancelled = false
    getEmployeeLeaveBalance(formEmployeeId, formYear)
      .then((d) => !cancelled && setFormBalance(d.data))
      .catch(() => !cancelled && setFormBalance(null))
    return () => {
      cancelled = true
    }
  }, [formOpen, formEmployeeId, formYear])

  const resetFilters = () => {
    setSearch('')
    setLeaveTypeFilter('')
    setDepartment('')
    setDurationType('')
    setFrom('')
    setTo('')
    setSort('createdAt:desc')
    setPage(1)
  }

  const openDetail = async (row) => {
    setDetail(row)
    setDetailBalance(null)
    try {
      const d = await getEmployeeLeaveBalance(row.employee?._id, row.year)
      setDetailBalance(d.data)
    } catch {
      setDetailBalance(null)
    }
  }

  const openAction = (row, nextStatus) => {
    setActionTarget(row)
    setActionForm({ status: nextStatus, rejectionReason: '', adminRemark: row.adminRemark || '' })
  }

  const submitAction = async (e) => {
    e.preventDefault()
    if (actionForm.status === 'REJECTED' && actionForm.rejectionReason.trim().length < 3) {
      toast({ title: 'Rejection reason is required', description: 'Minimum 3 characters', variant: 'danger' })
      return
    }
    setSaving(true)
    try {
      await changeLeaveStatus(actionTarget._id, {
        status: actionForm.status,
        ...(actionForm.status === 'REJECTED' ? { rejectionReason: actionForm.rejectionReason.trim() } : {}),
        adminRemark: actionForm.adminRemark.trim(),
      })
      toast({ title: `Leave ${actionForm.status.toLowerCase()}`, variant: 'success' })
      setActionTarget(null)
      setDetail(null)
      await fetchList()
    } catch (error) {
      toast({ title: 'Action failed', description: getApiErrorMessage(error), variant: 'danger' })
    } finally {
      setSaving(false)
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    setSaving(true)
    try {
      await deleteLeave(deleteTarget._id)
      toast({ title: 'Leave deleted', variant: 'success' })
      setDeleteTarget(null)
      setDetail(null)
      if (rows.length === 1 && page > 1) setPage((p) => p - 1)
      else await fetchList()
    } catch (error) {
      toast({ title: 'Delete failed', description: getApiErrorMessage(error), variant: 'danger' })
    } finally {
      setSaving(false)
    }
  }

  const openCreate = () => {
    setEditing(null)
    setForm(emptyForm)
    setFile(null)
    setRemoveAttachment(false)
    setEmpSearch('')
    setFormOpen(true)
  }

  const openEdit = (row) => {
    setEditing(row)
    setForm({
      ...emptyForm,
      employee: row.employee?._id || '',
      leaveType: row.leaveType?._id || '',
      durationType: row.durationType,
      fromDate: row.fromDate,
      toDate: row.durationType === 'MULTI_DAY' ? row.toDate : '',
      halfDaySession: row.halfDaySession || 'FIRST_HALF',
      reason: row.reason || '',
      adminRemark: row.adminRemark || '',
    })
    setFile(null)
    setRemoveAttachment(false)
    setDetail(null)
    setFormOpen(true)
  }

  const submitForm = async (e) => {
    e.preventDefault()
    const problems = []
    if (!editing && !form.employee) problems.push('Select an employee')
    if (!form.leaveType) problems.push('Select a leave type')
    if (!form.fromDate) problems.push('Select a date')
    if (form.durationType === 'MULTI_DAY' && (!form.toDate || form.toDate <= form.fromDate)) {
      problems.push('To date must be after from date')
    }
    if (form.reason.trim().length < 3) problems.push('Reason is required (min 3 characters)')
    if (file && file.size > 5 * 1024 * 1024) problems.push('Attachment must be 5 MB or smaller')
    if (problems.length) {
      toast({ title: 'Please fix the form', description: problems.join(' · '), variant: 'danger' })
      return
    }

    setSaving(true)
    try {
      const fd = buildLeaveFormData(form, { isCreate: !editing, file, removeAttachment })
      if (editing) {
        await updateLeave(editing._id, fd)
        toast({ title: 'Leave updated', variant: 'success' })
      } else {
        await createLeave(fd)
        toast({ title: 'Leave created', variant: 'success' })
      }
      setFormOpen(false)
      await fetchList()
    } catch (error) {
      toast({ title: 'Save failed', description: getApiErrorMessage(error), variant: 'danger' })
    } finally {
      setSaving(false)
    }
  }

  const selectedFormType = leaveTypes.find((t) => t._id === form.leaveType)
  const typeOptions = useMemo(
    () =>
      leaveTypes
        .filter((t) => t.status === 'ACTIVE' || t._id === editing?.leaveType?._id)
        .map((t) => ({ value: t._id, label: `${t.code} — ${t.name}` })),
    [leaveTypes, editing],
  )
  const durationOptions = Object.entries(DURATION_LABELS)
    .filter(([k]) => k !== 'HALF_DAY' || !selectedFormType || selectedFormType.allowHalfDay)
    .map(([value, label]) => ({ value, label }))

  const actionButtons = (row, { compact = true } = {}) => (
    <>
      {row.status !== 'APPROVED' ? (
        <Button variant={compact ? 'ghost' : 'secondary'} title="Approve" onClick={() => openAction(row, 'APPROVED')}>
          <Check className="h-4 w-4 text-success" />
          {compact ? null : 'Approve'}
        </Button>
      ) : null}
      {row.status !== 'REJECTED' ? (
        <Button variant={compact ? 'ghost' : 'secondary'} title="Reject" onClick={() => openAction(row, 'REJECTED')}>
          <Ban className="h-4 w-4 text-danger" />
          {compact ? null : 'Reject'}
        </Button>
      ) : null}
      {row.status !== 'PENDING' && !compact ? (
        <Button variant="secondary" title="Move back to pending" onClick={() => openAction(row, 'PENDING')}>
          <RotateCcw className="h-4 w-4" />
          Pending
        </Button>
      ) : null}
      <Button variant={compact ? 'ghost' : 'secondary'} title="Edit" onClick={() => openEdit(row)}>
        <Pencil className="h-4 w-4" />
        {compact ? null : 'Edit'}
      </Button>
      <Button variant={compact ? 'ghost' : 'secondary'} title="Delete" onClick={() => setDeleteTarget(row)}>
        <Trash2 className="h-4 w-4 text-danger" />
        {compact ? null : 'Delete'}
      </Button>
    </>
  )

  const columns = [
    {
      id: 'employee',
      header: 'Employee',
      cell: (r) => (
        <div className="flex items-center gap-3">
          <Avatar name={r.employee?.name} src={r.employee?.profilePhoto?.url} size="sm" />
          <div>
            <p className="font-medium text-ink">{r.employee?.name || 'Deleted employee'}</p>
            <p className="text-xs text-muted">
              {r.employee?.employeeId || '—'}
              {r.employee?.department?.name ? ` · ${r.employee.department.name}` : ''}
            </p>
          </div>
        </div>
      ),
    },
    {
      id: 'type',
      header: 'Type',
      cell: (r) => (
        <div>
          <Badge tone="primary">{r.leaveType?.code}</Badge>
          <p className="mt-1 text-xs text-muted">{DURATION_LABELS[r.durationType]}</p>
        </div>
      ),
    },
    { id: 'dates', header: 'Dates', cell: (r) => <span className="whitespace-nowrap">{leaveDates(r)}</span> },
    { id: 'days', header: 'Days', cell: (r) => <span className="font-semibold">{r.totalDays}</span> },
    {
      id: 'reason',
      header: 'Reason',
      cell: (r) => (
        <div className="flex max-w-[220px] items-center gap-1">
          <span className="truncate" title={r.reason}>
            {r.reason}
          </span>
          {r.attachment?.url ? <Paperclip className="h-3.5 w-3.5 shrink-0 text-muted" /> : null}
        </div>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      cell: (r) => <Badge tone={LEAVE_STATUS_TONE[r.status]}>{r.status}</Badge>,
    },
    {
      id: 'applied',
      header: 'Applied',
      cell: (r) => (
        <div className="whitespace-nowrap text-xs text-muted">
          {r.createdAt ? format(new Date(r.createdAt), 'dd MMM yyyy') : '—'}
          <br />
          by {r.appliedBy === 'ADMIN' ? 'Admin' : 'Employee'}
        </div>
      ),
    },
    {
      id: 'actions',
      header: '',
      cell: (row) => (
        <div className="flex justify-end gap-0.5">
          <Button variant="ghost" title="View" onClick={() => openDetail(row)}>
            <Eye className="h-4 w-4" />
          </Button>
          {actionButtons(row)}
        </div>
      ),
    },
  ]

  const setField = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))
  const days = previewDays(form)

  return (
    <div>
      <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Leave Requests' }]} />
      <PageHeader
        title="Leave Requests"
        description="Review, approve or reject employee leave requests. Admin can edit or delete any leave."
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Add leave
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {statusTabs.map((tab) => (
          <button
            key={tab.id || 'all'}
            type="button"
            onClick={() => {
              setStatus(tab.id)
              setPage(1)
            }}
            className={cn(
              'inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium transition',
              status === tab.id ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-white text-muted hover:text-ink',
            )}
          >
            {tab.label}
            <span className="rounded-full bg-app px-2 py-0.5 text-xs text-ink">{counts[tab.countKey] ?? 0}</span>
          </button>
        ))}
      </div>

      <div className="card p-4">
        <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <SearchInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search employee, ID, reason…"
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
          <Select
            value={durationType}
            onChange={(e) => {
              setDurationType(e.target.value)
              setPage(1)
            }}
            placeholder="Any duration"
            options={Object.entries(DURATION_LABELS).map(([value, label]) => ({ value, label }))}
          />
          <Input
            type="date"
            value={from}
            title="Leave overlapping from"
            onChange={(e) => {
              setFrom(e.target.value)
              setPage(1)
            }}
          />
          <Input
            type="date"
            value={to}
            title="Leave overlapping to"
            onChange={(e) => {
              setTo(e.target.value)
              setPage(1)
            }}
          />
          <Select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value)
              setPage(1)
            }}
            options={sortOptions}
          />
          <Button variant="secondary" onClick={resetFilters}>
            Reset filters
          </Button>
        </div>

        {loading ? (
          <div className="py-16 text-center text-sm text-muted">Loading leaves…</div>
        ) : (
          <>
            <DataTable
              columns={columns}
              rows={rows}
              emptyTitle="No leave requests found"
              emptyDescription="Try another status tab or clear the filters."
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

      <Drawer open={Boolean(detail)} onClose={() => setDetail(null)} title="Leave details" side="right">
        {detail ? (
          <div className="space-y-5 text-sm">
            <div className="flex items-center gap-3">
              <Avatar name={detail.employee?.name} src={detail.employee?.profilePhoto?.url} />
              <div>
                <p className="font-semibold text-ink">{detail.employee?.name}</p>
                <p className="text-xs text-muted">
                  {detail.employee?.employeeId}
                  {detail.employee?.department?.name ? ` · ${detail.employee.department.name}` : ''}
                </p>
              </div>
              <Badge tone={LEAVE_STATUS_TONE[detail.status]} className="ml-auto">
                {detail.status}
              </Badge>
            </div>

            <dl className="grid grid-cols-2 gap-3">
              <div>
                <dt className="text-xs text-muted">Leave type</dt>
                <dd className="font-medium">{detail.leaveType?.name} ({detail.leaveType?.code})</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Duration</dt>
                <dd className="font-medium">{DURATION_LABELS[detail.durationType]}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs text-muted">Dates</dt>
                <dd className="font-medium">{leaveDates(detail)} · {detail.totalDays} day(s)</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs text-muted">Reason</dt>
                <dd className="whitespace-pre-wrap">{detail.reason}</dd>
              </div>
              {detail.rejectionReason ? (
                <div className="col-span-2 rounded-lg bg-danger/10 p-3 text-danger">
                  <dt className="text-xs font-semibold">Rejection reason</dt>
                  <dd>{detail.rejectionReason}</dd>
                </div>
              ) : null}
              {detail.adminRemark ? (
                <div className="col-span-2">
                  <dt className="text-xs text-muted">Admin remark</dt>
                  <dd>{detail.adminRemark}</dd>
                </div>
              ) : null}
              <div>
                <dt className="text-xs text-muted">Applied</dt>
                <dd>
                  {detail.createdAt ? format(new Date(detail.createdAt), 'dd MMM yyyy, hh:mm a') : '—'} by{' '}
                  {detail.appliedBy === 'ADMIN' ? 'Admin' : 'Employee'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Action by</dt>
                <dd>
                  {detail.actionBy?.name || '—'}
                  {detail.actionAt ? ` · ${format(new Date(detail.actionAt), 'dd MMM yyyy')}` : ''}
                </dd>
              </div>
            </dl>

            {detail.attachment?.url ? (
              <a
                href={detail.attachment.url}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 rounded-lg border border-border p-3 text-primary hover:bg-app"
              >
                <FileText className="h-4 w-4" />
                <span className="truncate">{detail.attachment.name || 'View attachment'}</span>
              </a>
            ) : null}

            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Balance {detail.year}</p>
              {detailBalance?.items?.length ? (
                <div className="space-y-2">
                  {detailBalance.items.map((b) => (
                    <div key={b.allocationId} className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
                      <span className="font-medium">{b.leaveType.code}</span>
                      <span className="text-xs text-muted">
                        {b.allocated} allocated · {b.used} used · {b.pending} pending ·{' '}
                        <span className={cn('font-semibold', b.remaining > 0 ? 'text-success' : 'text-danger')}>
                          {b.remaining} left
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-muted">No leave allocated for {detail.year}.</p>
              )}
            </div>

            <div className="flex flex-wrap gap-2 border-t border-border pt-4">{actionButtons(detail, { compact: false })}</div>
          </div>
        ) : null}
      </Drawer>

      <Modal
        open={Boolean(actionTarget)}
        onClose={() => setActionTarget(null)}
        title={
          actionForm.status === 'APPROVED' ? 'Approve leave' : actionForm.status === 'REJECTED' ? 'Reject leave' : 'Move to pending'
        }
        size="sm"
      >
        {actionTarget ? (
          <form className="space-y-4" onSubmit={submitAction}>
            <p className="text-sm text-muted">
              {actionTarget.employee?.name} · {actionTarget.leaveType?.code} · {leaveDates(actionTarget)} ({actionTarget.totalDays} day)
            </p>
            {actionForm.status === 'REJECTED' ? (
              <Textarea
                label="Rejection reason"
                value={actionForm.rejectionReason}
                maxLength={500}
                onChange={(e) => setActionForm((f) => ({ ...f, rejectionReason: e.target.value }))}
                placeholder="Why is this leave rejected?"
              />
            ) : null}
            <Input
              label="Admin remark (optional)"
              value={actionForm.adminRemark}
              maxLength={500}
              onChange={(e) => setActionForm((f) => ({ ...f, adminRemark: e.target.value }))}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setActionTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" variant={actionForm.status === 'REJECTED' ? 'danger' : 'primary'} disabled={saving}>
                {saving ? 'Saving…' : actionForm.status === 'APPROVED' ? 'Approve' : actionForm.status === 'REJECTED' ? 'Reject' : 'Confirm'}
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'Edit leave' : 'Add leave for employee'} size="lg">
        <form className="space-y-4" onSubmit={submitForm}>
          {editing ? (
            <p className="text-sm text-muted">
              {editing.employee?.name} · {editing.employee?.employeeId} · currently{' '}
              <Badge tone={LEAVE_STATUS_TONE[editing.status]}>{editing.status}</Badge>
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <SearchInput value={empSearch} onChange={(e) => setEmpSearch(e.target.value)} placeholder="Search employee…" />
              <Select
                value={form.employee}
                onChange={setField('employee')}
                placeholder="Select employee"
                options={empOptions.map((e) => ({ value: e._id, label: `${e.name} (${e.employeeId || '—'})` }))}
              />
            </div>
          )}

          {formBalance?.items?.length ? (
            <div className="flex flex-wrap gap-2">
              {formBalance.items.map((b) => (
                <span key={b.allocationId} className="rounded-lg bg-app px-2.5 py-1 text-xs text-muted">
                  <span className="font-semibold text-ink">{b.leaveType.code}</span> {b.remaining}/{b.allocated} left ({formBalance.year})
                </span>
              ))}
            </div>
          ) : formEmployeeId ? (
            <p className="text-xs text-warning-ink">No leave allocated to this employee for {formYear}. Assign it from Leave Allocation first.</p>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label="Leave type"
              value={form.leaveType}
              onChange={(e) => {
                const t = leaveTypes.find((x) => x._id === e.target.value)
                setForm((f) => ({
                  ...f,
                  leaveType: e.target.value,
                  durationType: t && !t.allowHalfDay && f.durationType === 'HALF_DAY' ? 'FULL_DAY' : f.durationType,
                }))
              }}
              placeholder="Select leave type"
              options={typeOptions}
            />
            <Select label="Duration" value={form.durationType} onChange={setField('durationType')} options={durationOptions} />
            <Input
              label={form.durationType === 'MULTI_DAY' ? 'From date' : 'Date'}
              type="date"
              value={form.fromDate}
              onChange={setField('fromDate')}
            />
            {form.durationType === 'MULTI_DAY' ? (
              <Input label="To date" type="date" min={form.fromDate || undefined} value={form.toDate} onChange={setField('toDate')} />
            ) : form.durationType === 'HALF_DAY' ? (
              <Select
                label="Session"
                value={form.halfDaySession}
                onChange={setField('halfDaySession')}
                options={Object.entries(SESSION_LABELS).map(([value, label]) => ({ value, label }))}
              />
            ) : (
              <div />
            )}
          </div>
          {days ? <p className="text-xs text-muted">Total: {days} day(s)</p> : null}

          <Textarea label="Reason" value={form.reason} maxLength={1000} onChange={setField('reason')} />

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-ink">Attachment (optional, PDF/image, max 5 MB)</span>
              <input
                type="file"
                accept="application/pdf,image/jpeg,image/png,image/webp,image/avif"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="block w-full text-sm text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-primary/10 file:px-3 file:py-2 file:text-sm file:font-medium file:text-primary"
              />
              {editing?.attachment?.url && !file ? (
                <span className="flex items-center gap-3 text-xs">
                  <a href={editing.attachment.url} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                    Current file
                  </a>
                  <label className="inline-flex items-center gap-1 text-muted">
                    <input type="checkbox" checked={removeAttachment} onChange={(e) => setRemoveAttachment(e.target.checked)} />
                    Remove
                  </label>
                </span>
              ) : null}
            </label>
            <Input label="Admin remark (optional)" value={form.adminRemark} maxLength={500} onChange={setField('adminRemark')} />
          </div>

          {!editing ? (
            <Select
              label="Status"
              value={form.status}
              onChange={setField('status')}
              options={[
                { value: 'APPROVED', label: 'Approved' },
                { value: 'PENDING', label: 'Pending' },
              ]}
            />
          ) : null}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving…' : editing ? 'Update leave' : 'Create leave'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete leave?"
        description={
          deleteTarget
            ? `Delete ${deleteTarget.employee?.name}'s ${deleteTarget.leaveType?.code} leave (${leaveDates(deleteTarget)})? This cannot be undone.`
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
