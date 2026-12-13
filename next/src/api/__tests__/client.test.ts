import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import axios from 'axios'
import MockAdapter from 'axios-mock-adapter'
import { api, http } from '@/api/client'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'

let mock: MockAdapter

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  mock = new MockAdapter(http)
})

afterEach(() => vi.unstubAllEnvs())

describe('api client', () => {
  it('adds OAuth header when token set', async () => {
    useSessionStore().adminLoginToken = 'tok123'
    mock.onGet('api/ping').reply((cfg) => [200, { auth: cfg.headers?.Authorization }])
    expect(await api.get<{ auth: string }>('api/ping')).toEqual({ auth: 'OAuth tok123' })
  })

  it('no Authorization when token empty', async () => {
    useSessionStore().adminLoginToken = ''
    mock.onGet('api/ping').reply((cfg) => [200, { auth: cfg.headers?.Authorization ?? null }])
    expect(await api.get<{ auth: null }>('api/ping')).toEqual({ auth: null })
  })

  it('resolves api/x to the origin root /api/x when VITE_API_BASE is unset', async () => {
    vi.stubEnv('VITE_API_BASE', '')
    mock.onPost('api/x').reply((cfg) => [200, { path: http.getUri(cfg) }])
    expect((await api.post<{ path: string }>('api/x', { a: 1 })).path).toBe('/api/x')
  })

  it('prefixes VITE_API_BASE when set', async () => {
    vi.stubEnv('VITE_API_BASE', 'http://dev:8080/')
    mock.onGet('api/x').reply((cfg) => [200, { path: http.getUri(cfg) }])
    expect((await api.get<{ path: string }>('api/x')).path).toBe('http://dev:8080/api/x')
  })

  it('network error sets ui.networkError and rejects', async () => {
    mock.onGet('api/down').networkError()
    await expect(api.get('api/down')).rejects.toBeTruthy()
    expect(useUiStore().networkError).toBe(true)
  })

  it('a cancelled request does not set ui.networkError', async () => {
    mock.onGet('api/slow').reply(() => Promise.reject(new axios.CanceledError('cancelled')))
    await expect(api.get('api/slow')).rejects.toBeTruthy()
    expect(useUiStore().networkError).toBe(false)
  })

  it('a request timeout does not set ui.networkError (pages show their own message)', async () => {
    mock.onGet('api/hang').timeout()
    await expect(api.get('api/hang')).rejects.toMatchObject({ code: 'ECONNABORTED' })
    expect(useUiStore().networkError).toBe(false)
  })

  it('an ETIMEDOUT error does not set ui.networkError', async () => {
    mock.onGet('api/hang2').reply(() => Promise.reject(new axios.AxiosError('timeout', 'ETIMEDOUT')))
    await expect(api.get('api/hang2')).rejects.toBeTruthy()
    expect(useUiStore().networkError).toBe(false)
  })

  it('HTTP 500 rejects without networkError', async () => {
    mock.onGet('api/boom').reply(500, {})
    await expect(api.get('api/boom')).rejects.toBeTruthy()
    expect(useUiStore().networkError).toBe(false)
  })

  it('getBlob asks for a blob and returns it with the response headers', async () => {
    mock.onGet('api/file').reply((cfg) => [200, new Blob([cfg.responseType ?? '']), { 'content-disposition': 'attachment; filename="a.cer"' }])
    const r = await api.getBlob('api/file', { params: { x: 1 } })
    expect(await r.blob.text()).toBe('blob')
    expect(r.headers['content-disposition']).toBe('attachment; filename="a.cer"')
  })
})
