import { useCallback, useEffect, useMemo, useState } from 'react'
import { format, formatDistanceToNow, subMonths, startOfMonth } from 'date-fns'
import { Briefcase, Building2, CalendarCheck, UserCheck, Users } from 'lucide-react'
import { Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { listEmployees, getApiErrorMessage } from '../api/employee.api'
import { listDepartments } from '../api/department.api'
import { listDesignations } from '../api/designation.api'
import { Link } from 'react-router-dom'
import { getAttendanceAudits, getDailyAttendance } from '../api/attendance.api'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { Avatar } from '../components/ui/Avatar'
import { Badge } from '../components/ui/Badge'
import { PageHeader } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { Button } from '../components/ui/Button'

const COLORS = ['#E63A2C', '#3C7CEE', '#29A34D', '#F0B401', '#EE8A80', '#86ACF4', '#7CC895', '#F5D05E']

const statusTone = {
  ACTIVE: 'success',
  INACTIVE: 'default',
  BLOCKED: 'danger',
}

function buildJoinersSeries(employees) {
  const now = new Date()
  const buckets = []
  for (let i = 11; i >= 0; i -= 1) {
    const d = startOfMonth(subMonths(now, i))
    buckets.push({
      key: format(d, 'yyyy-MM'),
      month: format(d, 'MMM'),
      count: 0,
    })
  }
  const index = new Map(buckets.map((b, i) => [b.key, i]))
  employees.forEach((emp) => {
    const raw = emp.joiningDate || emp.createdAt
    if (!raw) return
    const key = format(new Date(raw), 'yyyy-MM')
    const idx = index.get(key)
    if (idx != null) buckets[idx].count += 1
  })
  return buckets.map(({ month, count }) => ({ month, count }))
}

export default function Dashboard() {
  const { session } = useAuth()
  const { toast } = useToast()

  const [loading, setLoading] = useState(true)
  const [stats, setStats] = useState({
    totalEmployees: 0,
    activeEmployees: 0,
    inactiveEmployees: 0,
    blockedEmployees: 0,
    departments: 0,
    designations: 0,
  })
  const [employeesSample, setEmployeesSample] = useState([])
  const [departments, setDepartments] = useState([])
  const [today, setToday] = useState(null)
  const [audits, setAudits] = useState([])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [
        allEmp,
        activeEmp,
        inactiveEmp,
        blockedEmp,
        recentEmp,
        deptRes,
        desigRes,
        attendanceRes,
        auditsRes,
      ] = await Promise.all([
        listEmployees({ page: 1, limit: 1 }),
        listEmployees({ page: 1, limit: 1, status: 'ACTIVE' }),
        listEmployees({ page: 1, limit: 1, status: 'INACTIVE' }),
        listEmployees({ page: 1, limit: 1, status: 'BLOCKED' }),
        listEmployees({ page: 1, limit: 100 }),
        listDepartments({ page: 1, limit: 100 }),
        listDesignations({ page: 1, limit: 100 }),
        getDailyAttendance({ page: 1, limit: 1 }),
        getAttendanceAudits({ page: 1, limit: 10 }),
      ])

      setStats({
        totalEmployees: allEmp.pagination?.total || 0,
        activeEmployees: activeEmp.pagination?.total || 0,
        inactiveEmployees: inactiveEmp.pagination?.total || 0,
        blockedEmployees: blockedEmp.pagination?.total || 0,
        departments: deptRes.pagination?.total || (deptRes.data || []).length,
        designations: desigRes.pagination?.total || (desigRes.data || []).length,
      })
      setEmployeesSample(recentEmp.data || [])
      setDepartments(deptRes.data || [])
      setToday(attendanceRes.counts || null)
      setAudits(auditsRes.data || [])
    } catch (error) {
      toast({ title: 'Failed to load dashboard', description: getApiErrorMessage(error), variant: 'danger' })
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    load()
  }, [load])

  const growth = useMemo(() => buildJoinersSeries(employeesSample), [employeesSample])

  const deptChart = useMemo(() => {
    const counts = new Map()
    employeesSample.forEach((e) => {
      const name = e.department?.name || 'Unassigned'
      counts.set(name, (counts.get(name) || 0) + 1)
    })
    if (!counts.size && departments.length) {
      return departments.slice(0, 8).map((d) => ({ name: d.name, value: 0 }))
    }
    return [...counts.entries()]
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8)
  }, [employeesSample, departments])

  const recentEmployees = useMemo(
    () =>
      [...employeesSample]
        .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
        .slice(0, 6),
    [employeesSample],
  )

  const firstName = session?.name?.split(' ')[0] || 'Admin'
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'

  return (
    <div>
      <PageHeader
        title={`${greeting}, ${firstName}`}
        description="Live overview of workforce, attendance, and recent activity."
        actions={
          <Button variant="secondary" onClick={load} disabled={loading}>
            {loading ? 'Refreshing…' : 'Refresh'}
          </Button>
        }
      />

      {loading ? (
        <div className="card py-16 text-center text-sm text-muted">Loading dashboard…</div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              title="Total employees"
              value={stats.totalEmployees}
              icon={Users}
              trendLabel={`${stats.activeEmployees} active`}
            />
            <StatCard
              title="Active employees"
              value={stats.activeEmployees}
              icon={UserCheck}
              trendLabel={`${stats.inactiveEmployees} inactive · ${stats.blockedEmployees} blocked`}
            />
            <StatCard
              title="Departments"
              value={stats.departments}
              icon={Building2}
              trendLabel={`${stats.designations} designations`}
            />
            <Link to="/attendance" className="block rounded-2xl transition hover:ring-2 hover:ring-primary/20">
              <StatCard
                title="Present today"
                value={today ? `${today.present} / ${today.total}` : '—'}
                icon={CalendarCheck}
                trendLabel={
                  today
                    ? `${today.absent} absent · ${today.onLeave} on leave · ${today.notMarked} not punched`
                    : 'Open daily attendance'
                }
                className="h-full"
              />
            </Link>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div className="card flex items-center justify-between p-4">
              <div>
                <p className="text-sm text-muted">Active</p>
                <p className="mt-1 text-xl font-semibold text-ink">{stats.activeEmployees}</p>
              </div>
              <span className="h-2.5 w-2.5 rounded-full bg-success" />
            </div>
            <div className="card flex items-center justify-between p-4">
              <div>
                <p className="text-sm text-muted">Inactive</p>
                <p className="mt-1 text-xl font-semibold text-ink">{stats.inactiveEmployees}</p>
              </div>
              <span className="h-2.5 w-2.5 rounded-full bg-muted" />
            </div>
            <div className="card flex items-center justify-between p-4">
              <div>
                <p className="text-sm text-muted">Blocked</p>
                <p className="mt-1 text-xl font-semibold text-ink">{stats.blockedEmployees}</p>
              </div>
              <span className="h-2.5 w-2.5 rounded-full bg-danger" />
            </div>
          </div>

          <div className="mt-6 grid gap-4 xl:grid-cols-3">
            <div className="card p-5 xl:col-span-2">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-ink">New joiners</h3>
                  <p className="text-sm text-muted">Joins over the last 12 months (from loaded records)</p>
                </div>
                <Briefcase className="h-4 w-4 text-muted" />
              </div>
              <div className="mt-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={growth}>
                    <XAxis dataKey="month" tick={{ fontSize: 12 }} stroke="#9CA3AF" />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12 }} stroke="#9CA3AF" />
                    <Tooltip />
                    <Line type="monotone" dataKey="count" stroke="#E63A2C" strokeWidth={2.5} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card p-5">
              <h3 className="text-base font-semibold text-ink">By department</h3>
              <p className="text-sm text-muted">Workforce distribution</p>
              <div className="mt-2 h-64">
                {deptChart.some((d) => d.value > 0) ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={deptChart} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={2}>
                        {deptChart.map((_, i) => (
                          <Cell key={i} fill={COLORS[i % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-muted">No employee data yet</div>
                )}
              </div>
            </div>
          </div>

          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            <div className="card p-5">
              <h3 className="text-base font-semibold text-ink">Recent employees</h3>
              {recentEmployees.length ? (
                <ul className="mt-4 divide-y divide-border">
                  {recentEmployees.map((emp) => (
                    <li key={emp._id} className="flex items-center gap-3 py-3">
                      <Avatar name={emp.name} src={emp.profilePhoto?.url} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-ink">{emp.name}</p>
                        <p className="truncate text-xs text-muted">
                          {emp.designation?.name || '—'} · {emp.department?.name || '—'}
                        </p>
                      </div>
                      <Badge tone={statusTone[emp.status] || 'default'}>{emp.status}</Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-6 text-sm text-muted">No employees yet.</p>
              )}
            </div>

            <div className="card p-5">
              <h3 className="text-base font-semibold text-ink">Recent attendance activity</h3>
              {audits.length ? (
                <ul className="mt-4 space-y-3">
                  {audits.map((act) => (
                    <li key={act._id} className="rounded-xl border border-border bg-app/50 px-3 py-2.5">
                      <p className="text-sm text-ink">
                        <span className="font-medium">{act.action}</span>
                        {act.employee?.name ? ` · ${act.employee.name}` : ''}
                        {act.dateKey ? ` · ${act.dateKey}` : ''}
                      </p>
                      <p className="mt-1 text-xs text-muted">
                        {act.actor?.name ? `By ${act.actor.name} · ` : ''}
                        {act.createdAt
                          ? formatDistanceToNow(new Date(act.createdAt), { addSuffix: true })
                          : ''}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-6 text-sm text-muted">No attendance activity yet.</p>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
