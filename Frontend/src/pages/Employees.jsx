import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { format } from 'date-fns'
import { Eye, KeyRound, Pencil, Plus, Power, Trash2 } from 'lucide-react'
import {
  changeEmployeeStatus,
  deleteEmployee,
  getApiErrorMessage,
  getEmployee,
  listEmployees,
  resetEmployeePassword,
} from '../api/employee.api'
import { listDepartments } from '../api/department.api'
import { useToast } from '../context/ToastContext'
import { DataTable } from '../components/tables/DataTable'
import { Breadcrumbs } from '../components/layout/Breadcrumbs'
import { Avatar } from '../components/ui/Avatar'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { Drawer } from '../components/ui/Drawer'
import { PageHeader } from '../components/ui/PageHeader'
import { Pagination } from '../components/ui/Pagination'
import { SearchInput } from '../components/ui/SearchInput'
import { Select } from '../components/ui/Select'

const statusTone = {
  ACTIVE: 'success',
  INACTIVE: 'default',
  BLOCKED: 'danger',
}

export default function Employees() {
  const { toast } = useToast()
  const navigate = useNavigate()
  const [params] = useSearchParams()

  const [rows, setRows] = useState([])
  const [pagination, setPagination] = useState({ total: 0, page: 1, pages: 1, limit: 10 })
  const [departments, setDepartments] = useState([])

  const [search, setSearch] = useState(params.get('q') || '')
  const [departmentFilter, setDepartmentFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const [viewOpen, setViewOpen] = useState(false)
  const [viewData, setViewData] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [statusTarget, setStatusTarget] = useState(null)
  const [resetTarget, setResetTarget] = useState(null)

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
      const data = await listEmployees({
        page,
        limit: 10,
        search: search.trim() || undefined,
        department: departmentFilter || undefined,
        status: statusFilter || undefined,
      })
      setRows(data.data || [])
      setPagination(data.pagination || { total: 0, page: 1, pages: 1, limit: 10 })
    } catch (error) {
      toast({ title: 'Failed to load employees', description: getApiErrorMessage(error), variant: 'danger' })
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [page, search, departmentFilter, statusFilter, toast])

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

  const openView = async (row) => {
    setSaving(true)
    try {
      const res = await getEmployee(row._id)
      setViewData(res.data || row)
      setViewOpen(true)
    } catch (error) {
      toast({ title: 'Failed to load details', description: getApiErrorMessage(error), variant: 'danger' })
    } finally {
      setSaving(false)
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    setSaving(true)
    try {
      await deleteEmployee(deleteTarget._id)
      toast({ title: 'Employee deleted', variant: 'success' })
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
    const next = statusTarget.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'
    setSaving(true)
    try {
      await changeEmployeeStatus(statusTarget._id, next)
      toast({ title: `Marked ${next}`, variant: 'success' })
      setStatusTarget(null)
      await fetchList()
    } catch (error) {
      toast({ title: 'Status update failed', description: getApiErrorMessage(error), variant: 'danger' })
    } finally {
      setSaving(false)
    }
  }

  const confirmReset = async () => {
    if (!resetTarget) return
    setSaving(true)
    try {
      const data = await resetEmployeePassword(resetTarget._id)
      toast({ title: 'Password reset', description: data.message, variant: 'success' })
      setResetTarget(null)
    } catch (error) {
      toast({ title: 'Password reset failed', description: getApiErrorMessage(error), variant: 'danger' })
    } finally {
      setSaving(false)
    }
  }

  const columns = [
    {
      id: 'name',
      header: 'Employee',
      cell: (row) => (
        <div className="flex items-center gap-3">
          <Avatar name={row.name} src={row.profilePhoto?.url} size="sm" />
          <div>
            <p className="font-medium text-ink">{row.name}</p>
            <p className="text-xs text-muted">{row.email}</p>
          </div>
        </div>
      ),
    },
    {
      id: 'empId',
      header: 'Employee ID',
      cell: (row) => <span className="font-mono text-xs">{row.employeeId || '—'}</span>,
    },
    {
      id: 'dept',
      header: 'Department',
      cell: (row) => row.department?.name || '—',
    },
    {
      id: 'des',
      header: 'Designation',
      cell: (row) => row.designation?.name || '—',
    },
    {
      id: 'status',
      header: 'Status',
      cell: (row) => <Badge tone={statusTone[row.status] || 'default'}>{row.status}</Badge>,
    },
    {
      id: 'join',
      header: 'Joining',
      cell: (row) => (row.joiningDate ? format(new Date(row.joiningDate), 'dd MMM yyyy') : '—'),
    },
    {
      id: 'actions',
      header: '',
      cell: (row) => (
        <div className="flex justify-end gap-1">
          <Button variant="ghost" title="View" onClick={() => openView(row)}>
            <Eye className="h-4 w-4" />
          </Button>
          <Button variant="ghost" title="Toggle status" onClick={() => setStatusTarget(row)}>
            <Power className="h-4 w-4" />
          </Button>
          <Button variant="ghost" title="Reset password" onClick={() => setResetTarget(row)}>
            <KeyRound className="h-4 w-4" />
          </Button>
          <Button variant="ghost" title="Edit" onClick={() => navigate(`/employees/${row._id}/edit`)}>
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
      <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Employees' }]} />
      <PageHeader
        title="Employees"
        description="Manage employee records from the live backend API."
        actions={
          <Button onClick={() => navigate('/employees/new')}>
            <Plus className="h-4 w-4" />
            Register employee
          </Button>
        }
      />

      <div className="card overflow-hidden">
        <div className="grid gap-3 border-b border-border p-4 sm:grid-cols-2 lg:grid-cols-4">
          <SearchInput
            className="lg:col-span-2"
            placeholder="Search name, email, phone, employee ID…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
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
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value)
              setPage(1)
            }}
            placeholder="All statuses"
            options={[
              { value: 'ACTIVE', label: 'Active' },
              { value: 'INACTIVE', label: 'Inactive' },
              { value: 'BLOCKED', label: 'Blocked' },
            ]}
          />
        </div>

        {loading ? (
          <div className="py-16 text-center text-sm text-muted">Loading employees…</div>
        ) : (
          <>
            <DataTable columns={columns} rows={rows} emptyTitle="No employees found" rowKey={(r) => r._id} />
            <Pagination
              page={pagination.page}
              pageSize={pagination.limit || 10}
              total={pagination.total}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      <Drawer open={viewOpen} onClose={() => setViewOpen(false)} title="Employee details" side="right">
        {viewData ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <Avatar name={viewData.name} src={viewData.profilePhoto?.url} />
              <div>
                <p className="font-semibold text-ink">{viewData.name}</p>
                <p className="text-sm text-muted">{viewData.employeeId}</p>
              </div>
            </div>
            <dl className="space-y-3 text-sm">
              {[
                ['Email', viewData.email],
                ['Phone', viewData.phone],
                ['Department', viewData.department?.name],
                ['Designation', viewData.designation?.name],
                ['Status', viewData.status],
                ['Salary', viewData.salary != null ? `₹${viewData.salary}` : null],
                ['Joining', viewData.joiningDate ? format(new Date(viewData.joiningDate), 'dd MMM yyyy') : null],
                ['DOB', viewData.dob ? format(new Date(viewData.dob), 'dd MMM yyyy') : null],
                ['Responsibility', viewData.responsibility],
                [
                  'Address',
                  viewData.address
                    ? `${viewData.address.street}, ${viewData.address.locality}, ${viewData.address.city}, ${viewData.address.state} - ${viewData.address.pincode}`
                    : null,
                ],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs font-medium uppercase tracking-wide text-muted">{label}</dt>
                  <dd className="mt-1 text-ink">{value || '—'}</dd>
                </div>
              ))}
            </dl>
            <Button className="w-full" variant="secondary" onClick={() => navigate(`/employees/${viewData._id}/edit`)}>
              <Pencil className="h-4 w-4" />
              Edit employee
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted">Loading…</p>
        )}
      </Drawer>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        danger
        loading={saving}
        title="Delete employee?"
        description={deleteTarget ? `Remove ${deleteTarget.name} permanently.` : ''}
        confirmLabel={saving ? 'Deleting…' : 'Delete'}
        onConfirm={confirmDelete}
      />

      <ConfirmDialog
        open={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        loading={saving}
        title="Change status?"
        description={
          statusTarget
            ? `Mark ${statusTarget.name} as ${statusTarget.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'}?`
            : ''
        }
        confirmLabel={saving ? 'Updating…' : 'Confirm'}
        onConfirm={confirmStatus}
      />

      <ConfirmDialog
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        loading={saving}
        title="Reset password?"
        description={
          resetTarget
            ? `${resetTarget.name} will be logged out everywhere. They can then login with their phone number (${resetTarget.phone}) and must set a new password.`
            : ''
        }
        confirmLabel={saving ? 'Resetting…' : 'Reset password'}
        onConfirm={confirmReset}
      />
    </div>
  )
}
