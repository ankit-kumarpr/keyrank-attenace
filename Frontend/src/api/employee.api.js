import api from './axiosClient'
import { getApiErrorMessage } from './auth.api'

export { getApiErrorMessage }

export async function listEmployees(params = {}) {
  const { data } = await api.get('/admin/employees/list', { params })
  return data
}

export async function getEmployee(id) {
  const { data } = await api.get(`/admin/employees/details/${id}`)
  return data
}

export async function createEmployee(formData) {
  const { data } = await api.post('/admin/employees/create', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return data
}

export async function updateEmployee(id, formData) {
  const { data } = await api.patch(`/admin/employees/update/${id}`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return data
}

export async function changeEmployeeStatus(id, status) {
  const { data } = await api.patch(`/admin/employees/status/${id}`, { status })
  return data
}

export async function resetEmployeePassword(id) {
  const { data } = await api.post(`/admin/employees/reset-password/${id}`)
  return data
}

export async function deleteEmployee(id) {
  const { data } = await api.delete(`/admin/employees/${id}`)
  return data
}

/** Build multipart payload matching backend employee create/update */
export function buildEmployeeFormData(values, { isCreate = true, profilePhotoFile = null, removeProfilePhoto = false } = {}) {
  const fd = new FormData()

  fd.append('name', values.name.trim())
  if (isCreate || values.email) fd.append('email', values.email.trim())
  fd.append('phone', String(values.phone).trim())
  fd.append('department', values.department)
  fd.append('designation', values.designation)
  fd.append('salary', String(values.salary))
  fd.append('joiningDate', values.joiningDate)
  fd.append('dob', values.dob)
  fd.append('responsibility', values.responsibility)

  const address = {
    city: values.city,
    state: values.state,
    pincode: values.pincode,
    locality: values.locality,
    street: values.street,
    ...(values.landmark ? { landmark: values.landmark } : {}),
  }
  fd.append('address', JSON.stringify(address))

  if (!isCreate && values.status) {
    fd.append('status', values.status)
  }

  if (profilePhotoFile) {
    fd.append('profilePhoto', profilePhotoFile)
  }
  if (!isCreate && removeProfilePhoto) {
    fd.append('removeProfilePhoto', 'true')
  }

  return fd
}
