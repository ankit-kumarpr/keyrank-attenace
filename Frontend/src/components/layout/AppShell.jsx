import { Outlet } from 'react-router-dom'
import { Drawer } from '../ui/Drawer'
import { useUI } from '../../context/UIContext'
import { cn } from '../../utils/cn'
import { Header } from './Header'
import { Sidebar } from './Sidebar'

export function AppShell() {
  const { sidebarCollapsed, mobileNavOpen, closeMobileNav } = useUI()

  return (
    <div className="min-h-screen bg-app">
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-20 hidden flex-col border-r border-border bg-white transition-[width] duration-200 lg:flex',
          sidebarCollapsed ? 'w-[76px]' : 'w-64',
        )}
      >
        <Sidebar />
      </aside>

      <Drawer open={mobileNavOpen} onClose={closeMobileNav} title="Navigation">
        <Sidebar mobile />
      </Drawer>

      <div className={cn('flex min-h-screen flex-col transition-[padding] duration-200', sidebarCollapsed ? 'lg:pl-[76px]' : 'lg:pl-64')}>
        <Header />
        <main className="flex-1 p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}