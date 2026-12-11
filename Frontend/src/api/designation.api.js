import api from './axiosClient'
import { getApiErrorMessage } from './auth.api'

export { getApiErrorMessage }

export async function listDesignations(params = {}) {
  const { data } = await api.get('/admin/designations/list', { params })
  return data
}

export async function getDesignation(id) {
  const { data } = await api.get(`/admin/designations/details/${id}`)
  return data
}

export async function listDesignationsByDepartment(departmentId) {
  const { data } = await api.get(`/admin/designations/list/department/${departmentId}`)
  return data
}

export async function createDesignation(payload) {
  const { data } = await api.post('/admin/designations/create', payload)
  return data
}

export async function updateDesignation(id, payload) {
  const { data } = await api.patch(`/admin/designations/update/${id}`, payload)
  return data
}

export async function changeDesignationStatus(id, status) {
  const { data } = await api.patch(`/admin/designations/status/${id}`, { status })
  return data
}

export async function deleteDesignation(id) {
  const { data } = await api.delete(`/admin/designations/${id}`)
  return data
}
