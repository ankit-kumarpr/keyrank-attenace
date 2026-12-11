import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, LogOut, Menu } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { useUI } from '../../context/UIContext'
import { Avatar } from '../ui/Avatar'
import { Button } from '../ui/Button'
import { SearchInput } from '../ui/SearchInput'

export function Header() {
  const navigate = useNavigate()
  const { logout, session } = useAuth()
  const { toast } = useToast()
  const { openMobileNav, globalSearch, setGlobalSearch } = useUI()
  const [loggingOut, setLoggingOut] = useState(false)

  const onSubmitSearch = (e) => {
    e.preventDefault()
    const q = globalSearch.trim()
    if (!q) return
    navigate(`/employees?q=${encodeURIComponent(q)}`)
    setGlobalSearch('')
  }

  const onLogout = async () => {
    setLoggingOut(true)
    await logout()
    setLoggingOut(false)
    toast({ title: 'Signed out', description: 'Logged out successfully.', variant: 'success' })
    navigate('/login', { replace: true })
  }

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-white/90 backdrop-blur">
      <div className="brand-stripe h-1" />
      <div className="flex h-[60px] items-center gap-3 px-4 lg:px-6">
        <button
          type="button"
          className="rounded-lg p-2 text-muted hover:bg-app lg:hidden"
          onClick={openMobileNav}
          aria-label="Open navigation"
        >
          <Menu className="h-5 w-5" />
        </button>

        <form className="relative hidden max-w-xl flex-1 md:block" onSubmit={onSubmitSearch}>
          <SearchInput
            value={globalSearch}
            onChange={(e) => setGlobalSearch(e.target.value)}
            placeholder="Search employees…"
          />
        </form>

        <div className="ml-auto flex items-center gap-2">
          <button type="button" className="hidden rounded-lg p-2 text-muted hover:bg-app sm:inline-flex" aria-label="Notifications">
            <Bell className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => navigate('/profile')}
            className="hidden items-center gap-2 rounded-xl border border-border px-2 py-1.5 sm:flex hover:bg-app"
          >
            <Avatar name={session?.name || 'Admin'} src={session?.profilePhoto?.url} size="sm" />
            <span className="max-w-[8rem] truncate text-sm font-medium text-ink">
              {session?.name?.split(' ')[0] || 'Admin'}
            </span>
          </button>
          <Button variant="ghost" onClick={onLogout} disabled={loggingOut} title="Sign out">
            <LogOut className="h-4 w-4" />
            <span className="hidden sm:inline">{loggingOut ? '…' : 'Logout'}</span>
          </Button>
        </div>
      </div>
      {session ? (
        <p className="border-t border-border px-4 py-1.5 text-xs text-muted lg:px-6 md:hidden">
          Signed in as {session.email}
        </p>
      ) : null}
    </header>
  )
}