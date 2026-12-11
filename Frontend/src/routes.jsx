import { Navigate } from 'react-router-dom'
import { AppShell } from './components/layout/AppShell'
import { ProtectedRoute } from './components/layout/ProtectedRoute'
import Dashboard from './pages/Dashboard'
import Departments from './pages/Departments'
import Designations from './pages/Designations'
import Employees from './pages/Employees'
import EmployeeForm from './pages/EmployeeForm'
import CompanyProfile from './pages/CompanyProfile'
import DailyAttendance from './pages/DailyAttendance'
import LeaveAllocations from './pages/LeaveAllocations'
import Leaves from './pages/Leaves'
import LeaveTypes from './pages/LeaveTypes'
import Login from './pages/Login'
import Profile from './pages/Profile'
import Reports from './pages/Reports'

export const routes = [
  {
    path: '/login',
    element: <Login />,
  },
  {
    path: '/',
    element: (
      <ProtectedRoute>
        <AppShell />
      </ProtectedRoute>
    ),
    children: [
      { index: true, element: <Dashboard /> },
      { path: 'employees', element: <Employees /> },
      { path: 'employees/new', element: <EmployeeForm /> },
      { path: 'employees/:id/edit', element: <EmployeeForm /> },
      { path: 'departments', element: <Departments /> },
      { path: 'designations', element: <Designations /> },
      { path: 'leaves', element: <Leaves /> },
      { path: 'leave-types', element: <LeaveTypes /> },
      { path: 'leave-allocations', element: <LeaveAllocations /> },
      { path: 'attendance', element: <DailyAttendance /> },
      { path: 'reports', element: <Reports /> },
      { path: 'company-profile', element: <CompanyProfile /> },
      { path: 'profile', element: <Profile /> },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
]