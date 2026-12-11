import api from './axiosClient'
import { getApiErrorMessage } from './auth.api'

export { getApiErrorMessage }

export async function getCompanyProfile() {
  const { data } = await api.get('/admin/company-profile')
  return data
}

export async function updateCompanyProfile(values = {}, { logoFile = null, removeLogo = false } = {}) {
  const fd = new FormData()

  if (values.name != null) fd.append('name', values.name)
  if (values.latitude != null) fd.append('latitude', String(values.latitude))
  if (values.longitude != null) fd.append('longitude', String(values.longitude))
  if (values.attendanceRangeMeters != null) {
    fd.append('attendanceRangeMeters', String(values.attendanceRangeMeters))
  }
  if (values.officeStartTime != null) fd.append('officeStartTime', values.officeStartTime)
  if (values.officeEndTime != null) fd.append('officeEndTime', values.officeEndTime)
  if (values.graceMinutes != null) fd.append('graceMinutes', String(values.graceMinutes))
  if (values.address) {
    fd.append('address', JSON.stringify(values.address))
  }
  if (logoFile) fd.append('logo', logoFile)
  if (removeLogo) fd.append('removeLogo', 'true')

  const { data } = await api.patch('/admin/company-profile', fd, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return data
}
