import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError } from 'axios'

const h = vi.hoisted(() => ({
  get: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
  push: vi.fn(),
  actions: vi.fn(),
  confirm: vi.fn(),
  sticky: vi.fn(),
}))
vi.mock('@/api/client', () => ({
  api: {
    get: (...a: unknown[]) => h.get(...a),
    put: (...a: unknown[]) => h.put(...a),
    del: (...a: unknown[]) => h.del(...a),
  },
}))
const route = { name: 'Platforms', fullPath: '/Platforms', path: '/Platforms', params: {} }
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => ({ push: h.push }) }))
vi.mock('@/composables/useActions', () => ({ useActions: () => h.actions }))
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => h.confirm }))
vi.mock('@/components/app/stickyToast', () => ({ stickyToast: (...a: unknown[]) => h.sticky(...a) }))
vi.mock('vue-sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

import PlatformsPage from '@/pages/platforms/PlatformsPage.vue'
import { MAX_FAILURES, MAX_TOTAL_MS, resetLongOps } from '@/pages/platforms/longOps'
import i18n from '@/i18n'
import { useSessionStore } from '@/stores/session'
import { usePageContextStore } from '@/stores/pageContext'
import { contextSections, expectNoPii } from '@/pages/__tests__/pageContextTestUtils'
import { toast } from 'vue-sonner'

const row = (platID: number, status: string, memAvailable = 1024, extra = {}) => ({
  platID,
  status,
  sessions: 0,
  platform_ip: `10.0.0.${platID}`,
  params: { created_sessions_cnt: 3, startTime: Date.now() - 60000, currentLoad: 12.34, memAvailable, ...extra },
})
let list: ReturnType<typeof row>[] = []
let w: VueWrapper

function listCalls() {
  return h.get.mock.calls.filter((c) => c[0] === 'api/platforms').length
}
async function mountPage() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.productName = 'Nubo'
  w = mount(PlatformsPage, { attachTo: document.body, global: { plugins: [pinia, i18n] } })
  await vi.advanceTimersByTimeAsync(0)
  await flushPromises()
  return w
}
const q = (sel: string) => w.find(`[data-test="${sel}"]`)
const ids = () => w.findAll('[data-test="platforms-table-row"]').map((r) => r.text().split(/\s+/)[0])

