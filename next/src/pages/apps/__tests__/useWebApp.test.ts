import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { AxiosError } from 'axios'

const h = vi.hoisted(() => ({ buildWebApp: vi.fn(), getWebAppStatus: vi.fn() }))
vi.mock('@/api/apps', () => ({ buildWebApp: h.buildWebApp, getWebAppStatus: h.getWebAppStatus }))

import i18n from '@/i18n'
import { useWebApp } from '../useWebApp'

enableAutoUnmount(afterEach)
const onBuilt = vi.fn()
function setup() {
  let api!: ReturnType<typeof useWebApp>
  const C = defineComponent({ setup() { api = useWebApp({ onBuilt }); return () => null } })
  const w = mount(C, { global: { plugins: [i18n] } })
  return { api, w }
}
const input = { appURL: 'https://x.co', appName: 'X', icLauncher: 'AAAA' }

beforeEach(() => {
  vi.useFakeTimers()
  for (const m of [h.buildWebApp, h.getWebAppStatus, onBuilt]) m.mockReset()
  h.buildWebApp.mockResolvedValue({ status: 1, apkname: 'com.web.x' })
})
afterEach(() => vi.useRealTimers())

describe('useWebApp state machine', () => {
  it('building (2) -> installing (4) -> success (1), then stops and refreshes', async () => {
    h.getWebAppStatus.mockResolvedValueOnce({ status: 1, URLLauncherStatus: 2 })
      .mockResolvedValueOnce({ status: 1, URLLauncherStatus: 4 }).mockResolvedValueOnce({ status: 1, URLLauncherStatus: 1 })
    const { api } = setup()
    await api.start(input)
    expect(h.buildWebApp).toHaveBeenCalledWith(input)
    expect(api.message.value).toBe('Creating web app...')
    await vi.advanceTimersByTimeAsync(1000)
    expect(api.pct.value).toBe(30)
    await vi.advanceTimersByTimeAsync(1000)
    expect(api.message.value).toBe('Installing web app...')
    await vi.advanceTimersByTimeAsync(1000)
    expect(api.stage.value).toBe('done')
    expect(api.packageName.value).toBe('com.web.x')
    expect(onBuilt).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(5000)
    expect(h.getWebAppStatus).toHaveBeenCalledTimes(3)
    expect(h.getWebAppStatus).toHaveBeenCalledWith('https://x.co')
  })

  it.each([[3, 'Build error'], [5, 'Install error'], [9, 'Unknown status: 9']])('status %s is a terminal error', async (s, msg) => {
    h.getWebAppStatus.mockResolvedValue({ status: 1, URLLauncherStatus: s })
    const { api } = setup()
    await api.start(input)
    await vi.advanceTimersByTimeAsync(3000)
    expect(api.stage.value).toBe('error')
    expect(api.message.value).toBe(msg)
    expect(h.getWebAppStatus).toHaveBeenCalledTimes(1)
  })

  it('PUT failure shows the message and does not poll', async () => {
    h.buildWebApp.mockResolvedValue({ status: 0, message: 'nope' })
    const { api } = setup()
    await api.start(input)
    expect(api.message.value).toBe('Error creating web app - nope')
    await vi.advanceTimersByTimeAsync(3000)
    expect(h.getWebAppStatus).not.toHaveBeenCalled()
  })

  it('a non-1 status reply while polling is an error with the server message', async () => {
    h.getWebAppStatus.mockResolvedValue({ status: 0, message: 'gone' })
    const { api } = setup()
    await api.start(input)
    await vi.advanceTimersByTimeAsync(1000)
    expect(api.message.value).toBe('Error creating web app - gone')
    expect(api.stage.value).toBe('error')
  })

  it('cancel / unmount stop polling', async () => {
    h.getWebAppStatus.mockResolvedValue({ status: 1, URLLauncherStatus: 2 })
    const { api, w } = setup()
    await api.start(input)
    await vi.advanceTimersByTimeAsync(2000)
    api.cancel()
    const n = h.getWebAppStatus.mock.calls.length
    await vi.advanceTimersByTimeAsync(5000)
    expect(h.getWebAppStatus).toHaveBeenCalledTimes(n)
    expect(api.stage.value).toBe('idle')
    await api.start(input)
    await flushPromises()
    w.unmount()
    const m = h.getWebAppStatus.mock.calls.length
    await vi.advanceTimersByTimeAsync(5000)
    expect(h.getWebAppStatus).toHaveBeenCalledTimes(m)
  })

  it('unmount while the PUT is in flight starts no poll loop', async () => {
    let release!: (v: unknown) => void
    h.buildWebApp.mockImplementation(() => new Promise((r) => { release = r }))
    const { api, w } = setup()
    const p = api.start(input)
    await flushPromises()
    w.unmount()
    release({ status: 1, apkname: 'x' })
    await p
    await vi.advanceTimersByTimeAsync(5000)
    expect(h.getWebAppStatus).not.toHaveBeenCalled()
  })

  it('an HTTP error (403/500) on the status poll ends it with an error instead of repeating forever', async () => {
    h.getWebAppStatus.mockRejectedValue(new AxiosError('Forbidden', 'ERR_BAD_REQUEST', undefined, undefined, { status: 403 } as never))
    const { api } = setup()
    await api.start(input)
    await vi.advanceTimersByTimeAsync(5000)
    expect(api.stage.value).toBe('error')
    expect(api.busy.value).toBe(false)
    expect(h.getWebAppStatus).toHaveBeenCalledTimes(1)
  })

  it('a network error on the status poll backs off and keeps polling', async () => {
    h.getWebAppStatus.mockRejectedValueOnce(new AxiosError('Network Error', 'ERR_NETWORK')).mockResolvedValue({ status: 1, URLLauncherStatus: 1 })
    const { api } = setup()
    await api.start(input)
    await vi.advanceTimersByTimeAsync(1000)
    expect(api.stage.value).toBe('server')
    await vi.advanceTimersByTimeAsync(2000)
    expect(h.getWebAppStatus).toHaveBeenCalledTimes(2)
    expect(api.stage.value).toBe('done')
  })
})
