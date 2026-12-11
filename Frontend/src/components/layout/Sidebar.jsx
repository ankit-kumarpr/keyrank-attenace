import { useEffect, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  Users,
  Building2,
  Briefcase,
  BarChart3,
  UserCircle,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  CalendarDays,
  LifeBuoy,
  LogOut,
  Landmark,
  CalendarCheck,
  CalendarCog,
  CalendarPlus,
  CalendarClock,
  ClipboardCheck,
} from 'lucide-react'
import { cn } from '../../utils/cn'
import { useUI } from '../../context/UIContext'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { Avatar } from '../ui/Avatar'
import { BrandLogo, BrandMark } from '../ui/BrandMark'

const primaryLinks = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/employees', label: 'Employees', icon: Users },
  { to: '/departments', label: 'Departments', icon: Building2 },
  { to: '/designations', label: 'Designations', icon: Briefcase },
  {
    label: 'Attendance',
    icon: CalendarClock,
    children: [
      { to: '/attendance', label: 'Daily Attendance', icon: ClipboardCheck },
      { to: '/reports', label: 'Monthly Report', icon: BarChart3 },
    ],
  },
  {
    label: 'Leave',
    icon: CalendarDays,
    children: [
      { to: '/leaves', label: 'Leave Requests', icon: CalendarCheck },
      { to: '/leave-types', label: 'Leave Types', icon: CalendarCog },
      { to: '/leave-allocations', label: 'Leave Allocation', icon: CalendarPlus },
    ],
  },
  { to: '/company-profile', label: 'Company Profile', icon: Landmark },
]

const linkClass = (isActive, collapsed) =>
  cn(
    'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition',
    isActive ? 'bg-primary/10 text-primary' : 'text-muted hover:bg-app hover:text-ink',
    collapsed && 'justify-center px-2',
  )

function NavGroup({ group, collapsed, onNavigate }) {
  const { pathname } = useLocation()
  const childActive = group.children.some((c) => pathname === c.to || pathname.startsWith(`${c.to}/`))
  const [open, setOpen] = useState(childActive)

  useEffect(() => {
    if (childActive) setOpen(true)
  }, [childActive])

  const Icon = group.icon
  const expanded = open || collapsed

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={expanded}
        title={collapsed ? group.label : undefined}
        className={cn(
          linkClass(false, collapsed),
          'w-full',
          childActive && !expanded && 'text-primary',
          collapsed && 'hidden',
        )}
      >
        <Icon className="h-4 w-4 shrink-0" />
        <span className="flex-1 text-left">{group.label}</span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 transition-transform', expanded && 'rotate-180')} />
      </button>

      {expanded ? (
        <div className={cn('space-y-1', !collapsed && 'mt-1 ml-4 border-l border-border pl-2')}>
          {group.children.map((child) => {
            const ChildIcon = child.icon
            return (
              <NavLink
                key={child.to}
                to={child.to}
                onClick={onNavigate}
                className={({ isActive }) => linkClass(isActive, collapsed)}
                title={collapsed ? child.label : undefined}
              >
                <ChildIcon className="h-4 w-4 shrink-0" />
                {!collapsed ? <span>{child.label}</span> : null}
              </NavLink>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}

export function Sidebar({ mobile }) {
  const { sidebarCollapsed, toggleSidebar, closeMobileNav } = useUI()
  const { session, logout } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()
  const collapsed = !mobile && sidebarCollapsed

  const onLogout = async () => {
    await logout()
    toast({ title: 'Signed out', description: 'You have been logged out.', variant: 'success' })
    navigate('/login', { replace: true })
  }

  return (
    <div className="flex h-full flex-col">
      <div className={cn('flex h-16 items-center gap-2 border-b border-border px-4', collapsed && 'justify-center px-2')}>
        {collapsed ? <BrandMark /> : <BrandLogo className="h-10 max-w-full" />}
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto p-3">
        {!collapsed ? <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">Overview</p> : null}
        {primaryLinks.map((link) => {
          if (link.children) {
            return (
              <NavGroup
                key={link.label}
                group={link}
                collapsed={collapsed}
                onNavigate={mobile ? closeMobileNav : undefined}
              />
            )
          }
          const Icon = link.icon
          return (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              onClick={mobile ? closeMobileNav : undefined}
              className={({ isActive }) => linkClass(isActive, collapsed)}
              title={collapsed ? link.label : undefined}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {!collapsed ? <span>{link.label}</span> : null}
            </NavLink>
          )
        })}

        {!collapsed ? <p className="mt-4 px-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">Account</p> : null}
        <NavLink
          to="/profile"
          onClick={mobile ? closeMobileNav : undefined}
          className={({ isActive }) =>
            cn(
              'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition',
              isActive ? 'bg-primary/10 text-primary' : 'text-muted hover:bg-app hover:text-ink',
              collapsed && 'justify-center px-2',
            )
          }
          title={collapsed ? 'My Profile' : undefined}
        >
          <UserCircle className="h-4 w-4 shrink-0" />
          {!collapsed ? <span>My Profile</span> : null}
        </NavLink>

        <button
          type="button"
          onClick={() =>
            toast({
              title: 'Help & Support',
              description: 'Demo panel — contact your Keyrank admin for production support.',
            })
          }
          className={cn(
            'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-muted transition hover:bg-app hover:text-ink',
            collapsed && 'justify-center px-2',
          )}
          title={collapsed ? 'Help & Support' : undefined}
        >
          <LifeBuoy className="h-4 w-4 shrink-0" />
          {!collapsed ? <span>Help & Support</span> : null}
        </button>
      </nav>

      <div className="border-t border-border p-3">
        {!collapsed ? (
          <div className="mb-3 rounded-xl border border-border bg-app p-3">
            <div className="flex items-center gap-3">
              <Avatar name={session?.name || 'Admin'} src={session?.profilePhoto?.url} size="sm" />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-ink">{session?.name || 'Administrator'}</p>
                <p className="truncate text-xs text-muted">{session?.email}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-border bg-white px-3 py-2 text-sm font-medium text-muted hover:text-danger"
            >
              <LogOut className="h-4 w-4" />
              Log out
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onLogout}
            className="mb-2 flex w-full items-center justify-center rounded-xl border border-border py-2 text-muted hover:text-danger"
            title="Log out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        )}

        {!mobile ? (
          <button
            type="button"
            onClick={toggleSidebar}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-border py-2 text-sm text-muted hover:bg-app hover:text-ink"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
            {!collapsed ? <span>Collapse</span> : null}
          </button>
        ) : null}
      </div>
    </div>
  )
}
