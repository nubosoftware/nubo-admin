import axios, { type AxiosRequestConfig } from 'axios'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'

// Relative URLs resolve against the page origin; VITE_API_BASE is a dev-only override.
export const http = axios.create({ baseURL: import.meta.env.VITE_API_BASE || '' })

http.interceptors.request.use((cfg) => {
  const token = useSessionStore().adminLoginToken
  if (token) cfg.headers.Authorization = `OAuth ${token}`
  return cfg
})

http.interceptors.response.use(
  (res) => res,
  (err) => {
    // No response at all = request failed / no reply; HTTP error statuses are not network errors.
    if (axios.isAxiosError(err) && !err.response) useUiStore().networkError = true
    return Promise.reject(err)
  },
)

export const api = {
  get: async <T>(url: string, cfg?: AxiosRequestConfig): Promise<T> => (await http.get<T>(url, cfg)).data,
  post: async <T>(url: string, data?: unknown, cfg?: AxiosRequestConfig): Promise<T> =>
    (await http.post<T>(url, data, cfg)).data,
  put: async <T>(url: string, data?: unknown, cfg?: AxiosRequestConfig): Promise<T> =>
    (await http.put<T>(url, data, cfg)).data,
  del: async <T>(url: string, cfg?: AxiosRequestConfig): Promise<T> => (await http.delete<T>(url, cfg)).data,
}
