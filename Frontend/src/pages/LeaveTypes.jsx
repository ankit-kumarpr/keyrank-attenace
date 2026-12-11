import { useCallback, useEffect, useState } from 'react'
import { format } from 'date-fns'
import { Pencil, Plus, Power, Trash2 } from 'lucide-react'
import {
  changeLeaveTypeStatus,
  createLeaveType,
  deleteLeaveType,
  getApiErrorMessage,
  listLeaveTypes,
  updateLeaveType,
} from '../api/leave.api'
import { useToast } from '../context/ToastContext'
import { useDebouncedValue } from '../utils/useDebouncedValue'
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
import { Textarea } from '../components/ui/Textarea'

const emptyForm = {
  name: '',
  code: '',
  defaultDays: '0',
  description: '',
  isPaid: true,
  allowHalfDay: true,
}

export default function LeaveTypes() {
  const { toast } = useToast()

  const [rows, setRows] = useState([])
  const [pagination, setPagination] = useState({ total: 0, page: 1, pages: 1, limit: 10 })
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search)
  const [status, setStatus] = useState('')
  const [isPaid, setIsPaid] = useState('')
  const [sort, setSort] = useState({ key: 'createdAt', dir: 'desc' })
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [errors, setErrors] = useState({})
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [statusTarget, setStatusTarget] = useState(null)

  const fetchList = useCallback(async () => {
    setLoading(true)
    try {
      const data = await listLeaveTypes({
        page,
        limit: 10,
        search: debouncedSearch.trim() || undefined,
        status: status || undefined,
        isPaid: isPaid || undefined,
        sortBy: sort.key,
        sortOrder: sort.dir,
      })
      setRows(data.data || [])
      setPagination(data.pagination || { total: 0, page: 1, pages: 1, limit: 10 })
    } catch (error) {
      toast({ title: 'Failed to load leave types', description: getApiErrorMessage(error), variant: 'danger' })
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [page, debouncedSearch, status, isPaid, sort, toast])

  useEffect(() => {
    fetchList()
  }, [fetchList])

  useEffect(() => {
    setPage(1)
  }, [debouncedSearch])

  const onSort = (key) => {
    setPage(1)
    setSort((prev) => (prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }))
  }

  const openCreate = () => {
    setEditing(null)
    setForm(emptyForm)
    setErrors({})
    setModalOpen(true)
  }

  const openEdit = (row) => {
    setEditing(row)
    setForm({
      name: row.name || '',
      code: row.code || '',
      defaultDays: String(row.defaultDays ?? 0),
      description: row.description || '',
      isPaid: Boolean(row.isPaid),
      allowHalfDay: Boolean(row.allowHalfDay),
    })
    setErrors({})
    setModalOpen(true)
  }

  const validate = () => {
    const next = {}
    if (form.name.trim().length < 2) next.name = 'Name is required'
    if (!/^[A-Za-z0-9_-]{1,10}$/.test(form.code.trim())) next.code = '1-10 letters/numbers, e.g. CL'
    const days = Number(form.defaultDays)
    if (form.defaultDays === '' || !Number.isFinite(days) || days < 0 || days > 365 || !Number.isInteger(days * 2)) {
      next.defaultDays = '0-365, in steps of 0.5'
    }
    setErrors(next)
    return !Object.keys(next).length
  }

  const onSubmit = async (e) => {
    e.preventDefault()
    if (!validate()) return
    setSaving(true)
    const payload = {
      name: form.name.trim(),
      code: form.code.trim().toUpperCase(),
      defaultDays: Number(form.defaultDays),
      description: form.description.trim(),
      isPaid: form.isPaid,
      allowHalfDay: form.allowHalfDay,
    }
    try {
      if (editing) {
        await updateLeaveType(editing._id, payload)
        toast({ title: 'Leave type updated', variant: 'success' })
      } else {
        await createLeaveType(payload)
        toast({ title: 'Leave type created', variant: 'success' })
      }
      setModalOpen(false)
      await fetchList()
    } catch (error) {
      toast({ title: 'Save failed', description: getApiErrorMessage(error), variant: 'danger' })
    } finally {
      setSaving(false)
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    setSaving(true)
    try {
      await deleteLeaveType(deleteTarget._id)
      toast({ title: 'Leave type deleted', variant: 'success' })
      setDeleteTarget(null)
      if (rows.length === 1 && page > 1) setPage((p) => p - 1)
      else await fetchList()
    } catch (error) {
      toast({ title: 'Delete failed', description: getApiErrorMessage(error), variant: 'danger' })
    } finally {
      setSaving(false)
    }
  }

  const confirmStatus = async () => {
    if (!statusTarget) return
    const nextStatus = statusTarget.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'
    setSaving(true)
    try {
      await changeLeaveTypeStatus(statusTarget._id, nextStatus)
      toast({ title: `Marked ${nextStatus}`, variant: 'success' })
      setStatusTarget(null)
      await fetchList()
    } catch (error) {
      toast({ title: 'Status update failed', description: getApiErrorMessage(error), variant: 'danger' })
    } finally {
      setSaving(false)
    }
  }

  const columns = [
    {
      id: 'name',
      header: 'Leave type',
      sortKey: 'name',
      cell: (r) => (
        <div>
          <p className="font-medium text-ink">{r.name}</p>
          {r.description ? <p className="max-w-xs truncate text-xs text-muted">{r.description}</p> : null}
        </div>
      ),
    },
    { id: 'code', header: 'Code', sortKey: 'code', cell: (r) => <Badge tone="primary">{r.code}</Badge> },
    { id: 'days', header: 'Default days / year', sortKey: 'defaultDays', cell: (r) => r.defaultDays ?? 0 },
    {
      id: 'paid',
      header: 'Paid',
      cell: (r) => <Badge tone={r.isPaid ? 'success' : 'default'}>{r.isPaid ? 'Paid' : 'Unpaid'}</Badge>,
    },
    { id: 'half', header: 'Half day', cell: (r) => (r.allowHalfDay ? 'Allowed' : 'Not allowed') },
    {
      id: 'status',
      header: 'Status',
      cell: (r) => (
        <Badge tone={r.status === 'ACTIVE' ? 'success' : 'default'}>
          {r.status === 'ACTIVE' ? 'Active' : 'Inactive'}
        </Badge>
      ),
    },
    {
      id: 'created',
      header: 'Created',
      sortKey: 'createdAt',
      cell: (r) => (r.createdAt ? format(new Date(r.createdAt), 'dd MMM yyyy') : '—'),
    },
    {
      id: 'actions',
      header: '',
      cell: (row) => (
        <div className="flex justify-end gap-1">
          <Button variant="ghost" title="Toggle status" onClick={() => setStatusTarget(row)}>
            <Power className="h-4 w-4" />
          </Button>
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

  const setField = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))

  return (
    <div>
      <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Leave Types' }]} />
      <PageHeader
        title="Leave Types"
        description="Create leave categories like CL, SL or EL. Assign per-employee quotas from Leave Allocation."
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Add leave type
          </Button>
        }
      />

      <div className="card p-4">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <SearchInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or code…"
            className="sm:max-w-xs sm:flex-1"
          />
          <Select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value)
              setPage(1)
            }}
            placeholder="All statuses"
            options={[
              { value: 'ACTIVE', label: 'Active' },
              { value: 'INACTIVE', label: 'Inactive' },
            ]}
            className="sm:w-40"
          />
          <Select
            value={isPaid}
            onChange={(e) => {
              setIsPaid(e.target.value)
              setPage(1)
            }}
            placeholder="Paid & unpaid"
            options={[
              { value: 'true', label: 'Paid' },
              { value: 'false', label: 'Unpaid' },
            ]}
            className="sm:w-40"
          />
        </div>

        {loading ? (
          <div className="py-16 text-center text-sm text-muted">Loading leave types…</div>
        ) : (
          <>
            <DataTable
              columns={columns}
              rows={rows}
              sortKey={sort.key}
              sortDir={sort.dir}
              onSort={onSort}
              emptyTitle="No leave types found"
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit leave type' : 'Add leave type'}>
        <form className="space-y-4" onSubmit={onSubmit}>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Input label="Name" placeholder="Casual Leave" value={form.name} onChange={setField('name')} error={errors.name} />
            </div>
            <Input label="Code" placeholder="CL" value={form.code} onChange={setField('code')} error={errors.code} />
          </div>
          <Input
            label="Default days per year"
            type="number"
            min="0"
            max="365"
            step="0.5"
            value={form.defaultDays}
            onChange={setField('defaultDays')}
            error={errors.defaultDays}
          />
          <Textarea
            label="Description (optional)"
            value={form.description}
            onChange={setField('description')}
            maxLength={500}
          />
          <div className="flex flex-wrap gap-6">
            <label className="inline-flex items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={form.isPaid}
                onChange={(e) => setForm((f) => ({ ...f, isPaid: e.target.checked }))}
              />
              Paid leave
            </label>
            <label className="inline-flex items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={form.allowHalfDay}
                onChange={(e) => setForm((f) => ({ ...f, allowHalfDay: e.target.checked }))}
              />
              Allow half day
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving…' : editing ? 'Update' : 'Create'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete leave type?"
        description={
          deleteTarget
            ? `Delete "${deleteTarget.name}"? This fails if it is assigned to employees or used in leave requests — mark it Inactive instead.`
            : ''
        }
        confirmLabel={saving ? 'Deleting…' : 'Delete'}
        danger
        loading={saving}
        onConfirm={confirmDelete}
        onClose={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(statusTarget)}
        title="Change status?"
        description={
          statusTarget
            ? `Mark "${statusTarget.name}" as ${statusTarget.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'}? Inactive types cannot be used for new leave requests.`
            : ''
        }
        confirmLabel={saving ? 'Updating…' : 'Confirm'}
        loading={saving}
        onConfirm={confirmStatus}
        onClose={() => setStatusTarget(null)}
      />
    </div>
  )
}
