import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import MockAdapter from 'axios-mock-adapter'
import { http } from '@/api/client'
import { useSessionStore } from '@/stores/session'
import { openSse, SseHttpError, useApi } from '../api'
import { fmtDuration, httpErrorMessage } from '../helpers'

let mock: MockAdapter
beforeEach(() => {
  setActivePinia(createPinia())
  useSessionStore().adminLoginToken = 'tok123'
  mock = new MockAdapter(http)
})
afterEach(() => {
  mock.restore()
  vi.unstubAllGlobals()
})

describe('useApi', () => {
  it('get/post/put/del with per-call headers, timeout and params; auth header added', async () => {
    mock.onGet('api/x').reply((cfg) => [200, { h: cfg.headers?.['X-Test'], auth: cfg.headers?.Authorization, t: cfg.timeout, p: cfg.params }])
    mock.onPost('api/x').reply((cfg) => [200, { body: JSON.parse(cfg.data as string) }])
    mock.onPut('api/x').reply(200, { put: true })
    mock.onDelete('api/x').reply(200, { del: true })
    const api = useApi()
    expect(await api.get('api/x', { headers: { 'X-Test': '1' }, timeout: 5000, params: { a: 1 } })).toEqual({
      h: '1', auth: 'OAuth tok123', t: 5000, p: { a: 1 },
    })
    expect(await api.post('api/x', { a: 1 })).toEqual({ body: { a: 1 } })
    expect(await api.put('api/x', {})).toEqual({ put: true })
    expect(await api.del('api/x')).toEqual({ del: true })
  })

  it("get with responseType 'blob' answers a Blob, with the auth header", async () => {
    mock.onGet('api/img').reply((cfg) => [200, new Blob([cfg.responseType ?? 'none'], { type: 'image/png' }), { 'content-type': 'image/png' }])
    const b = await useApi().get<Blob>('api/img', { responseType: 'blob' })
    expect(b).toBeInstanceOf(Blob)
    expect(await b.text()).toBe('blob')
  })

  it('upload uses the given method and sends the file as multipart', async () => {
    mock.onPut('api/plugins').reply((cfg) => [200, { status: 1, isForm: cfg.data instanceof FormData, file: (cfg.data as FormData).get('file') instanceof File }])
    const file = new File(['x'], 'p.tgz')
    expect(await useApi().upload('api/plugins', file, { method: 'PUT' })).toEqual({ status: 1, isForm: true, file: true })
  })
})

describe('openSse', () => {
  it('sends the auth header (never in the URL), JSON body, returns the response', async () => {
    const res = new Response('data: 1\n\n', { status: 200 })
    const fetchMock = vi.fn(async () => res)
    vi.stubGlobal('fetch', fetchMock)
    const ctrl = new AbortController()
    expect(await openSse('/api/x/stream', { method: 'POST', body: { a: 1 }, headers: { 'X-A': 'b' }, signal: ctrl.signal })).toBe(res)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/x/stream')
    expect(url).not.toContain('tok123')
    expect(init).toMatchObject({
      method: 'POST',
      body: '{"a":1}',
      signal: ctrl.signal,
      headers: { Accept: 'text/event-stream', 'X-A': 'b', Authorization: 'OAuth tok123', 'Content-Type': 'application/json' },
    })
  })

  it('GET without a body; non-2xx → SseHttpError with the server message', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: 'nope' }), { status: 403 }))
    vi.stubGlobal('fetch', fetchMock)
    const e = await openSse('api/y').catch((x: unknown) => x)
    expect(e).toBeInstanceOf(SseHttpError)
    expect(e).toMatchObject({ status: 403, message: 'nope' })
    expect((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].method).toBe('GET')
  })
})

describe('helpers', () => {
  it('fmtDuration and httpErrorMessage', () => {
    expect(fmtDuration(3723)).toBe('1h 2m 3s')
    expect(fmtDuration(null, { missing: 'N/A' })).toBe('N/A')
    expect(httpErrorMessage(new Error('bad'))).toBe('bad')
    expect(httpErrorMessage({}, 'fallback')).toBe('fallback')
  })
})
