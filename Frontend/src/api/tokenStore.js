/** In-memory only — no localStorage / sessionStorage */
let accessToken = null
let refreshToken = null

export const tokenStore = {
  getAccessToken: () => accessToken,
  getRefreshToken: () => refreshToken,
  setTokens: (access, refresh) => {
    accessToken = access || null
    refreshToken = refresh || null
  },
  clear: () => {
    accessToken = null
    refreshToken = null
  },
}
