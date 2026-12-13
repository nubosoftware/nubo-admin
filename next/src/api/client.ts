import axios, { type AxiosRequestConfig, type AxiosResponseHeaders, type RawAxiosResponseHeaders } from 'axios'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'

// Requests go to the origin root ("api/x" -> "/api/x"), not the page path (/html/admin-next/).
// VITE_API_BASE is a dev-only override (prefixed when set).
export const http = axios.create()

http.interceptors.request.use((cfg) => {
  cfg.baseURL = import.meta.env.VITE_API_BASE || '/'
  const token = useSessionStore().adminLoginToken
  if (token) cfg.headers.Authorization = `OAuth ${token}`
  return cfg
})

http.interceptors.response.use(
  (res) => res,
  (err) => {
    // No response at all = request failed / no reply; HTTP error statuses are not network errors.
    // A cancelled request (navigation away, superseded search) is not a network failure.
    if (axios.isCancel(err) || err?.code === 'ERR_CANCELED') return Promise.reject(err)
    // A client timeout (e.g. the 60 s syslog limit) is reported by the page itself, not the global dialog.
    if (err?.code === 'ECONNABORTED' || err?.code === 'ETIMEDOUT') return Promise.reject(err)
    if (axios.isAxiosError(err) && !err.response) useUiStore().networkError = true
    return Promise.reject(err)
  },
)

/**
 * An HTTP error of a blob request carries its body as a Blob: a JSON body replaces it (so `errText` finds the server's
 * `message`); anything else is left as is. Returns the same error.
 */
async function parseBlobError(e: unknown): Promise<unknown> {
  const res = axios.isAxiosError(e) ? e.response : undefined
  if (res && res.data instanceof Blob) {
    try {
      const body: unknown = JSON.parse(await res.data.text())
      if (body && typeof body === 'object') res.data = body
    } catch {
      // Not JSON (e.g. a plain-text 404): keep the blob.
    }
  }
  return e
}

export const api = {
  get: async <T>(url: string, cfg?: AxiosRequestConfig): Promise<T> => (await http.get<T>(url, cfg)).data,
  post: async <T>(url: string, data?: unknown, cfg?: AxiosRequestConfig): Promise<T> =>
    (await http.post<T>(url, data, cfg)).data,
  put: async <T>(url: string, data?: unknown, cfg?: AxiosRequestConfig): Promise<T> =>
    (await http.put<T>(url, data, cfg)).data,
  del: async <T>(url: string, cfg?: AxiosRequestConfig): Promise<T> => (await http.delete<T>(url, cfg)).data,
  /** GET as a blob with the response headers (for `downloadBlob`: Content-Disposition, JSON error replies). */
  getBlob: async (url: string, cfg?: AxiosRequestConfig): Promise<{ blob: Blob; headers: RawAxiosResponseHeaders | AxiosResponseHeaders }> => {
    try {
      const res = await http.get<Blob>(url, { ...cfg, responseType: 'blob' })
      return { blob: res.data, headers: res.headers }
    } catch (e) {
      throw await parseBlobError(e)
    }
  },
}
