import api from './axiosClient'
import { tokenStore } from './tokenStore'

export async function loginRequest({ email, password }) {
  const { data } = await api.post('/auth/login', { email, password })
  return data
}

export async function logoutRequest() {
  try {
    const { data } = await api.post('/auth/logout')
    return data
  } finally {
    tokenStore.clear()
  }
}

export async function getMeRequest() {
  const { data } = await api.get('/auth/me')
  return data
}

export async function getMyProfileRequest() {
  const { data } = await api.get('/auth/profile')
  return data
}

export async function updateMyProfileRequest(values = {}, { file = null, removePhoto = false } = {}) {
  const fd = new FormData()

  if (values.name != null) fd.append('name', values.name)
  if (values.email != null) fd.append('email', values.email)
  if (values.phone != null) fd.append('phone', values.phone)
  if (values.currentPassword) fd.append('currentPassword', values.currentPassword)
  if (values.newPassword) fd.append('newPassword', values.newPassword)

  if (values.address) {
    fd.append('address', JSON.stringify(values.address))
  }

  if (file) fd.append('profilePhoto', file)
  if (removePhoto) fd.append('removeProfilePhoto', 'true')

  const { data } = await api.patch('/auth/profile', fd, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  // A password change revokes older tokens; the server returns the replacement pair
  if (data?.tokens?.accessToken) {
    tokenStore.setTokens(data.tokens.accessToken, data.tokens.refreshToken)
  }
  return data
}

/** @deprecated use updateMyProfileRequest */
export async function updateMyProfilePhotoRequest({ file = null, remove = false } = {}) {
  return updateMyProfileRequest({}, { file, removePhoto: remove })
}

export async function refreshTokenRequest() {
  const refreshToken = tokenStore.getRefreshToken()
  const { data } = await api.post('/auth/refresh-token', refreshToken ? { refreshToken } : {})
  if (data?.success && data?.data?.accessToken) {
    tokenStore.setTokens(data.data.accessToken, data.data.refreshToken || refreshToken)
  }
  return data
}

export function getApiErrorMessage(error, fallback = 'Something went wrong') {
  return error?.response?.data?.message || error?.message || fallback
}

export function mapAuthUser(raw) {
  if (!raw) return null
  return {
    id: raw._id || raw.id,
    name: raw.name,
    email: raw.email,
    phone: raw.phone,
    userType: raw.userType,
    status: raw.status,
    address: raw.address,
    department: raw.department,
    designation: raw.designation,
    profilePhoto: raw.profilePhoto,
    createdAt: raw.createdAt,
  }
}
