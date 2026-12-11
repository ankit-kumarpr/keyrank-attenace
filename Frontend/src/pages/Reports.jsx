import { useCallback, useEffect, useMemo, useState } from 'react'
import { format } from 'date-fns'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { CalendarDays, ClipboardList, Download, Eye, Pencil, Plus, RefreshCw } from 'lucide-react'
import {
  getApiErrorMessage,
  getAttendanceAudits,
  getAttendanceDetails,
  getAttendanceReport,
  getEmployeeMonthReport,
} from '../api/attendance.api'
import {
  AttendanceDetailModal,
  PunchDistance,
  RECORD_STATUS_TONE as statusTone,
  formatDistance,
  formatPunch,
} from '../components/attendance/AttendanceDetailModal'
import { SetAttendanceModal, prefillFromRecord } from '../components/attendance/SetAttendanceModal'
import { TimingFlags, WorkTiming, officeTimingLabel, timingCsvColumns } from '../components/attendance/WorkTiming'
import { listDepartments } from '../api/department.api'
import { listEmployees } from '../api/employee.api'
import { useToast } from '../context/ToastContext'
import { exportCsv } from '../utils/exportCsv'
import { Breadcrumbs } from '../components/layout/Breadcrumbs'
import { Avatar } from '../components/ui/Avatar'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Drawer } from '../components/ui/Drawer'
import { Input } from '../components/ui/Input'
import { PageHeader } from '../components/ui/PageHeader'
import { Pagination } from '../components/ui/Pagination'
import { Select } from '../components/ui/Select'
import { StatCard } from '../components/ui/StatCard'
import { DataTable } from '../components/tables/DataTable'
import { cn } from '../utils/cn'

const currentMonth = () => format(new Date(), 'yyyy-MM')

const tabs = [
  { id: 'overview', label: 'Attendance report', icon: ClipboardList },
  { id: 'employee', label: 'Employee month', icon: CalendarDays },
]

