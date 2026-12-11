import api from './axiosClient'
import { getApiErrorMessage } from './auth.api'

export { getApiErrorMessage }

export async function listDepartments(params = {}) {
  const { data } = await api.get('/admin/departments/list', { params })
  return data
}

export async function getDepartment(id) {
  const { data } = await api.get(`/admin/departments/details/${id}`)
  return data
}

export async function createDepartment(payload) {
  const { data } = await api.post('/admin/departments/create', payload)
  return data
}

export async function updateDepartment(id, payload) {
  const { data } = await api.patch(`/admin/departments/update/${id}`, payload)
  return data
}

export async function changeDepartmentStatus(id, status) {
  const { data } = await api.patch(`/admin/departments/status/${id}`, { status })
  return data
}

export async function deleteDepartment(id) {
  const { data } = await api.delete(`/admin/departments/${id}`)
  return data
}
