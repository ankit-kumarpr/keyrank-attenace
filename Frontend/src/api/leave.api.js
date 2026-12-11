import api from './axiosClient'
import { getApiErrorMessage } from './auth.api'

export { getApiErrorMessage }

// ─── Leave types ──────────────────────────────────────────────────────────────
export async function listLeaveTypes(params = {}) {
  const { data } = await api.get('/admin/leave-types/list', { params })
  return data
}

export async function createLeaveType(payload) {
  const { data } = await api.post('/admin/leave-types/create', payload)
  return data
}

export async function updateLeaveType(id, payload) {
  const { data } = await api.patch(`/admin/leave-types/update/${id}`, payload)
  return data
}

export async function changeLeaveTypeStatus(id, status) {
  const { data } = await api.patch(`/admin/leave-types/status/${id}`, { status })
  return data
}

export async function deleteLeaveType(id) {
  const { data } = await api.delete(`/admin/leave-types/${id}`)
  return data
}

// ─── Allocations ──────────────────────────────────────────────────────────────
export async function listAllocations(params = {}) {
  const { data } = await api.get('/admin/leave-allocations/list', { params })
  return data
}

export async function bulkAssignAllocations(payload) {
  const { data } = await api.post('/admin/leave-allocations/bulk', payload)
  return data
}

export async function updateAllocation(id, payload) {
  const { data } = await api.patch(`/admin/leave-allocations/update/${id}`, payload)
  return data
}

export async function deleteAllocation(id) {
  const { data } = await api.delete(`/admin/leave-allocations/${id}`)
  return data
}

export async function getEmployeeLeaveBalance(employeeId, year) {
  const { data } = await api.get(`/admin/leave-allocations/employee/${employeeId}`, { params: { year } })
  return data
}

// ─── Leave requests ───────────────────────────────────────────────────────────
export async function listLeaves(params = {}) {
  const { data } = await api.get('/admin/leaves/list', { params })
  return data
}

export async function getLeave(id) {
  const { data } = await api.get(`/admin/leaves/details/${id}`)
  return data
}

export async function createLeave(formData) {
  const { data } = await api.post('/admin/leaves/create', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return data
}

export async function updateLeave(id, formData) {
  const { data } = await api.patch(`/admin/leaves/update/${id}`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return data
}

export async function changeLeaveStatus(id, payload) {
  const { data } = await api.patch(`/admin/leaves/status/${id}`, payload)
  return data
}

export async function deleteLeave(id) {
  const { data } = await api.delete(`/admin/leaves/${id}`)
  return data
}

/** Multipart payload for admin leave create / update */
export function buildLeaveFormData(values, { isCreate = true, file = null, removeAttachment = false } = {}) {
  const fd = new FormData()
  if (isCreate) {
    fd.append('employee', values.employee)
    if (values.status) fd.append('status', values.status)
  }
  fd.append('leaveType', values.leaveType)
  fd.append('durationType', values.durationType)
  fd.append('fromDate', values.fromDate)
  if (values.durationType === 'MULTI_DAY') fd.append('toDate', values.toDate)
  if (values.durationType === 'HALF_DAY') fd.append('halfDaySession', values.halfDaySession)
  fd.append('reason', values.reason.trim())
  fd.append('adminRemark', (values.adminRemark || '').trim())
  if (file) fd.append('attachment', file)
  if (!isCreate && removeAttachment) fd.append('removeAttachment', 'true')
  return fd
}

export const DURATION_LABELS = {
  FULL_DAY: 'Full day',
  HALF_DAY: 'Half day',
  MULTI_DAY: 'Multiple days',
}

export const SESSION_LABELS = {
  FIRST_HALF: 'First half',
  SECOND_HALF: 'Second half',
}

export const LEAVE_STATUS_TONE = {
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'danger',
}
