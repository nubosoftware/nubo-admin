import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'

const get = vi.fn()
vi.mock('@/api/client', () => ({ api: { get: (...a: unknown[]) => get(...a) } }))

import { useDirectoryMenu } from '@/composables/useDirectoryMenu'
import { useSessionStore } from '@/stores/session'

const flush = async () => {
  await nextTick()
  await Promise.resolve()
  await nextTick()
}

function admin() {
  const s = useSessionStore()
  s.isAuthenticated = true
  s.edition = 'enterprise'
  s.permissions = { '/': 'rw' }
  s.mainDomain = 'a.com'
  return s
}

beforeEach(() => {
  get.mockReset()
  setActivePinia(createPinia())
})

describe('useDirectoryMenu', () => {
  it('true when showActiveDirectory', async () => {
    admin()
    get.mockResolvedValue({ status: 1, showActiveDirectory: true })
    const show = useDirectoryMenu()
    await flush()
    expect(get).toHaveBeenCalledWith('api/entra?view=menu')
    expect(show.value).toBe(true)
  })
  it('false when not shown', async () => {
    admin()
    get.mockResolvedValue({ status: 1, showActiveDirectory: false })
    const show = useDirectoryMenu()
    await flush()
    expect(show.value).toBe(false)
  })
  it('null on bad status or failure', async () => {
    admin()
    get.mockResolvedValue({ status: 0 })
    const show = useDirectoryMenu()
    await flush()
    expect(show.value).toBeNull()
    get.mockRejectedValue(new Error('x'))
    useSessionStore().mainDomain = 'b.com'
    await flush()
    expect(show.value).toBeNull()
  })
  it('does not fetch when not enterprise or not org admin', async () => {
    const s = admin()
    s.edition = 'standard'
    useDirectoryMenu()
    await flush()
    expect(get).not.toHaveBeenCalled()
  })
  it('fetches once per domain and refetches when it changes', async () => {
    const s = admin()
    get.mockResolvedValue({ status: 1, showActiveDirectory: true })
    const show = useDirectoryMenu()
    await flush()
    s.activePlugins = ['x']
    await flush()
    expect(get).toHaveBeenCalledTimes(1)
    get.mockResolvedValue({ status: 1, showActiveDirectory: false })
    s.mainDomain = 'b.com'
    await flush()
    expect(get).toHaveBeenCalledTimes(2)
    expect(show.value).toBe(false)
  })
})
