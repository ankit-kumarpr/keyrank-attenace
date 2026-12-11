import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import {
  getApiErrorMessage,
  getMeRequest,
  loginRequest,
  logoutRequest,
  mapAuthUser,
  refreshTokenRequest,
} from '../api/auth.api'
import { tokenStore } from '../api/tokenStore'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [booting, setBooting] = useState(true)

  const applyUser = useCallback((raw) => {
    const next = mapAuthUser(raw)
    setUser(next)
    return next
  }, [])

  const login = useCallback(
    async (email, password) => {
      try {
        const data = await loginRequest({ email, password })
        if (!data?.success) {
          return { ok: false, error: data?.message || 'Login failed' }
        }

        const nextUser = data.data?.user
        if (!nextUser) {
          return { ok: false, error: 'Invalid login response' }
        }

        if (nextUser.userType !== 'ADMIN') {
          tokenStore.clear()
          return { ok: false, error: 'Only admin accounts can access this panel' }
        }

        tokenStore.setTokens(data.data.accessToken, data.data.refreshToken)
        const mapped = applyUser(nextUser)
        return { ok: true, user: mapped }
      } catch (error) {
        tokenStore.clear()
        setUser(null)
        return { ok: false, error: getApiErrorMessage(error, 'Invalid credentials') }
      }
    },
    [applyUser],
  )

  const logout = useCallback(async () => {
    try {
      await logoutRequest()
      return { ok: true }
    } catch (error) {
      tokenStore.clear()
      return { ok: false, error: getApiErrorMessage(error, 'Logout failed') }
    } finally {
      setUser(null)
    }
  }, [])

  const refreshProfile = useCallback(async () => {
    try {
      const data = await getMeRequest()
      if (data?.success && data?.data) {
        if (data.data.userType && data.data.userType !== 'ADMIN') {
          tokenStore.clear()
          setUser(null)
          return null
        }
        return applyUser(data.data)
      }
      return null
    } catch (error) {
      const code = error?.response?.data?.code
      if (code === 'TOKEN_EXPIRED') {
        try {
          await refreshTokenRequest()
          const data = await getMeRequest()
          if (data?.success && data?.data?.userType === 'ADMIN') {
            return applyUser(data.data)
          }
        } catch {
          tokenStore.clear()
          setUser(null)
          return null
        }
      }
      return null
    }
  }, [applyUser])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setBooting(true)
      try {
        // Cookie-based session (withCredentials) ya memory token — dono try
        let data = null
        try {
          data = await getMeRequest()
        } catch (error) {
          if (error?.response?.data?.code === 'TOKEN_EXPIRED') {
            await refreshTokenRequest()
            data = await getMeRequest()
          } else {
            // Cookie refresh without memory token
            try {
              await refreshTokenRequest()
              data = await getMeRequest()
            } catch {
              data = null
            }
          }
        }

        if (cancelled) return

        if (data?.success && data?.data) {
          if (data.data.userType !== 'ADMIN') {
            tokenStore.clear()
            setUser(null)
          } else {
            applyUser(data.data)
          }
        } else {
          setUser(null)
        }
      } catch {
        if (!cancelled) setUser(null)
      } finally {
        if (!cancelled) setBooting(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [applyUser])

  const value = useMemo(
    () => ({
      user,
      session: user
        ? {
            name: user.name,
            email: user.email,
            phone: user.phone,
            userType: user.userType,
            profilePhoto: user.profilePhoto,
            address: user.address,
          }
        : null,
      isAuthenticated: Boolean(user),
      booting,
      login,
      logout,
      refreshProfile,
      setUser: applyUser,
    }),
    [user, booting, login, logout, refreshProfile, applyUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
