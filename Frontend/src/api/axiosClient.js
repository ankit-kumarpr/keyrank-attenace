import axios from 'axios'
import { API_BASE_URL } from '../config/env'
import { tokenStore } from './tokenStore'

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  withCredentials: true,
  headers: {
    Accept: 'application/json',
  },
})

api.interceptors.request.use((config) => {
  const token = tokenStore.getAccessToken()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

let refreshPromise = null

async function refreshAccessToken() {
  const refreshToken = tokenStore.getRefreshToken()
  if (!refreshToken) throw new Error('No refresh token')

  const { data } = await axios.post(
    `${API_BASE_URL}/auth/refresh-token`,
    { refreshToken },
    { withCredentials: true },
  )

  if (!data?.success || !data?.data?.accessToken) {
    throw new Error(data?.message || 'Token refresh failed')
  }

  tokenStore.setTokens(data.data.accessToken, data.data.refreshToken || refreshToken)
  return data.data.accessToken
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config
    const status = error.response?.status
    const code = error.response?.data?.code

    if (
      status === 401 &&
      code === 'TOKEN_EXPIRED' &&
      original &&
      !original._retry
    ) {
      original._retry = true
      try {
        if (!refreshPromise) {
          refreshPromise = refreshAccessToken().finally(() => {
            refreshPromise = null
          })
        }
        const newToken = await refreshPromise
        original.headers.Authorization = `Bearer ${newToken}`
        return api(original)
      } catch {
        tokenStore.clear()
      }
    }

    return Promise.reject(error)
  },
)

export default api
