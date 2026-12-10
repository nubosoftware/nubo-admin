import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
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

  it('uses relative url', async () => {
    mock.onPost('api/x').reply((cfg) => [200, { url: cfg.url, base: cfg.baseURL ?? '' }])
    const r = await api.post<{ url: string; base: string }>('api/x', { a: 1 })
    expect(r.url).toBe('api/x')
    expect(r.url.startsWith('/')).toBe(false)
    expect(r.base).toBe('')
  })

  it('network error sets ui.networkError and rejects', async () => {
    mock.onGet('api/down').networkError()
    await expect(api.get('api/down')).rejects.toBeTruthy()
    expect(useUiStore().networkError).toBe(true)
  })

  it('HTTP 500 rejects without networkError', async () => {
    mock.onGet('api/boom').reply(500, {})
    await expect(api.get('api/boom')).rejects.toBeTruthy()
    expect(useUiStore().networkError).toBe(false)
  })
})