export default function Reports() {
  const { toast } = useToast()
  const [tab, setTab] = useState('overview')

  const [departments, setDepartments] = useState([])
  const [employees, setEmployees] = useState([])

  const [month, setMonth] = useState(currentMonth)
  const [department, setDepartment] = useState('')
  const [employeeFilter, setEmployeeFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [page, setPage] = useState(1)

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [summary, setSummary] = useState(null)
  const [records, setRecords] = useState([])
  const [pagination, setPagination] = useState({ total: 0, page: 1, pages: 1, limit: 31 })
  const [meta, setMeta] = useState(null)

  const [detailOpen, setDetailOpen] = useState(false)
  const [detail, setDetail] = useState(null)
  const [detailAudits, setDetailAudits] = useState([])

  const [setModal, setSetModal] = useState({ open: false, key: 0, initial: {} })

  const [empMonthId, setEmpMonthId] = useState('')
  const [empMonth, setEmpMonth] = useState(currentMonth)
  const [empMonthData, setEmpMonthData] = useState(null)
  const [empMonthLoading, setEmpMonthLoading] = useState(false)

  const [auditsOpen, setAuditsOpen] = useState(false)
  const [audits, setAudits] = useState([])
  const [auditsLoading, setAuditsLoading] = useState(false)

  const loadLookups = useCallback(async () => {
    try {
      const [deptRes, empRes] = await Promise.all([
        listDepartments({ page: 1, limit: 100, status: 'ACTIVE' }),
        listEmployees({ page: 1, limit: 100 }),
      ])
      setDepartments(deptRes.data || [])
      setEmployees(empRes.data || [])
    } catch (error) {
      toast({ title: 'Failed to load filters', description: getApiErrorMessage(error), variant: 'danger' })
    }
  }, [toast])

  const fetchReport = useCallback(async () => {
    setLoading(true)
    try {
      const data = await getAttendanceReport({
        month,
        page,
        limit: 31,
        department: department || undefined,
        employee: employeeFilter || undefined,
        status: statusFilter || undefined,
      })
      setSummary(data.data?.summary || null)
      setRecords(data.data?.records || [])
      setPagination(data.pagination || { total: 0, page: 1, pages: 1, limit: 31 })
      setMeta(data.meta || null)
    } catch (error) {
      toast({ title: 'Failed to load report', description: getApiErrorMessage(error), variant: 'danger' })
      setRecords([])
      setSummary(null)
    } finally {
      setLoading(false)
    }
  }, [month, page, department, employeeFilter, statusFilter, toast])

  useEffect(() => {
    loadLookups()
  }, [loadLookups])

  useEffect(() => {
    if (tab === 'overview') fetchReport()
  }, [tab, fetchReport])

  const chartData = useMemo(() => {
    if (!summary) return []
    return [
      { label: 'Present', count: summary.presentDays || 0 },
      { label: 'Completed', count: summary.completedDays || 0 },
      { label: 'Open', count: summary.openDays || 0 },
      { label: 'Marked absent', count: summary.markedAbsentDays || 0 },
      { label: 'Absent', count: summary.absentDays || 0 },
    ]
  }, [summary])

  const openDetails = async (row) => {
    setSaving(true)
    try {
      const data = await getAttendanceDetails(row.id || row._id)
      setDetail(data.data)
      setDetailAudits(data.audits || [])
      setDetailOpen(true)
    } catch (error) {
      toast({ title: 'Failed to load details', description: getApiErrorMessage(error), variant: 'danger' })
    } finally {
      setSaving(false)
    }
  }

  const openSetModal = (prefill = {}) => {
    setSetModal((m) => ({
      open: true,
      key: m.key + 1,
      initial: { ...prefill, employee: prefill.employee || employeeFilter || '' },
    }))
  }

  const onAttendanceSaved = async () => {
    await fetchReport()
    if (empMonthId && empMonthData) await loadEmployeeMonth(empMonthId, empMonth)
  }

  const loadEmployeeMonth = async (id = empMonthId, m = empMonth) => {
    if (!id) {
      toast({ title: 'Select an employee', variant: 'danger' })
      return
    }
    setEmpMonthLoading(true)
    try {
      const data = await getEmployeeMonthReport(id, { month: m })
      setEmpMonthData(data.data)
    } catch (error) {
      toast({ title: 'Failed to load month', description: getApiErrorMessage(error), variant: 'danger' })
      setEmpMonthData(null)
    } finally {
      setEmpMonthLoading(false)
    }
  }

  const loadAudits = async () => {
    setAuditsLoading(true)
    try {
      const data = await getAttendanceAudits({
        page: 1,
        limit: 40,
        from: meta?.from,
        to: meta?.to,
        employee: employeeFilter || undefined,
      })
      setAudits(data.data || [])
      setAuditsOpen(true)
    } catch (error) {
      toast({ title: 'Failed to load audits', description: getApiErrorMessage(error), variant: 'danger' })
    } finally {
      setAuditsLoading(false)
    }
  }

  const onExport = () => {
    exportCsv(`attendance-report-${month}.csv`, records, [
      { label: 'Date', getValue: (r) => r.dateKey },
      { label: 'Employee', getValue: (r) => r.employee?.name },
      { label: 'Employee ID', getValue: (r) => r.employee?.employeeId },
      { label: 'Status', getValue: (r) => r.status },
      { label: 'Punch In', getValue: (r) => (r.punchIn?.time ? format(new Date(r.punchIn.time), 'yyyy-MM-dd HH:mm') : '') },
      { label: 'Punch In Distance', getValue: (r) => formatDistance(r.punchIn?.location?.distanceMeters) },
      { label: 'Punch Out', getValue: (r) => (r.punchOut?.time ? format(new Date(r.punchOut.time), 'yyyy-MM-dd HH:mm') : '') },
      { label: 'Punch Out Distance', getValue: (r) => formatDistance(r.punchOut?.location?.distanceMeters) },
      { label: 'Work Duration', getValue: (r) => r.workDuration },
      ...timingCsvColumns((r) => r),
      { label: 'Marked By', getValue: (r) => r.markedBy },
      { label: 'Remark', getValue: (r) => r.remark },
    ])
    toast({ title: 'CSV exported', variant: 'success' })
  }

  const columns = [
    {
      id: 'date',
      header: 'Date',
      cell: (row) => row.dateKey,
    },
    {
      id: 'emp',
      header: 'Employee',
      cell: (row) => (
        <div className="flex items-center gap-2">
          <Avatar name={row.employee?.name} src={row.employee?.profilePhoto?.url} size="sm" />
          <div>
            <p className="font-medium text-ink">{row.employee?.name || '—'}</p>
            <p className="text-xs text-muted">{row.employee?.employeeId}</p>
          </div>
        </div>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      cell: (row) => (
        <div className="space-y-1">
          <Badge tone={statusTone[row.status] || 'default'}>{row.status}</Badge>
          <TimingFlags timing={row.timing} />
        </div>
      ),
    },
    {
      id: 'in',
      header: 'Punch in',
      cell: (row) => (
        <div>
          <p className="whitespace-nowrap">{formatPunch(row.punchIn)}</p>
          <PunchDistance location={row.punchIn?.location} className="whitespace-nowrap" />
        </div>
      ),
    },
    {
      id: 'out',
      header: 'Punch out',
      cell: (row) => (
        <div>
          <p className="whitespace-nowrap">{formatPunch(row.punchOut)}</p>
          <PunchDistance location={row.punchOut?.location} className="whitespace-nowrap" />
        </div>
      ),
    },
    {
      id: 'dur',
      header: 'Worked',
      cell: (row) => <WorkTiming record={row} />,
    },
    {
      id: 'by',
      header: 'Marked by',
      cell: (row) => row.markedBy || '—',
    },
    {
      id: 'actions',
      header: '',
      cell: (row) => (
        <div className="flex justify-end gap-1">
          <Button variant="ghost" title="View" onClick={() => openDetails(row)}>
            <Eye className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            title="Edit"
            onClick={() =>
              openSetModal(
                prefillFromRecord({
                  employee: row.employee?.id || row.employee?._id,
                  dateKey: row.dateKey,
                  record: row,
                }),
              )
            }
          >
            <Pencil className="h-4 w-4" />
          </Button>
        </div>
      ),
    },
  ]

  return (
    <div>
      <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Attendance', href: '/attendance' }, { label: 'Monthly Report' }]} />
      <PageHeader
        title="Monthly Attendance Report"
        description="Monthly attendance summary, records, admin mark present/absent, and audit trail."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={loadAudits} disabled={auditsLoading}>
              <ClipboardList className="h-4 w-4" />
              {auditsLoading ? 'Loading…' : 'Audits'}
            </Button>
            <Button variant="secondary" onClick={() => openSetModal()}>
              <Plus className="h-4 w-4" />
              Set attendance
            </Button>
            <Button onClick={onExport} disabled={!records.length}>
              <Download className="h-4 w-4" />
              Export CSV
            </Button>
          </div>
        }
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {tabs.map((t) => {
          const Icon = t.icon
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                'inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition',
                tab === t.id
                  ? 'border-primary/30 bg-primary/10 text-primary'
                  : 'border-border bg-white text-muted hover:text-ink',
              )}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          )
        })}
      </div>

      {tab === 'overview' ? (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Input
              label="Month"
              type="month"
              value={month}
              onChange={(e) => {
                setMonth(e.target.value)
                setPage(1)
              }}
            />
            <Select
              label="Department"
              value={department}
              onChange={(e) => {
                setDepartment(e.target.value)
                setPage(1)
              }}
              placeholder="All departments"
              options={departments.map((d) => ({ value: d._id, label: d.name }))}
            />
            <Select
              label="Employee"
              value={employeeFilter}
              onChange={(e) => {
                setEmployeeFilter(e.target.value)
                setPage(1)
              }}
              placeholder="All employees"
              options={employees.map((e) => ({
                value: e._id,
                label: `${e.name}${e.employeeId ? ` (${e.employeeId})` : ''}`,
              }))}
            />
            <Select
              label="Status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value)
                setPage(1)
              }}
              placeholder="All statuses"
              options={[
                { value: 'COMPLETED', label: 'Completed' },
                { value: 'OPEN', label: 'Open' },
                { value: 'ABSENT', label: 'Absent' },
              ]}
            />
            <div className="flex items-end">
              <Button className="w-full" variant="secondary" onClick={fetchReport} disabled={loading}>
                <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
                Refresh
              </Button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard title="Present days" value={summary?.presentDays ?? '—'} />
            <StatCard title="Absent days" value={summary?.absentDays ?? '—'} />
            <StatCard title="Completed" value={summary?.completedDays ?? '—'} />
            <StatCard title="Total work" value={summary?.totalWorkDuration || '—'} />
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div className="card p-5">
              <h3 className="text-base font-semibold text-ink">Attendance breakdown</h3>
              <p className="text-sm text-muted">
                {meta?.from && meta?.to ? `${meta.from} → ${meta.to}` : month}
                {meta?.timezone ? ` · ${meta.timezone}` : ''}
                {meta?.officeTimings ? ` · Office ${officeTimingLabel(meta.officeTimings)}` : ''}
              </p>
              <div className="mt-4 h-72">
                {loading ? (
                  <div className="flex h-full items-center justify-center text-sm text-muted">Loading…</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                      <Tooltip />
                      <Bar dataKey="count" fill="#E63A2C" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="card p-5">
              <h3 className="text-base font-semibold text-ink">Summary</h3>
              <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                {[
                  ['Days in month', summary?.daysInMonth],
                  ['Open days', summary?.openDays],
                  ['Marked absent', summary?.markedAbsentDays],
                  ['Unmarked absent', summary?.unmarkedAbsentDays],
                  ['Work hours', summary?.totalWorkHours],
                  ['Records', pagination.total],
                  ...(summary?.timing
                    ? [
                        ['Late days', summary.timing.lateDays],
                        ['Left early', summary.timing.earlyLeaveDays],
                        ['Short days', summary.timing.shortDays],
                        ['Total short', summary.timing.totalShortDuration],
                        ['Total overtime', summary.timing.totalOvertimeDuration],
                      ]
                    : []),
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl border border-border bg-app/40 px-3 py-2">
                    <dt className="text-xs text-muted">{label}</dt>
                    <dd className="mt-1 font-semibold text-ink">{value ?? '—'}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>

          <div className="card mt-4 overflow-hidden">
            <div className="border-b border-border px-4 py-3">
              <h3 className="text-base font-semibold text-ink">Attendance records</h3>
            </div>
            {loading ? (
              <div className="py-16 text-center text-sm text-muted">Loading records…</div>
            ) : (
              <>
                <DataTable
                  columns={columns}
                  rows={records}
                  emptyTitle="No attendance records for this filter"
                  rowKey={(r) => r.id || `${r.dateKey}-${r.employee?.id}`}
                />
                <Pagination
                  page={pagination.page}
                  pageSize={pagination.limit || 31}
                  total={pagination.total}
                  onPageChange={setPage}
                />
              </>
            )}
          </div>
        </>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Select
              label="Employee"
              value={empMonthId}
              onChange={(e) => setEmpMonthId(e.target.value)}
              placeholder="Select employee"
              options={employees.map((e) => ({
                value: e._id,
                label: `${e.name}${e.employeeId ? ` (${e.employeeId})` : ''}`,
              }))}
            />
            <Input label="Month" type="month" value={empMonth} onChange={(e) => setEmpMonth(e.target.value)} />
            <div className="flex items-end">
              <Button className="w-full" onClick={() => loadEmployeeMonth()} disabled={empMonthLoading}>
                {empMonthLoading ? 'Loading…' : 'Load calendar'}
              </Button>
            </div>
          </div>

          {empMonthData ? (
            <>
              <div className="card p-5">
                <div className="flex flex-wrap items-center gap-3">
                  <Avatar
                    name={empMonthData.employee?.name}
                    src={empMonthData.employee?.profilePhoto?.url}
                  />
                  <div>
                    <p className="font-semibold text-ink">{empMonthData.employee?.name}</p>
                    <p className="text-sm text-muted">
                      {empMonthData.employee?.employeeId} · {empMonthData.month}
                    </p>
                  </div>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
                  <StatCard title="Present" value={empMonthData.summary?.presentDays ?? 0} />
                  <StatCard title="Absent" value={empMonthData.summary?.absentDays ?? 0} />
                  <StatCard title="On leave" value={empMonthData.summary?.leaveDays ?? 0} />
                  <StatCard title="Completed" value={empMonthData.summary?.completedDays ?? 0} />
                  <StatCard title="Work" value={empMonthData.summary?.totalWorkDuration || '0h 00m'} />
                </div>
                {empMonthData.summary?.timing ? (
                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    <StatCard
                      title="Short by"
                      value={empMonthData.summary.timing.totalShortDuration}
                      trendLabel={`${empMonthData.summary.timing.shortDays} short day(s)`}
                    />
                    <StatCard
                      title="Overtime"
                      value={empMonthData.summary.timing.totalOvertimeDuration}
                    />
                    <StatCard
                      title="Late arrivals"
                      value={empMonthData.summary.timing.lateDays}
                      trendLabel={`${empMonthData.summary.timing.earlyLeaveDays} left early`}
                    />
                  </div>
                ) : null}
              </div>

              <div className="card p-5">
                <h3 className="mb-4 text-base font-semibold text-ink">Month calendar</h3>
                <div className="grid grid-cols-7 gap-2 text-center text-xs font-medium text-muted">
                  {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                    <div key={d}>{d}</div>
                  ))}
                </div>
                <div className="mt-2 grid grid-cols-7 gap-2">
                  {(() => {
                    const first = empMonthData.calendar?.[0]?.dateKey
                    if (!first) return null
                    // JS getDay: 0 Sun … align to Mon-start
                    const jsDay = new Date(`${first}T00:00:00`).getDay()
                    const offset = (jsDay + 6) % 7
                    const pads = Array.from({ length: offset }, (_, i) => (
                      <div key={`pad-${i}`} className="aspect-square" />
                    ))
                    const cells = (empMonthData.calendar || []).map((day) => {
                      const tone =
                        day.status === 'COMPLETED'
                          ? 'bg-success/15 border-success/30 text-success'
                          : day.status === 'OPEN'
                            ? 'bg-warning/15 border-warning/40 text-warning-ink'
                            : day.status === 'ON_LEAVE'
                              ? 'bg-brand-blue/10 border-brand-blue/30 text-brand-blue'
                              : day.status === 'UPCOMING'
                                ? 'bg-app border-border text-muted'
                                : 'bg-danger/10 border-danger/20 text-danger'
                      const leaveLabel = day.leave
                        ? `${day.leave.leaveType?.code || 'Leave'}${day.leave.halfDay ? ' ½' : ''}`
                        : null
                      return (
                        <button
                          key={day.dateKey}
                          type="button"
                          title={`${day.dateKey}: ${day.status}${leaveLabel ? ` (${leaveLabel})` : ''}`}
                          onClick={() =>
                            openSetModal(
                              prefillFromRecord({
                                employee: empMonthData.employee?._id || empMonthId,
                                dateKey: day.dateKey,
                                record: day.record,
                              }),
                            )
                          }
                          className={cn(
                            'aspect-square rounded-lg border p-1 text-left transition hover:ring-2 hover:ring-primary/30',
                            tone,
                          )}
                        >
                          <span className="text-[11px] font-semibold">{day.dateKey.slice(-2)}</span>
                          <span className="mt-1 block truncate text-[10px] opacity-80">
                            {day.status === 'ON_LEAVE' ? leaveLabel : day.status}
                          </span>
                          {leaveLabel && day.status !== 'ON_LEAVE' ? (
                            <span className="block truncate text-[10px] text-brand-blue">{leaveLabel}</span>
                          ) : null}
                          {day.record?.timing?.shortByMinutes ? (
                            <span className="block truncate text-[10px] font-medium text-danger">
                              -{day.record.timing.shortLabel}
                            </span>
                          ) : day.record?.timing?.isLate ? (
                            <span className="block truncate text-[10px] font-medium text-warning">Late</span>
                          ) : null}
                        </button>
                      )
                    })
                    return [...pads, ...cells]
                  })()}
                </div>
              </div>
            </>
          ) : (
            <div className="card py-16 text-center text-sm text-muted">
              Select an employee and month to view the attendance calendar.
            </div>
          )}
        </div>
      )}

      <AttendanceDetailModal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        detail={detail}
        audits={detailAudits}
      />

      <SetAttendanceModal
        key={setModal.key}
        open={setModal.open}
        onClose={() => setSetModal((m) => ({ ...m, open: false }))}
        initial={setModal.initial}
        employees={employees}
        onSaved={onAttendanceSaved}
      />

      <Drawer open={auditsOpen} onClose={() => setAuditsOpen(false)} title="Attendance audits" side="right">
        {audits.length ? (
          <ul className="space-y-3">
            {audits.map((a) => (
              <li key={a._id} className="rounded-xl border border-border p-3 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold text-ink">{a.action}</p>
                  <span className="text-xs text-muted">{a.dateKey}</span>
                </div>
                <p className="mt-1 text-muted">
                  {a.employee?.name || 'Employee'} · by {a.actor?.name || a.actorType || 'System'}
                </p>
                {a.remark ? <p className="mt-1 text-xs text-muted">{a.remark}</p> : null}
                <p className="mt-1 text-xs text-muted">
                  {a.createdAt ? format(new Date(a.createdAt), 'dd MMM yyyy, hh:mm a') : ''}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">No audits for this range.</p>
        )}
      </Drawer>
    </div>
  )
}
