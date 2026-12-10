import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const get = vi.fn()
vi.mock('@/api/client', () => ({ api: { get: (...a: unknown[]) => get(...a) } }))

import { useLoginWatch } from '@/composables/useLoginWatch'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'

function setup() {
  const session = useSessionStore()
  session.isAuthenticated = true
  session.adminLoginToken = 'tok'
  session.email = 'a@b.c'
  session.mainDomain = 'nubo0.com'
  return { session, ui: useUiStore(), watch: useLoginWatch() }
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  get.mockReset()
  setActivePinia(createPinia())
})
afterEach(() => {
  useLoginWatch().stop()
  vi.useRealTimers()
})

describe('useLoginWatch', () => {
  it('updates activePlugins on status 1 and reschedules', async () => {
    const { session, watch } = setup()
    get.mockResolvedValue({ status: 1, activePlugins: ['session-monitor'] })
    watch.start('tok')
    expect(get).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(10000)
    expect(get).toHaveBeenCalledWith('api/validateLogin')
    expect(session.activePlugins).toEqual(['session-monitor'])
    expect(JSON.parse(localStorage.getItem('activePlugins')!)).toEqual(['session-monitor'])
    await vi.advanceTimersByTimeAsync(10000)
    expect(get).toHaveBeenCalledTimes(2)
  })

  it('opens expired dialog when status != 1 (reports timeout before clearing)', async () => {
    const { session, ui, watch } = setup()
    get.mockImplementation(async (url: string) => (url === 'api/validateLogin' ? { status: 0 } : {}))
    watch.start('tok')
    await vi.advanceTimersByTimeAsync(10000)
    expect(get).toHaveBeenCalledWith('api/auth/sessionTimeout?email=a%40b.c&domain=nubo0.com')
    expect(session.adminLoginToken).toBe('')
    expect(session.isAuthenticated).toBe(false)
    expect(ui.sessionExpired).toBe(true)
    await vi.advanceTimersByTimeAsync(30000)
    expect(get).toHaveBeenCalledTimes(2)
  })

  it('stops when token changes', async () => {
    const { session, watch } = setup()
    get.mockResolvedValue({ status: 1 })
    watch.start('tok')
    session.adminLoginToken = 'other'
    await vi.advanceTimersByTimeAsync(30000)
    expect(get).not.toHaveBeenCalled()
  })

  it('network failure sets networkError and retry checks immediately', async () => {
    const { ui, watch } = setup()
    get.mockRejectedValueOnce(new Error('down'))
    watch.start('tok')
    await vi.advanceTimersByTimeAsync(10000)
    expect(ui.networkError).toBe(true)
    get.mockResolvedValue({ status: 1 })
    ui.networkError = false
    watch.retry()
    await vi.advanceTimersByTimeAsync(0)
    expect(get).toHaveBeenCalledTimes(2)
  })
})
