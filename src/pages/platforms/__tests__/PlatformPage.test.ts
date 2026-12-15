import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError } from 'axios'

const h = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  confirm: vi.fn(),
  route: { params: { platID: '7' } } as { params: { platID: string } },
}))
vi.mock('@/api/client', () => ({ api: { get: (...a: unknown[]) => h.get(...a), post: (...a: unknown[]) => h.post(...a) } }))
vi.mock('vue-router', async () => {
  const { reactive: r } = await import('vue')
  h.route = r(h.route)
  return { useRoute: () => h.route, useRouter: () => ({ push: vi.fn() }) }
})
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => h.confirm }))
vi.mock('vue-sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

import PlatformPage from '@/pages/platforms/PlatformPage.vue'
import i18n from '@/i18n'
import { useSessionStore } from '@/stores/session'
import { usePageContextStore } from '@/stores/pageContext'
import { contextSections, expectNoPii } from '@/pages/__tests__/pageContextTestUtils'
import { toast } from 'vue-sonner'

let server: Record<string, unknown>
let w: VueWrapper
const detail = (over: Record<string, unknown> = {}) => ({
  status: 1,
  platform_status: 'running',
  platform_ip: '10.0.0.7',
  platform_type: 'emulator',
  created_sessions_cnt: 5,
  sessions: [{ email: 'a@b.c', imei: 'IM1', devicename: 'Pix', gateway: 'g1', localid: 1, user: { firstname: 'Ann', lastname: 'Lee' } }],
  params: { startTime: Date.now() - 1000, currentLoad: 5, memTotal: 4096, memActive: 1024, memAvailable: 2048, lastCheckTime: Date.now(), lastCheckStatus: 'ok', ip: '1.2.3.4', vmname: 'vm1', send_logs: true },
  ...over,
})
const q = (s: string) => w.find(`[data-test="${s}"]`)
async function mountPage(perms: Record<string, string> = { '@/': 'rw', '/profiles': 'rw' }) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.permissions = perms
  s.productName = 'Nubo'
  w = mount(PlatformPage, { attachTo: document.body, global: { plugins: [pinia, i18n] } })
  await vi.advanceTimersByTimeAsync(0)
  await flushPromises()
}
const getCalls = () => h.get.mock.calls.filter((c) => String(c[0]).startsWith('api/platforms/')).length

