import api from './axiosClient'
import { getApiErrorMessage } from './auth.api'

export { getApiErrorMessage }

export async function getAttendanceReport(params = {}) {
  const { data } = await api.get('/admin/attendance/report', { params })
  return data
}

/** Every employee for one day: { data, counts, pagination, meta } */
export async function getDailyAttendance(params = {}) {
  const { data } = await api.get('/admin/attendance/daily', { params })
  return data
}

export async function getEmployeeMonthReport(employeeId, params = {}) {
  const { data } = await api.get(`/admin/attendance/employee/${employeeId}`, { params })
  return data
}

export async function getAttendanceDetails(id) {
  const { data } = await api.get(`/admin/attendance/details/${id}`)
  return data
}

export async function setAttendance(formData) {
  const { data } = await api.patch('/admin/attendance/set', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return data
}

export async function getAttendanceAudits(params = {}) {
  const { data } = await api.get('/admin/attendance/audits', { params })
  return data
}

/** Build multipart body for admin set-attendance */
export function buildSetAttendanceFormData(values) {
  const fd = new FormData()
  fd.append('employee', values.employee)
  fd.append('dateKey', values.dateKey)
  fd.append('status', values.status)
  if (values.remark) fd.append('remark', values.remark)

  if (values.status !== 'ABSENT') {
    if (values.punchInTime) fd.append('punchInTime', values.punchInTime)
    if (values.punchOutTime) fd.append('punchOutTime', values.punchOutTime)
    if (values.punchInPhoto) fd.append('punchInPhoto', values.punchInPhoto)
    if (values.punchOutPhoto) fd.append('punchOutPhoto', values.punchOutPhoto)
  }

  return fd
}
