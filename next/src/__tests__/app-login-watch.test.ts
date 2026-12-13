import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'

const start = vi.fn()
const stop = vi.fn()
vi.mock('@/composables/useLoginWatch', () => ({ useLoginWatch: () => ({ start, stop }) }))

import i18n from '@/i18n'
import { createAppRouter } from '@/router'
import App from '@/App.vue'
import { useSessionStore } from '@/stores/session'

async function mountApp() {
  const router = createAppRouter(createMemoryHistory())
  await router.push('/Login')
  await router.isReady()
  return mount(App, { global: { plugins: [router, i18n], stubs: { RouterView: true } } })
}

beforeEach(() => {
  start.mockReset()
  stop.mockReset()
  setActivePinia(createPinia())
})

describe('App login watch (M5)', () => {
  it('checks a session restored at boot at once (stale activePlugins)', async () => {
    const session = useSessionStore()
    session.isAuthenticated = true
    session.adminLoginToken = 'tok'
    await mountApp()
    expect(start).toHaveBeenCalledWith('tok', true)
  })

  it('a login after boot starts the normal 10 s watch; logout stops it', async () => {
    const session = useSessionStore()
    await mountApp()
    expect(start).not.toHaveBeenCalled()
    session.isAuthenticated = true
    session.adminLoginToken = 'tok2'
    await nextTick()
    expect(start).toHaveBeenLastCalledWith('tok2', false)
    session.adminLoginToken = ''
    await nextTick()
    expect(stop).toHaveBeenCalled()
  })
})