beforeEach(() => {
  vi.useFakeTimers()
  list = [row(1, 'running', 9 * 1024 ** 3), row(2, 'available', 10 * 1024 ** 3), row(3, 'not_available', 1024)]
  Object.values(h).forEach((m) => m.mockReset())
  h.get.mockImplementation(async (url: string) => {
    if (url === 'api/platforms') return { status: 1, platforms: list }
    if (url.startsWith('api/longOperations/')) return { status: 1, message: 'done' }
    if (url.endsWith('/enable') || url.endsWith('/disable')) return { status: 1 }
    throw new Error(url)
  })
  h.put.mockResolvedValue({ status: 1, notifToken: 'tk-start' })
  h.del.mockResolvedValue({ status: 1, notifToken: 'tk-stop' })
})
afterEach(() => {
  w?.unmount()
  resetLongOps()
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('PlatformsPage', () => {
  it('lists platforms and opens the detail page on row click', async () => {
    await mountPage()
    expect(w.findAll('[data-test="platforms-table-row"]')).toHaveLength(3)
    await w.findAll('[data-test="platforms-table-row"]')[1]!.trigger('click')
    expect(h.push).toHaveBeenCalledWith('/Platform/2')
  })

  it('sorts memory on the raw number, not the formatted string', async () => {
    await mountPage()
    await q('platforms-table-sort-memAvailable').trigger('click') // every column sorts ascending first (old admin parity)
    // 1 kb, 9 gb, 10 gb; as strings "10.0 gb" would sort before "9.0 gb"
    expect(ids()).toEqual(['3', '1', '2'])
    await q('platforms-table-sort-memAvailable').trigger('click')
    expect(ids()).toEqual(['2', '1', '3'])
  })

  it('polls every 5 s and one loop survives leaving and returning (single loop)', async () => {
    await mountPage()
    expect(listCalls()).toBe(1)
    w.unmount()
    await mountPage()
    expect(listCalls()).toBe(2)
    await vi.advanceTimersByTimeAsync(5000)
    expect(listCalls()).toBe(3)
    await vi.advanceTimersByTimeAsync(5000)
    expect(listCalls()).toBe(4)
  })

  it('keeps polling after a failed poll and shows the next data', async () => {
    let fail = true
    h.get.mockImplementation(async (url: string) => {
      if (url === 'api/platforms') {
        if (fail) throw new Error('net')
        return { status: 1, platforms: list }
      }
      throw new Error(url)
    })
    await mountPage()
    expect(w.findAll('[data-test="platforms-table-row"]')).toHaveLength(0)
    fail = false
    await vi.advanceTimersByTimeAsync(20000)
    await flushPromises()
    expect(w.findAll('[data-test="platforms-table-row"]')).toHaveLength(3)
  })

  it('re-evaluates the bulk selection against refreshed statuses (selection by platID)', async () => {
    await mountPage()
    await w.findAll('[data-test="platforms-table-select"]')[1]!.trigger('click') // platform 2: available
    await flushPromises()
    expect(q('platforms-start-selected').exists()).toBe(true)
    expect(q('platforms-stop-selected').exists()).toBe(false)
    list = [row(1, 'running'), row(2, 'running'), row(3, 'not_available')]
    await vi.advanceTimersByTimeAsync(5000)
    await flushPromises()
    expect(q('platforms-stop-selected').exists()).toBe(true)
    expect(q('platforms-start-selected').exists()).toBe(false)
  })

  it('bulk disable stops first and disables only after the stop long operation finishes', async () => {
    const order: string[] = []
    h.del.mockImplementation(async (url: string) => {
      order.push(`stop ${url}`)
      return { status: 1, notifToken: 'tk-stop' }
    })
    let polls = 0
    h.get.mockImplementation(async (url: string) => {
      if (url === 'api/platforms') return { status: 1, platforms: list }
      if (url.startsWith('api/longOperations/')) {
        order.push('longop')
        return ++polls < 2 ? { status: 50 } : { status: 1, message: 'stopped' }
      }
      if (url.endsWith('/disable')) {
        order.push(`disable ${url}`)
        return { status: 1 }
      }
      throw new Error(url)
    })
    h.confirm.mockResolvedValue(true)
    await mountPage()
    await w.findAll('[data-test="platforms-table-select"]')[0]!.trigger('click') // platform 1: running
    await flushPromises()
    await q('platforms-disable-selected').trigger('click')
    await flushPromises()
    expect(h.del).toHaveBeenCalledWith('api/platforms/1', { params: { gracefully: 'N' } })
    expect(order.some((o) => o.startsWith('disable'))).toBe(false)
    await vi.advanceTimersByTimeAsync(5000) // first long-operation poll: pending
    await flushPromises()
    expect(order.some((o) => o.startsWith('disable'))).toBe(false)
    await vi.advanceTimersByTimeAsync(5000) // second: done
    await flushPromises()
    const stopIdx = order.findIndex((o) => o.startsWith('stop'))
    const disIdx = order.findIndex((o) => o.startsWith('disable'))
    expect(stopIdx).toBeGreaterThanOrEqual(0)
    expect(disIdx).toBeGreaterThan(order.lastIndexOf('longop'))
    expect(order[disIdx]).toBe('disable api/platforms/1/disable')
    expect(h.sticky).toHaveBeenCalledWith(expect.objectContaining({ tone: 'success' }))
  })

  it('dialog Stop and Disable on a running row stops then disables (no concurrent disable)', async () => {
    h.actions.mockResolvedValue('stopDisable')
    await mountPage()
    await q('platforms-table-stop-1').trigger('click')
    await flushPromises()
    expect(h.actions).toHaveBeenCalled()
    const opts = h.actions.mock.calls[0]![0] as { actions: { id: string }[] }
    expect(opts.actions.map((a) => a.id)).toEqual(['cancel', 'graceful', 'now', 'stopDisable'])
    expect(h.del).toHaveBeenCalledWith('api/platforms/1', { params: { gracefully: 'N' } })
    expect(h.get.mock.calls.some((c) => String(c[0]).endsWith('/disable'))).toBe(false)
  })

  it('row stop button is labelled Stop (it opens the chooser, not Stop Now)', async () => {
    await mountPage()
    expect(q('platforms-table-stop-1').attributes('aria-label')).toBe('Stop')
    expect(q('platforms-table-stop-1').attributes('title')).toBe('Stop')
  })

  it.each(['running', 'error', 'revive'])('disable on a %s row asks "Disable platform" with Cancel / Stop and Disable only, then stops before disabling', async (status) => {
    list = [row(1, status), row(2, 'available'), row(3, 'not_available')]
    const order: string[] = []
    h.del.mockImplementation(async (url: string) => {
      order.push(`stop ${url}`)
      return { status: 1, notifToken: 'tk-stop' }
    })
    h.get.mockImplementation(async (url: string) => {
      if (url === 'api/platforms') return { status: 1, platforms: list }
      if (url.startsWith('api/longOperations/')) {
        order.push('longop')
        return { status: 1, message: 'stopped' }
      }
      if (url.endsWith('/disable')) {
        order.push(`disable ${url}`)
        return { status: 1 }
      }
      throw new Error(url)
    })
    h.actions.mockResolvedValue('stopDisable')
    await mountPage()
    await q('platforms-table-disable-1').trigger('click')
    await flushPromises()
    const opts = h.actions.mock.calls[0]![0] as { title: string; actions: { id: string; label: string }[] }
    expect(opts.title).toContain('Disable platform')
    expect(opts.actions.map((a) => a.id)).toEqual(['cancel', 'stopDisable'])
    expect(opts.actions[1]!.label).toBe('Stop and Disable')
    await vi.advanceTimersByTimeAsync(5000)
    await flushPromises()
    expect(order[0]).toBe('stop api/platforms/1')
    const disIdx = order.indexOf('disable api/platforms/1/disable')
    expect(disIdx).toBeGreaterThan(order.indexOf('longop'))
  })

  it('Cancel on the running-row disable dialog does nothing', async () => {
    h.actions.mockResolvedValue('cancel')
    await mountPage()
    await q('platforms-table-disable-1').trigger('click')
    await flushPromises()
    expect(h.del).not.toHaveBeenCalled()
    expect(h.get.mock.calls.some((c) => String(c[0]).endsWith('/disable'))).toBe(false)
  })

  it('disable on an available row asks Cancel / Disable and disables without a stop', async () => {
    h.actions.mockResolvedValue('disable')
    await mountPage()
    await q('platforms-table-disable-2').trigger('click')
    await flushPromises()
    const opts = h.actions.mock.calls[0]![0] as { actions: { id: string }[] }
    expect(opts.actions.map((a) => a.id)).toEqual(['cancel', 'disable'])
    expect(h.del).not.toHaveBeenCalled()
    expect(h.get).toHaveBeenCalledWith('api/platforms/2/disable')
  })

  it('enable with a non-1 status shows Error, not success', async () => {
    h.get.mockImplementation(async (url: string) => {
      if (url === 'api/platforms') return { status: 1, platforms: list }
      if (url.endsWith('/enable')) return { status: 0 }
      throw new Error(url)
    })
    await mountPage()
    await q('platforms-table-enable-3').trigger('click')
    await flushPromises()
    expect(toast.error).toHaveBeenCalledWith('Error', expect.anything())
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('start on a disabled row enables first and does not start when enable fails', async () => {
    h.get.mockImplementation(async (url: string) => {
      if (url === 'api/platforms') return { status: 1, platforms: list }
      if (url.endsWith('/enable')) return { status: 0 }
      throw new Error(url)
    })
    await mountPage()
    await q('platforms-table-start-3').trigger('click')
    await flushPromises()
    expect(h.put).not.toHaveBeenCalled()
  })

  it('Start New Platform starts the first available row, or says none', async () => {
    await mountPage()
    await q('platforms-start-new').trigger('click')
    await flushPromises()
    expect(h.put).toHaveBeenCalledWith('api/platforms/2')
    h.put.mockClear()
    list = [row(1, 'running')]
    await vi.advanceTimersByTimeAsync(5000)
    await flushPromises()
    await q('platforms-start-new').trigger('click')
    await flushPromises()
    expect(h.put).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledWith('Cannot find available platform', expect.anything())
  })

  it('a failed long operation raises an error sticky toast (status 2 is an error here)', async () => {
    h.actions.mockResolvedValue('now')
    h.get.mockImplementation(async (url: string) => {
      if (url === 'api/platforms') return { status: 1, platforms: list }
      if (url.startsWith('api/longOperations/')) return { status: 2, message: 'boom' }
      throw new Error(url)
    })
    await mountPage()
    await q('platforms-table-stop-1').trigger('click')
    await flushPromises()
    await vi.advanceTimersByTimeAsync(5000)
    await flushPromises()
    expect(h.sticky).toHaveBeenCalledWith(expect.objectContaining({ tone: 'error', description: 'boom' }))
  })

  it('stop and disable completes after the page is left: disable once, sticky toast shown', async () => {
    h.actions.mockResolvedValue('stopDisable')
    let done = false
    const disables: string[] = []
    h.get.mockImplementation(async (url: string) => {
      if (url === 'api/platforms') return { status: 1, platforms: list }
      if (url.startsWith('api/longOperations/')) return done ? { status: 1, message: 'stopped' } : { status: 50 }
      if (url.endsWith('/disable')) {
        disables.push(url)
        return { status: 1 }
      }
      throw new Error(url)
    })
    await mountPage()
    await q('platforms-table-stop-1').trigger('click')
    await flushPromises()
    w.unmount()
    await vi.advanceTimersByTimeAsync(5000)
    expect(disables).toHaveLength(0)
    done = true
    await vi.advanceTimersByTimeAsync(5000)
    await flushPromises()
    expect(disables).toEqual(['api/platforms/1/disable'])
    expect(h.sticky).toHaveBeenCalledWith(expect.objectContaining({ tone: 'success' }))
  })

  it('one failing token does not block another, and a token gives up after the max attempts', async () => {
    const { waitOperation } = await import('@/pages/platforms/longOps')
    h.get.mockImplementation(async (url: string) => {
      if (url === 'api/longOperations/bad') throw new Error('net')
      if (url === 'api/longOperations/good') return { status: 1, message: 'ok' }
      throw new Error(url)
    })
    const bad = waitOperation('bad', 'Bad op')
    const good = waitOperation('good', 'Good op')
    await vi.advanceTimersByTimeAsync(5000)
    await expect(good).resolves.toBe(true)
    await vi.advanceTimersByTimeAsync(5000 * (MAX_FAILURES + 1))
    await expect(bad).resolves.toBe(false)
    expect(h.sticky).toHaveBeenCalledWith(expect.objectContaining({ title: 'Bad op', tone: 'error' }))
  })

  it('sorts Up Time by duration with unknown start times last', async () => {
    list = [row(1, 'running', 1, { startTime: Date.now() - 1000 }), row(2, 'running', 1, { startTime: undefined }), row(3, 'running', 1, { startTime: Date.now() - 500000 })]
    await mountPage()
    await q('platforms-table-sort-uptime').trigger('click') // ascending first = shortest running first (old admin parity)
    expect(ids()).toEqual(['1', '3', '2'])
    await q('platforms-table-sort-uptime').trigger('click')
    expect(ids()).toEqual(['3', '1', '2'])
  })

  it('in-progress polls do not count toward the failure cap; the overall 30 min limit ends them', async () => {
    const { waitOperation } = await import('@/pages/platforms/longOps')
    h.get.mockImplementation(async () => ({ status: 50 }))
    const p = waitOperation('slow', 'Slow op')
    let settled = false
    void p.then(() => (settled = true))
    await vi.advanceTimersByTimeAsync(5000 * (MAX_FAILURES + 5)) // 10+ minutes of "in progress"
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(MAX_TOTAL_MS)
    await expect(p).resolves.toBe(false)
    expect(h.sticky).toHaveBeenCalledWith(expect.objectContaining({ title: 'Slow op', tone: 'error' }))
  })

  it('logout stops tracking: pending resolves false, one notice, no further calls', async () => {
    const { waitOperation } = await import('@/pages/platforms/longOps')
    h.get.mockImplementation(async () => ({ status: 50 }))
    await mountPage()
    const p = waitOperation('t1', 'Op')
    await vi.advanceTimersByTimeAsync(5000)
    useSessionStore().logout()
    await expect(p).resolves.toBe(false)
    expect(h.sticky).toHaveBeenCalledTimes(1)
    expect(h.sticky).toHaveBeenCalledWith(expect.objectContaining({ title: 'Operation tracking stopped' }))
    const calls = h.get.mock.calls.filter((c) => String(c[0]).startsWith('api/longOperations/')).length
    await vi.advanceTimersByTimeAsync(20000)
    expect(h.get.mock.calls.filter((c) => String(c[0]).startsWith('api/longOperations/')).length).toBe(calls)
  })

  it('an organization switch stops tracking; nothing pending means no notice', async () => {
    const { waitOperation } = await import('@/pages/platforms/longOps')
    h.get.mockImplementation(async () => ({ status: 50 }))
    await mountPage()
    useSessionStore().mainDomain = 'idle.example'
    await flushPromises()
    expect(h.sticky).not.toHaveBeenCalled()
    const p = waitOperation('t2', 'Op')
    await vi.advanceTimersByTimeAsync(5000)
    useSessionStore().mainDomain = 'other.example'
    await expect(p).resolves.toBe(false)
    expect(h.sticky).toHaveBeenCalledTimes(1)
    const calls = h.get.mock.calls.filter((c) => String(c[0]).startsWith('api/longOperations/')).length
    await vi.advanceTimersByTimeAsync(20000)
    expect(h.get.mock.calls.filter((c) => String(c[0]).startsWith('api/longOperations/')).length).toBe(calls)
  })

  it('a reset while a long-op call is in flight: later tokens not polled, no toast for the stopped token', async () => {
    const { waitOperation } = await import('@/pages/platforms/longOps')
    let release!: (v: unknown) => void
    h.get.mockImplementation((url: string) => {
      if (url === 'api/longOperations/a') return new Promise((r) => (release = r))
      return Promise.resolve({ status: 50 })
    })
    const a = waitOperation('a', 'Op A')
    const b = waitOperation('b', 'Op B')
    await vi.advanceTimersByTimeAsync(5000) // tick: call for "a" is now in flight
    resetLongOps(true)
    expect(h.sticky).toHaveBeenCalledTimes(1) // "Operation tracking stopped"
    release({ status: 1, message: 'late' })
    await flushPromises()
    await vi.advanceTimersByTimeAsync(20000)
    await expect(a).resolves.toBe(false)
    await expect(b).resolves.toBe(false)
    expect(h.sticky).toHaveBeenCalledTimes(1)
    expect(h.get.mock.calls.some((c) => c[0] === 'api/longOperations/b')).toBe(false)
  })

  it('a platform with Stop and Disable in flight: row actions off, bulk Disable skips it until the stop ends', async () => {
    h.actions.mockResolvedValue('stopDisable')
    h.confirm.mockResolvedValue(true)
    let done = false
    const disables: string[] = []
    h.get.mockImplementation(async (url: string) => {
      if (url === 'api/platforms') return { status: 1, platforms: list }
      if (url.startsWith('api/longOperations/')) return done ? { status: 1, message: 'stopped' } : { status: 50 }
      if (url.endsWith('/disable')) {
        disables.push(url)
        return { status: 1 }
      }
      throw new Error(url)
    })
    await mountPage()
    await q('platforms-table-stop-1').trigger('click')
    await flushPromises()
    list = [row(1, 'stopping'), row(2, 'available'), row(3, 'not_available')]
    await vi.advanceTimersByTimeAsync(5000) // page poll shows 'stopping'; the long operation is still pending
    await flushPromises()
    expect(q('platforms-table-disable-1').attributes('disabled')).toBeDefined()
    expect(q('platforms-table-disable-2').attributes('disabled')).toBeUndefined()
    await q('platforms-table-disable-1').trigger('click')
    await w.findAll('[data-test="platforms-table-select"]')[0]!.trigger('click') // platform 1
    await flushPromises()
    expect(q('platforms-disable-selected').exists()).toBe(false) // not eligible while busy
    expect(disables).toHaveLength(0)
    // Leaving and coming back keeps the guard (module-level).
    w.unmount()
    await mountPage()
    expect(q('platforms-table-disable-1').attributes('disabled')).toBeDefined()
    done = true
    await vi.advanceTimersByTimeAsync(5000)
    await flushPromises()
    expect(disables).toEqual(['api/platforms/1/disable'])
    list = [row(1, 'not_available'), row(2, 'available'), row(3, 'not_available')]
    await vi.advanceTimersByTimeAsync(5000)
    await flushPromises()
    expect(q('platforms-table-enable-1').attributes('disabled')).toBeUndefined()
  })

  it('Start New ignores repeat clicks while one is starting (no second start of the same platform)', async () => {
    let finish!: (v: unknown) => void
    h.put.mockImplementation(() => new Promise((r) => { finish = r }))
    await mountPage()
    await q('platforms-start-new').trigger('click')
    await flushPromises()
    expect(q('platforms-start-new').attributes('disabled')).toBeDefined()
    await q('platforms-start-new').trigger('click')
    await flushPromises()
    expect(h.put).toHaveBeenCalledTimes(1)
    expect(q('platforms-table-start-2').attributes('disabled')).toBeDefined()
    finish({ status: 1 })
    await flushPromises()
    expect(q('platforms-start-new').attributes('disabled')).toBeUndefined()
    await q('platforms-start-new').trigger('click')
    await flushPromises()
    expect(h.put).toHaveBeenCalledTimes(2)
  })

  it('a 403 on the list stops polling and shows "not permitted" with Retry (no 5 s repeat)', async () => {
    let denied = true
    h.get.mockImplementation(async (url: string) => {
      if (url === 'api/platforms') {
        if (denied) throw new AxiosError('Forbidden', 'ERR_BAD_REQUEST', undefined, undefined, { status: 403 } as never)
        return { status: 1, platforms: list }
      }
      throw new Error(url)
    })
    await mountPage()
    expect(q('platforms-denied').exists()).toBe(true)
    expect(q('platforms-table').exists()).toBe(false)
    await vi.advanceTimersByTimeAsync(30000)
    expect(listCalls()).toBe(1)
    denied = false
    await q('platforms-retry').trigger('click')
    await vi.advanceTimersByTimeAsync(0)
    await flushPromises()
    expect(q('platforms-denied').exists()).toBe(false)
    expect(w.findAll('[data-test="platforms-table-row"]')).toHaveLength(3)
  })
})

describe('Platforms chat context', () => {
  it('counts, rows without IPs, selection; unregistered on unmount', async () => {
    await mountPage()
    const sec = contextSections(route).page
    expect(sec.summary).toMatchObject({ count: 3, running: 1, available: 1, disabled: 1, error: 0, denied: false })
    expect(sec.items.sample[0]).toEqual({ platID: 1, status: 'running', sessions: 0, cpuLoad: 12.34, memAvailable: 9 * 1024 ** 3 })
    expect(sec.selection).toEqual({ kind: 'platform', ids: [] })
    expectNoPii(sec, ['10.0.0.'])
    w.unmount()
    expect(usePageContextStore().size()).toBe(0)
  })
})
