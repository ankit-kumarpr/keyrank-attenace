import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { formatISO } from 'date-fns'
import { createSeedData, defaultProfile } from '../data/seed'
import { KEYS, readJson, writeJson } from '../utils/storage'

const DataContext = createContext(null)

function loadData() {
  const stored = readJson(KEYS.data, null)
  if (stored?.departments?.length) return stored
  const seed = createSeedData()
  writeJson(KEYS.data, seed)
  return seed
}

function loadProfile() {
  const stored = readJson(KEYS.profile, null)
  if (stored) return stored
  writeJson(KEYS.profile, defaultProfile)
  return defaultProfile
}

function uid(prefix) {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`
}

export function DataProvider({ children }) {
  const [data, setData] = useState(() => loadData())
  const [profile, setProfile] = useState(() => loadProfile())

  const persistData = useCallback((next) => {
    writeJson(KEYS.data, next)
    setData(next)
  }, [])

  const pushActivity = useCallback((message, type = 'general') => {
    setData((prev) => {
      const activity = {
        id: uid('act'),
        type,
        message,
        createdAt: formatISO(new Date()),
      }
      const next = {
        ...prev,
        activities: [activity, ...(prev.activities || [])].slice(0, 50),
      }
      writeJson(KEYS.data, next)
      return next
    })
  }, [])

  const getDepartmentById = useCallback((id) => data.departments.find((d) => d.id === id), [data.departments])
  const getDesignationById = useCallback((id) => data.designations.find((d) => d.id === id), [data.designations])
  const getEmployeeById = useCallback((id) => data.employees.find((e) => e.id === id), [data.employees])

  const employeesInDepartment = useCallback(
    (departmentId) => data.employees.filter((e) => e.departmentId === departmentId),
    [data.employees],
  )

  const employeesInDesignation = useCallback(
    (designationId) => data.employees.filter((e) => e.designationId === designationId),
    [data.employees],
  )

  const addDepartment = useCallback(
    (payload) => {
      const dept = {
        id: uid('dept'),
        createdAt: formatISO(new Date()),
        ...payload,
      }
      persistData({ ...data, departments: [...data.departments, dept] })
      pushActivity(`Department "${dept.name}" created`, 'department')
      return dept
    },
    [data, persistData, pushActivity],
  )

  const updateDepartment = useCallback(
    (id, payload) => {
      const departments = data.departments.map((d) => (d.id === id ? { ...d, ...payload } : d))
      persistData({ ...data, departments })
      const dept = departments.find((d) => d.id === id)
      pushActivity(`Department "${dept?.name}" updated`, 'department')
    },
    [data, persistData, pushActivity],
  )

  const deleteDepartment = useCallback(
    (id) => {
      const assigned = employeesInDepartment(id)
      if (assigned.length) {
        return { ok: false, error: `Cannot delete: ${assigned.length} employee(s) assigned` }
      }
      const dept = getDepartmentById(id)
      const departments = data.departments.filter((d) => d.id !== id)
      const designations = data.designations.filter((d) => d.departmentId !== id)
      persistData({ ...data, departments, designations })
      pushActivity(`Department "${dept?.name}" deleted`, 'department')
      return { ok: true }
    },
    [data, employeesInDepartment, getDepartmentById, persistData, pushActivity],
  )

  const addDesignation = useCallback(
    (payload) => {
      const item = {
        id: uid('des'),
        createdAt: formatISO(new Date()),
        ...payload,
      }
      persistData({ ...data, designations: [...data.designations, item] })
      pushActivity(`Designation "${item.name}" added`, 'designation')
      return item
    },
    [data, persistData, pushActivity],
  )

  const updateDesignation = useCallback(
    (id, payload) => {
      const designations = data.designations.map((d) => (d.id === id ? { ...d, ...payload } : d))
      persistData({ ...data, designations })
      const des = designations.find((d) => d.id === id)
      pushActivity(`Designation "${des?.name}" updated`, 'designation')
    },
    [data, persistData, pushActivity],
  )

  const deleteDesignation = useCallback(
    (id) => {
      const assigned = employeesInDesignation(id)
      if (assigned.length) {
        return { ok: false, error: `Cannot delete: ${assigned.length} employee(s) assigned` }
      }
      const des = getDesignationById(id)
      const designations = data.designations.filter((d) => d.id !== id)
      persistData({ ...data, designations })
      pushActivity(`Designation "${des?.name}" deleted`, 'designation')
      return { ok: true }
    },
    [data, employeesInDesignation, getDesignationById, persistData, pushActivity],
  )

  const addEmployee = useCallback(
    (payload) => {
      const employee = {
        id: uid('emp'),
        createdAt: formatISO(new Date()),
        updatedAt: formatISO(new Date()),
        ...payload,
      }
      persistData({ ...data, employees: [...data.employees, employee] })
      pushActivity(`${employee.firstName} ${employee.lastName} added to workforce`, 'employee')
      return employee
    },
    [data, persistData, pushActivity],
  )

  const updateEmployee = useCallback(
    (id, payload) => {
      const employees = data.employees.map((e) =>
        e.id === id ? { ...e, ...payload, updatedAt: formatISO(new Date()) } : e,
      )
      persistData({ ...data, employees })
      const emp = employees.find((e) => e.id === id)
      pushActivity(`${emp?.firstName} ${emp?.lastName} profile updated`, 'employee')
    },
    [data, persistData, pushActivity],
  )

  const deleteEmployee = useCallback(
    (id) => {
      const emp = getEmployeeById(id)
      const employees = data.employees.filter((e) => e.id !== id)
      persistData({ ...data, employees })
      pushActivity(`${emp?.firstName} ${emp?.lastName} removed from workforce`, 'employee')
    },
    [data, getEmployeeById, persistData, pushActivity],
  )

  const updateProfile = useCallback((payload) => {
    const next = { ...profile, ...payload }
    writeJson(KEYS.profile, next)
    setProfile(next)
  }, [profile])

  const value = useMemo(
    () => ({
      data,
      profile,
      departments: data.departments,
      designations: data.designations,
      employees: data.employees,
      activities: data.activities || [],
      getDepartmentById,
      getDesignationById,
      getEmployeeById,
      employeesInDepartment,
      employeesInDesignation,
      addDepartment,
      updateDepartment,
      deleteDepartment,
      addDesignation,
      updateDesignation,
      deleteDesignation,
      addEmployee,
      updateEmployee,
      deleteEmployee,
      updateProfile,
    }),
    [
      data,
      profile,
      getDepartmentById,
      getDesignationById,
      getEmployeeById,
      employeesInDepartment,
      employeesInDesignation,
      addDepartment,
      updateDepartment,
      deleteDepartment,
      addDesignation,
      updateDesignation,
      deleteDesignation,
      addEmployee,
      updateEmployee,
      deleteEmployee,
      updateProfile,
    ],
  )

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>
}

export function useData() {
  const ctx = useContext(DataContext)
  if (!ctx) throw new Error('useData must be used within DataProvider')
  return ctx
}