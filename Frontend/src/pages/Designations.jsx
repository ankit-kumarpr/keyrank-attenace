import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { format } from 'date-fns'
import { Pencil, Plus, Power, Trash2 } from 'lucide-react'
import {
  changeDesignationStatus,
  createDesignation,
  deleteDesignation,
  getApiErrorMessage,
  listDesignations,
  updateDesignation,
} from '../api/designation.api'
import { listDepartments } from '../api/department.api'
import { useToast } from '../context/ToastContext'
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

const schema = z.object({
  name: z.string().trim().min(2, 'Designation name is required'),
  department: z.string().min(1, 'Select a department'),
})

export default function Designations() {
  const { toast } = useToast()
  const [params] = useSearchParams()

  const [rows, setRows] = useState([])
  const [departments, setDepartments] = useState([])
  const [pagination, setPagination] = useState({ total: 0, page: 1, pages: 1, limit: 10 })
  const [search, setSearch] = useState(params.get('q') || '')
  const [status, setStatus] = useState('')
  const [departmentFilter, setDepartmentFilter] = useState('')
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [statusTarget, setStatusTarget] = useState(null)

  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: { name: '', department: '' },
  })

  const loadDepartments = useCallback(async () => {
    try {
      const data = await listDepartments({ page: 1, limit: 100, status: 'ACTIVE' })
      setDepartments(data.data || [])
    } catch (error) {
      toast({ title: 'Failed to load departments', description: getApiErrorMessage(error), variant: 'danger' })
    }
  }, [toast])

  const fetchList = useCallback(async () => {
    setLoading(true)
    try {
      const data = await listDesignations({
        page,
        limit: 10,
        search: search.trim() || undefined,
        status: status || undefined,
        department: departmentFilter || undefined,
      })
      setRows(data.data || [])
      setPagination(data.pagination || { total: 0, page: 1, pages: 1, limit: 10 })
    } catch (error) {
      toast({ title: 'Failed to load designations', description: getApiErrorMessage(error), variant: 'danger' })
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [page, search, status, departmentFilter, toast])

  useEffect(() => {
    loadDepartments()
  }, [loadDepartments])

  useEffect(() => {
    fetchList()
  }, [fetchList])

  useEffect(() => {
    const q = params.get('q')
    if (q != null) {
      setSearch(q)
      setPage(1)
    }
  }, [params])

  const openCreate = () => {
    setEditing(null)
    form.reset({ name: '', department: '' })
    setModalOpen(true)
  }

  const openEdit = (row) => {
    setEditing(row)
    form.reset({
      name: row.name || '',
      department: row.department?._id || row.department || '',
    })
    setModalOpen(true)
  }

  const onSubmit = form.handleSubmit(async (values) => {
    setSaving(true)
    try {
      if (editing) {
        await updateDesignation(editing._id, { name: values.name.trim() })
        toast({ title: 'Designation updated', variant: 'success' })
      } else {
        await createDesignation({
          name: values.name.trim(),
          department: values.department,
        })
        toast({ title: 'Designation created', variant: 'success' })
      }
      setModalOpen(false)
      await fetchList()
    } catch (error) {
      toast({ title: 'Save failed', description: getApiErrorMessage(error), variant: 'danger' })
    } finally {
      setSaving(false)
    }
  })

  const confirmDelete = async () => {
    if (!deleteTarget) return
    setSaving(true)
    try {
      await deleteDesignation(deleteTarget._id)
      toast({ title: 'Designation deleted', variant: 'success' })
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
      await changeDesignationStatus(statusTarget._id, nextStatus)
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
      header: 'Designation',
      cell: (r) => <span className="font-medium text-ink">{r.name}</span>,
    },
    {
      id: 'dept',
      header: 'Department',
      cell: (r) => r.department?.name || '—',
    },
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

  return (
    <div>
      <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Designations' }]} />
      <PageHeader
        title="Designations"
        description="Manage role titles linked to departments via the live API."
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Add designation
          </Button>
        }
      />

      <div className="card p-4">
        <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <SearchInput
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="Search designations…"
          />
          <Select
            value={departmentFilter}
            onChange={(e) => {
              setDepartmentFilter(e.target.value)
              setPage(1)
            }}
            placeholder="All departments"
            options={departments.map((d) => ({ value: d._id, label: d.name }))}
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
          />
        </div>

        {loading ? (
          <div className="py-16 text-center text-sm text-muted">Loading designations…</div>
        ) : (
          <>
            <DataTable columns={columns} rows={rows} emptyTitle="No designations found" rowKey={(r) => r._id} />
            <Pagination
              page={pagination.page}
              pageSize={pagination.limit || 10}
              total={pagination.total}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit designation' : 'Add designation'}
      >
        <form className="space-y-4" onSubmit={onSubmit}>
          <Input
            label="Designation name"
            {...form.register('name')}
            error={form.formState.errors.name?.message}
          />
          <Select
            label="Department"
            {...form.register('department')}
            disabled={Boolean(editing)}
            placeholder="Select department"
            options={departments.map((d) => ({ value: d._id, label: d.name }))}
            error={form.formState.errors.department?.message}
          />
          {editing ? (
            <p className="text-xs text-muted">Department cannot be changed after create. Create a new designation if needed.</p>
          ) : null}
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
        title="Delete designation?"
        description={
          deleteTarget
            ? `Delete "${deleteTarget.name}"? This fails if an employee still uses it.`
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
            ? `Mark "${statusTarget.name}" as ${statusTarget.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'}?`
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
