import axios from 'axios'

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? 'http://localhost:8000/api',
  headers: { 'Content-Type': 'application/json' },
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('unitrack.access_token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

let refreshing: Promise<string | null> | null = null

async function refreshAccessToken(): Promise<string | null> {
  const refresh = localStorage.getItem('unitrack.refresh_token')
  if (!refresh) return null
  try {
    const { data } = await axios.post<{ access_token: string; refresh_token: string }>(
      `${import.meta.env.VITE_API_URL ?? 'http://localhost:8000/api'}/auth/refresh`,
      { refresh_token: refresh },
    )
    localStorage.setItem('unitrack.access_token', data.access_token)
    localStorage.setItem('unitrack.refresh_token', data.refresh_token)
    return data.access_token
  } catch {
    localStorage.removeItem('unitrack.access_token')
    localStorage.removeItem('unitrack.refresh_token')
    return null
  }
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config
    if (error.response?.status === 401 && !original._retry) {
      original._retry = true
      if (!refreshing) refreshing = refreshAccessToken().finally(() => { refreshing = null })
      const token = await refreshing
      if (token) {
        original.headers.Authorization = `Bearer ${token}`
        return api(original)
      }
      window.dispatchEvent(new CustomEvent('unitrack-unauthorized'))
    }
    return Promise.reject(error)
  },
)

export async function loginRequest(email: string, password: string) {
  const { data } = await api.post<{ access_token: string; refresh_token: string }>('/auth/login', { email, password })
  localStorage.setItem('unitrack.refresh_token', data.refresh_token)
  return data
}