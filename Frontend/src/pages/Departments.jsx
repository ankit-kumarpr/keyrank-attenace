import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { format } from 'date-fns'
import { Pencil, Plus, Power, Trash2 } from 'lucide-react'
import {
  changeDepartmentStatus,
  createDepartment,
  deleteDepartment,
  getApiErrorMessage,
  listDepartments,
  updateDepartment,
} from '../api/department.api'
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
  name: z.string().trim().min(2, 'Department name is required'),
})

export default function Departments() {
  const { toast } = useToast()
  const [params] = useSearchParams()

  const [rows, setRows] = useState([])
  const [pagination, setPagination] = useState({ total: 0, page: 1, pages: 1, limit: 10 })
  const [search, setSearch] = useState(params.get('q') || '')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [statusTarget, setStatusTarget] = useState(null)

  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: { name: '' },
  })

  const fetchList = useCallback(async () => {
    setLoading(true)
    try {
      const data = await listDepartments({
        page,
        limit: 10,
        search: search.trim() || undefined,
        status: status || undefined,
      })
      setRows(data.data || [])
      setPagination(data.pagination || { total: 0, page: 1, pages: 1, limit: 10 })
    } catch (error) {
      toast({ title: 'Failed to load departments', description: getApiErrorMessage(error), variant: 'danger' })
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [page, search, status, toast])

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
    form.reset({ name: '' })
    setModalOpen(true)
  }

  const openEdit = (row) => {
    setEditing(row)
    form.reset({ name: row.name || '' })
    setModalOpen(true)
  }

  const onSubmit = form.handleSubmit(async (values) => {
    setSaving(true)
    try {
      if (editing) {
        await updateDepartment(editing._id, { name: values.name.trim() })
        toast({ title: 'Department updated', variant: 'success' })
      } else {
        await createDepartment({ name: values.name.trim() })
        toast({ title: 'Department created', variant: 'success' })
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
      await deleteDepartment(deleteTarget._id)
      toast({ title: 'Department deleted', variant: 'success' })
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
      await changeDepartmentStatus(statusTarget._id, nextStatus)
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
      header: 'Department',
      cell: (r) => <span className="font-medium text-ink">{r.name}</span>,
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
      <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Departments' }]} />
      <PageHeader
        title="Departments"
        description="Create and manage organization departments from the live API."
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Add department
          </Button>
        }
      />

      <div className="card p-4">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <SearchInput
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="Search departments…"
            className="sm:max-w-xs"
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
            className="sm:w-44"
          />
        </div>

        {loading ? (
          <div className="py-16 text-center text-sm text-muted">Loading departments…</div>
        ) : (
          <>
            <DataTable columns={columns} rows={rows} emptyTitle="No departments found" rowKey={(r) => r._id} />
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
        title={editing ? 'Edit department' : 'Add department'}
      >
        <form className="space-y-4" onSubmit={onSubmit}>
          <Input
            label="Department name"
            {...form.register('name')}
            error={form.formState.errors.name?.message}
          />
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
        title="Delete department?"
        description={
          deleteTarget
            ? `Delete "${deleteTarget.name}"? This fails if employees or designations still use it.`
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
