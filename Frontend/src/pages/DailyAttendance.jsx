import { useCallback, useEffect, useState } from 'react'
import { addDays, format } from 'date-fns'
import {
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Eye,
  Pencil,
  Plane,
  RefreshCw,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react'
import { getApiErrorMessage, getAttendanceDetails, getDailyAttendance } from '../api/attendance.api'
import { listDepartments } from '../api/department.api'
import { listEmployees } from '../api/employee.api'
import { useToast } from '../context/ToastContext'
import { exportCsv } from '../utils/exportCsv'
import { useDebouncedValue } from '../utils/useDebouncedValue'
import { cn } from '../utils/cn'
import {
  AttendanceDetailModal,
  PunchDistance,
  formatDistance,
  formatPunch,
} from '../components/attendance/AttendanceDetailModal'
import { SetAttendanceModal, prefillFromRecord } from '../components/attendance/SetAttendanceModal'
import { TimingFlags, WorkTiming, officeTimingLabel, timingCsvColumns } from '../components/attendance/WorkTiming'
import { Breadcrumbs } from '../components/layout/Breadcrumbs'
import { DataTable } from '../components/tables/DataTable'
import { Avatar } from '../components/ui/Avatar'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { PageHeader } from '../components/ui/PageHeader'
import { Pagination } from '../components/ui/Pagination'
import { SearchInput } from '../components/ui/SearchInput'
import { Select } from '../components/ui/Select'
import { StatCard } from '../components/ui/StatCard'

const todayKey = () => format(new Date(), 'yyyy-MM-dd')
const shiftDay = (key, delta) => format(addDays(new Date(`${key}T00:00:00`), delta), 'yyyy-MM-dd')
const PAGE_SIZE = 25

const DAY_STATUS = {
  WORKING: { label: 'Working', pastLabel: 'No punch-out', tone: 'warning' },
  COMPLETED: { label: 'Completed', tone: 'success' },
  ABSENT: { label: 'Absent', tone: 'danger' },
  ON_LEAVE: { label: 'On leave', tone: 'info' },
  NOT_MARKED: { label: 'Not punched yet', tone: 'default' },
}

const statusLabel = (status, isToday) => {
  const s = DAY_STATUS[status]
  if (!s) return status
  return !isToday && s.pastLabel ? s.pastLabel : s.label
}

const leaveLabel = (leave) => {
  if (!leave) return ''
  const code = leave.leaveType?.code || 'Leave'
  if (leave.durationType !== 'HALF_DAY') return code
  return `${code} · ${leave.halfDaySession === 'SECOND_HALF' ? '2nd half' : '1st half'}`
}

function PunchCell({ punch }) {
  if (!punch?.time) return <span className="text-muted">—</span>
  return (
    <div className="flex items-center gap-2">
      {punch.photo?.url ? (
        <a href={punch.photo.url} target="_blank" rel="noreferrer" title="Open photo">
          <img src={punch.photo.url} alt="" className="h-9 w-9 rounded-lg object-cover" />
        </a>
      ) : null}
      <div>
        <p className="whitespace-nowrap">{formatPunch(punch, 'hh:mm a')}</p>
        <PunchDistance location={punch.location} className="whitespace-nowrap" />
      </div>
    </div>
  )
}

export default function DailyAttendance() {
  const { toast } = useToast()

  const [date, setDate] = useState(todayKey)
  const [status, setStatus] = useState('')
  const [department, setDepartment] = useState('')
  const [sortBy, setSortBy] = useState('name')
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search)
  const [page, setPage] = useState(1)

  const [rows, setRows] = useState([])
  const [counts, setCounts] = useState(null)
  const [pagination, setPagination] = useState({ total: 0, page: 1, pages: 1, limit: PAGE_SIZE })
  const [meta, setMeta] = useState(null)
  const [loading, setLoading] = useState(true)
  const [lastUpdated, setLastUpdated] = useState(null)

  const [departments, setDepartments] = useState([])
  const [employees, setEmployees] = useState([])

  const [detailOpen, setDetailOpen] = useState(false)
  const [detail, setDetail] = useState(null)
  const [detailAudits, setDetailAudits] = useState([])
  const [setModal, setSetModal] = useState({ open: false, key: 0, initial: {} })

  const isToday = date === todayKey()

  const queryParams = useCallback(
    (extra = {}) => ({
      date,
      status: status || undefined,
      department: department || undefined,
      search: debouncedSearch.trim() || undefined,
      sortBy,
      page,
      limit: PAGE_SIZE,
      ...extra,
    }),
    [date, status, department, debouncedSearch, sortBy, page],
  )

  const fetchDaily = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true)
      try {
        const res = await getDailyAttendance(queryParams())
        setRows(res.data || [])
        setCounts(res.counts || null)
        setPagination(res.pagination || { total: 0, page: 1, pages: 1, limit: PAGE_SIZE })
        setMeta(res.meta || null)
        setLastUpdated(new Date())
      } catch (error) {
        if (!silent) {
          toast({ title: 'Failed to load attendance', description: getApiErrorMessage(error), variant: 'danger' })
          setRows([])
          setCounts(null)
        }
      } finally {
        if (!silent) setLoading(false)
      }
    },
    [queryParams, toast],
  )

  useEffect(() => {
    fetchDaily()
  }, [fetchDaily])

  // Keep today's board live while the page is open
  useEffect(() => {
    if (!isToday) return undefined
    const id = setInterval(() => fetchDaily({ silent: true }), 60000)
    return () => clearInterval(id)
  }, [isToday, fetchDaily])

  useEffect(() => {
    Promise.all([
      listDepartments({ page: 1, limit: 100, status: 'ACTIVE' }),
      listEmployees({ page: 1, limit: 100 }),
    ])
      .then(([deptRes, empRes]) => {
        setDepartments(deptRes.data || [])
        setEmployees(empRes.data || [])
      })
      .catch((error) =>
        toast({ title: 'Failed to load filters', description: getApiErrorMessage(error), variant: 'danger' }),
      )
  }, [toast])

  const changeDate = (next) => {
    if (!next || next > todayKey()) return
    setDate(next)
    setPage(1)
    if (next !== todayKey() && status === 'NOT_MARKED') setStatus('')
  }

  const openDetails = async (row) => {
    try {
      const res = await getAttendanceDetails(row.attendance.id)
      setDetail(res.data)
      setDetailAudits(res.audits || [])
      setDetailOpen(true)
    } catch (error) {
      toast({ title: 'Failed to load details', description: getApiErrorMessage(error), variant: 'danger' })
    }
  }

  const openSetModal = (initial = { dateKey: date }) => {
    setSetModal((m) => ({ open: true, key: m.key + 1, initial }))
  }

  const onExport = async () => {
    try {
      const res = await getDailyAttendance(queryParams({ page: 1, limit: 200 }))
      exportCsv(`attendance-${date}.csv`, res.data || [], [
        { label: 'Date', getValue: () => date },
        { label: 'Employee', getValue: (r) => r.employee?.name },
        { label: 'Employee ID', getValue: (r) => r.employee?.employeeId },
        { label: 'Department', getValue: (r) => r.employee?.department?.name },
        { label: 'Status', getValue: (r) => statusLabel(r.dayStatus, isToday) },
        { label: 'Punch In', getValue: (r) => formatPunch(r.attendance?.punchIn, 'HH:mm').replace('—', '') },
        { label: 'Punch In Distance', getValue: (r) => formatDistance(r.attendance?.punchIn?.location?.distanceMeters) },
        { label: 'Punch Out', getValue: (r) => formatPunch(r.attendance?.punchOut, 'HH:mm').replace('—', '') },
        { label: 'Punch Out Distance', getValue: (r) => formatDistance(r.attendance?.punchOut?.location?.distanceMeters) },
        { label: 'Work Duration', getValue: (r) => r.attendance?.workDuration },
        ...timingCsvColumns((r) => r.attendance),
        { label: 'Leave', getValue: (r) => leaveLabel(r.leave) },
        { label: 'Marked By', getValue: (r) => r.attendance?.markedBy },
        { label: 'Remark', getValue: (r) => r.attendance?.remark },
      ])
      toast({ title: 'CSV exported', variant: 'success' })
    } catch (error) {
      toast({ title: 'Export failed', description: getApiErrorMessage(error), variant: 'danger' })
    }
  }

  const tabs = [
    { id: '', label: 'All', count: counts?.total },
    { id: 'PRESENT', label: 'Present', count: counts?.present },
    { id: 'WORKING', label: isToday ? 'Working now' : 'No punch-out', count: counts?.working },
    { id: 'COMPLETED', label: 'Completed', count: counts?.completed },
    { id: 'ABSENT', label: 'Absent', count: counts?.absent },
    { id: 'ON_LEAVE', label: 'On leave', count: counts?.onLeave },
    ...(isToday ? [{ id: 'NOT_MARKED', label: 'Not punched yet', count: counts?.notMarked }] : []),
    ...(meta?.officeTimings
      ? [
          { id: 'LATE', label: 'Late', count: counts?.late },
          { id: 'SHORT', label: 'Short hours', count: counts?.short },
        ]
      : []),
  ]

  const columns = [
    {
      id: 'emp',
      header: 'Employee',
      cell: (r) => (
        <div className="flex items-center gap-3">
          <Avatar name={r.employee?.name} src={r.employee?.profilePhoto?.url} size="sm" />
          <div className="min-w-0">
            <p className="truncate font-medium text-ink">{r.employee?.name}</p>
            <p className="truncate text-xs text-muted">
              {r.employee?.employeeId}
              {r.employee?.department?.name ? ` · ${r.employee.department.name}` : ''}
            </p>
          </div>
        </div>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      cell: (r) => (
        <div className="space-y-1">
          <Badge tone={DAY_STATUS[r.dayStatus]?.tone}>{statusLabel(r.dayStatus, isToday)}</Badge>
          {r.leave && r.dayStatus !== 'ON_LEAVE' ? (
            <p className="text-xs text-brand-blue">Leave: {leaveLabel(r.leave)}</p>
          ) : null}
          <TimingFlags timing={r.attendance?.timing} />
        </div>
      ),
    },
    { id: 'in', header: 'Punch in', cell: (r) => <PunchCell punch={r.attendance?.punchIn} /> },
    { id: 'out', header: 'Punch out', cell: (r) => <PunchCell punch={r.attendance?.punchOut} /> },
    {
      id: 'dur',
      header: 'Worked',
      cell: (r) => <WorkTiming record={r.attendance} />,
    },
    {
      id: 'note',
      header: 'Leave / remark',
      cell: (r) => {
        const text = r.dayStatus === 'ON_LEAVE' ? `${leaveLabel(r.leave)} — ${r.leave?.reason || ''}` : r.attendance?.remark
        return (
          <div className="max-w-[220px]">
            <p className="truncate text-sm" title={text}>
              {text || '—'}
            </p>
            {r.attendance?.markedBy === 'ADMIN' ? <p className="text-xs text-muted">Set by admin</p> : null}
          </div>
        )
      },
    },
    {
      id: 'actions',
      header: '',
      cell: (r) => (
        <div className="flex justify-end gap-0.5">
          {r.attendance ? (
            <Button variant="ghost" title="View details & photos" onClick={() => openDetails(r)}>
              <Eye className="h-4 w-4" />
            </Button>
          ) : null}
          <Button
            variant="ghost"
            title={r.attendance ? 'Edit attendance' : 'Mark attendance'}
            onClick={() => openSetModal(prefillFromRecord({ employee: r.employee?._id, dateKey: date, record: r.attendance }))}
          >
            <Pencil className="h-4 w-4" />
          </Button>
        </div>
      ),
    },
  ]

  return (
    <div>
      <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Attendance' }, { label: 'Daily' }]} />
      <PageHeader
        title="Daily Attendance"
        description="Who came in, who is working, who is absent or on leave — for any day."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => fetchDaily()} disabled={loading}>
              <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
              Refresh
            </Button>
            <Button variant="secondary" onClick={() => openSetModal()}>
              <CalendarCheck className="h-4 w-4" />
              Set attendance
            </Button>
            <Button onClick={onExport} disabled={!counts?.total}>
              <Download className="h-4 w-4" />
              Export CSV
            </Button>
          </div>
        }
      />

      <div className="card mb-4 flex flex-wrap items-center gap-3 p-4">
        <Button variant="secondary" title="Previous day" onClick={() => changeDate(shiftDay(date, -1))}>
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <input
          type="date"
          value={date}
          max={todayKey()}
          onChange={(e) => changeDate(e.target.value)}
          className="rounded-[10px] border border-border bg-white px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
        />
        <Button
          variant="secondary"
          title="Next day"
          disabled={isToday}
          onClick={() => changeDate(shiftDay(date, 1))}
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
        {!isToday ? (
          <Button variant="ghost" onClick={() => changeDate(todayKey())}>
            Go to today
          </Button>
        ) : null}
        <div className="ml-auto text-right">
          <p className="text-sm font-semibold text-ink">
            {format(new Date(`${date}T00:00:00`), 'EEEE, dd MMMM yyyy')}
            {isToday ? <Badge tone="success" className="ml-2">Live</Badge> : null}
          </p>
          <p className="text-xs text-muted">
            {lastUpdated ? `Updated ${format(lastUpdated, 'hh:mm:ss a')}` : ''}
            {meta?.timezone ? ` · ${meta.timezone}` : ''}
            {meta?.officeTimings ? ` · Office ${officeTimingLabel(meta.officeTimings)}` : ''}
            {isToday ? ' · auto-refreshes every minute' : ''}
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard title="Employees" value={counts?.total ?? '—'} icon={Users} />
        <StatCard
          title="Present"
          value={counts?.present ?? '—'}
          icon={UserCheck}
          trendLabel={
            counts
              ? `${counts.attendanceRate}% attendance${meta?.officeTimings ? ` · ${counts.late} late` : ''}`
              : undefined
          }
        />
        <StatCard
          title={isToday ? 'Working now' : 'No punch-out'}
          value={counts?.working ?? '—'}
          icon={Clock}
          trendLabel={
            counts
              ? `${counts.completed} completed · ${counts.totalWorkDuration}${
                  meta?.officeTimings && counts.short ? ` · ${counts.short} short` : ''
                }`
              : undefined
          }
        />
        <StatCard title="On leave" value={counts?.onLeave ?? '—'} icon={Plane} />
        <StatCard
          title="Absent"
          value={counts?.absent ?? '—'}
          icon={UserX}
          trendLabel={isToday && counts ? `${counts.notMarked} not punched yet` : undefined}
        />
      </div>

      <div className="mt-4 mb-4 flex flex-wrap gap-2">
        {tabs.map((tab) => (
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
            <span className="rounded-full bg-app px-2 py-0.5 text-xs text-ink">{tab.count ?? 0}</span>
          </button>
        ))}
      </div>

      <div className="card overflow-hidden">
        <div className="grid gap-3 border-b border-border p-4 sm:grid-cols-3">
          <SearchInput
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="Search name, ID, email, phone…"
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
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            options={[
              { value: 'name', label: 'Sort by name' },
              { value: 'punchIn', label: 'Sort by punch-in time' },
            ]}
          />
        </div>
        {loading ? (
          <div className="py-16 text-center text-sm text-muted">Loading attendance…</div>
        ) : (
          <>
            <DataTable
              columns={columns}
              rows={rows}
              rowKey={(r) => r.employee?._id}
              emptyTitle="No employees match this filter"
            />
            <Pagination page={pagination.page} pageSize={pagination.limit || PAGE_SIZE} total={pagination.total} onPageChange={setPage} />
          </>
        )}
      </div>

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
        onSaved={() => fetchDaily({ silent: true })}
      />
    </div>
  )
}