beforeEach(() => {
  vi.useFakeTimers()
  h.route.params.platID = '7'
  server = detail()
  h.get.mockReset()
  h.post.mockReset()
  h.confirm.mockReset()
  vi.mocked(toast.success).mockReset()
  vi.mocked(toast.error).mockReset()
  h.get.mockImplementation(async () => server)
  h.post.mockResolvedValue({ status: 1 })
})
afterEach(() => {
  w?.unmount()
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('PlatformPage', () => {
  it('shows header, metrics, static fields and sessions', async () => {
    await mountPage()
    expect(q('platform-header').text()).toContain('7')
    expect(q('platform-header').text()).toContain('Running')
    expect(q('platform-header').text()).toContain('emulator')
    expect((q('platform-ip').element as HTMLInputElement).value).toBe('1.2.3.4')
    expect((q('platform-vmname').element as HTMLInputElement).value).toBe('vm1')
    expect(w.findAll('[data-test="platform-sessions-row"]')).toHaveLength(1)
    expect(h.get).toHaveBeenCalledWith('api/platforms/7')
  })

  it('polls every 10 s and keeps polling after a failure', async () => {
    await mountPage()
    expect(getCalls()).toBe(1)
    h.get.mockRejectedValueOnce(new Error('net'))
    await vi.advanceTimersByTimeAsync(10000)
    expect(getCalls()).toBe(2)
    await vi.advanceTimersByTimeAsync(30000)
    expect(getCalls()).toBeGreaterThanOrEqual(3)
  })

  it('does not overwrite typed static fields on a poll', async () => {
    await mountPage()
    await q('platform-ip').setValue('9.9.9.9')
    server = detail({ params: { ...(detail().params as object), ip: '5.5.5.5' } })
    await vi.advanceTimersByTimeAsync(10000)
    await flushPromises()
    expect((q('platform-ip').element as HTMLInputElement).value).toBe('9.9.9.9')
  })

  it('Save posts the fields then re-reads them from the server', async () => {
    await mountPage()
    await q('platform-ip').setValue('9.9.9.9')
    server = detail({ params: { ...(detail().params as object), ip: '9.9.9.10' } }) // server normalised
    await q('platform-save').trigger('click')
    await flushPromises()
    expect(h.post).toHaveBeenCalledWith('api/platforms/7', { ip: '9.9.9.9', vmname: 'vm1', send_logs: true })
    expect(toast.success).toHaveBeenCalledWith('Static Parameters Saved', expect.anything())
    expect((q('platform-ip').element as HTMLInputElement).value).toBe('9.9.9.10')
  })

  it('Save with status != 1 shows Error and does not re-read', async () => {
    h.post.mockResolvedValue({ status: 0 })
    await mountPage()
    const before = getCalls()
    await q('platform-save').trigger('click')
    await flushPromises()
    expect(toast.error).toHaveBeenCalledWith('Error', expect.anything())
    expect(getCalls()).toBe(before)
  })

  it('End session asks for confirmation and only then posts', async () => {
    h.confirm.mockResolvedValueOnce(false)
    await mountPage()
    await q('platform-sessions-end-0').trigger('click')
    await flushPromises()
    expect(h.confirm).toHaveBeenCalled()
    expect(h.post).not.toHaveBeenCalled()
    h.confirm.mockResolvedValueOnce(true)
    await q('platform-sessions-end-0').trigger('click')
    await flushPromises()
    expect(h.post).toHaveBeenCalledWith('api/devices/a%40b.c/IM1', { action: 'endSession' })
    expect(toast.success).toHaveBeenCalledWith('Session closed', expect.anything())
  })

  it('ignores a stale response after the platform id changes and disables Save until loaded', async () => {
    let release!: (v: unknown) => void
    h.get.mockImplementationOnce(() => new Promise((r) => (release = r)))
    await mountPage()
    expect((q('platform-save').element as HTMLButtonElement).disabled).toBe(true)
    h.route.params.platID = '8'
    h.get.mockImplementation(async () => detail({ platform_ip: '8.8.8.8', params: { ip: '8.8.8.8', vmname: 'vm8' } }))
    await flushPromises()
    await vi.advanceTimersByTimeAsync(0)
    release(detail({ params: { ip: 'STALE' } }))
    await flushPromises()
    expect((q('platform-ip').element as HTMLInputElement).value).toBe('8.8.8.8')
  })

  it('a non-1 first load shows "Platform not found"', async () => {
    server = { status: 0 }
    await mountPage()
    expect(w.text()).toContain('Platform not found')
  })

  it('a not-found first load stops polling and shows the not-found hook; a new id loads again', async () => {
    server = { status: 0 }
    await mountPage()
    expect(q('platform-notfound').exists()).toBe(true)
    await vi.advanceTimersByTimeAsync(60000)
    expect(getCalls()).toBe(1)
    server = detail()
    h.route.params.platID = '8'
    await vi.advanceTimersByTimeAsync(0)
    await flushPromises()
    expect(q('platform-notfound').exists()).toBe(false)
    expect(h.get).toHaveBeenCalledWith('api/platforms/8')
    await vi.advanceTimersByTimeAsync(10000)
    expect(getCalls()).toBe(3)
  })

  it('Save still reports success when the re-read afterwards fails, keeping the typed values', async () => {
    await mountPage()
    await q('platform-ip').setValue('9.9.9.9')
    h.get.mockRejectedValue(new Error('net'))
    await q('platform-save').trigger('click')
    await flushPromises()
    expect(toast.success).toHaveBeenCalledWith('Static Parameters Saved', expect.anything())
    expect(toast.error).not.toHaveBeenCalled()
    expect((q('platform-ip').element as HTMLInputElement).value).toBe('9.9.9.9')
  })

  it('a 403 stops polling and shows "not permitted" with Retry (no 10 s repeat)', async () => {
    h.get.mockRejectedValue(new AxiosError('Forbidden', 'ERR_BAD_REQUEST', undefined, undefined, { status: 403 } as never))
    await mountPage()
    expect(q('platform-denied').exists()).toBe(true)
    expect(q('platform-header').exists()).toBe(false)
    await vi.advanceTimersByTimeAsync(60000)
    expect(getCalls()).toBe(1)
    h.get.mockReset()
    h.get.mockImplementation(async () => server)
    await q('platform-retry').trigger('click')
    await vi.advanceTimersByTimeAsync(0)
    await flushPromises()
    expect(q('platform-denied').exists()).toBe(false)
    expect(q('platform-header').text()).toContain('7')
  })
})

describe('Platform chat context', () => {
  it('metrics and sessions {email, deviceName}; no IP, IMEI or vm fields; unregistered on unmount', async () => {
    await mountPage()
    const sec = contextSections(h.route).page
    expect(sec.view).toBe('details')
    expect(sec.summary).toMatchObject({
      platID: '7', loaded: true, status: 'running', type: 'emulator', cpuLoad: 5, memTotal: 4096, memAvailable: 2048, memActive: 1024,
      createdSessions: 5, sessionCount: 1, canEndSession: true,
    })
    expect(sec.items).toEqual({ kind: 'session', total: 1, sample: [{ email: 'a@b.c', deviceName: 'Pix' }] })
    expectNoPii(sec, ['10.0.0.7', '1.2.3.4', 'IM1', 'vm1'])
    w.unmount()
    expect(usePageContextStore().size()).toBe(0)
  })
})
