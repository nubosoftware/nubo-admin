import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'

vi.mock('@/composables/useLoginWatch', () => ({ useLoginWatch: () => ({ start: vi.fn(), stop: vi.fn() }) }))

import i18n from '@/i18n'
import { createAppRouter } from '@/router'
import App from '@/App.vue'
import MessagePage from '@/pages/MessagePage.vue'
import { useSessionStore } from '@/stores/session'

async function mountAt(url: string, authed = false, opts: { app?: boolean } = {}) {
  setActivePinia(createPinia())
  const session = useSessionStore()
  session.isAuthenticated = authed
  if (authed) session.adminLoginToken = 'tok'
  const router = createAppRouter(createMemoryHistory())
  await router.push(url)
  await router.isReady()
  const w = mount(opts.app ? App : MessagePage, {
    attachTo: document.body,
    global: { plugins: [router, i18n], stubs: opts.app ? { AppShell: { template: '<div data-test="app-shell"><slot /></div>' } } : {} },
  })
  await flushPromises()
  return { w, router }
}

const q = (w: Awaited<ReturnType<typeof mountAt>>['w'], hook: string) => w.find(`[data-test="${hook}"]`)

beforeEach(() => {
  localStorage.clear()
  document.body.innerHTML = ''
})

describe('MessagePage (/Message)', () => {
  it('status 0 -> success alert with the message as text', async () => {
    const { w, router } = await mountAt('/Message?message=Password%20unlocked&status=0')
    expect(router.currentRoute.value.name).toBe('Message')
    expect(q(w, 'message-page').exists()).toBe(true)
    expect(q(w, 'message-alert').attributes('data-status')).toBe('success')
    expect(q(w, 'message-alert').text()).toContain('Done')
    expect(q(w, 'message-text').text()).toBe('Password unlocked')
    w.unmount()
  })

  it.each(['1', '200', 'x', ''])('status %j -> error alert', async (status) => {
    const { w } = await mountAt(`/Message?message=Invalid%20token&status=${status}`)
    expect(q(w, 'message-alert').attributes('data-status')).toBe('error')
    expect(q(w, 'message-alert').text()).toContain('Something went wrong')
    expect(q(w, 'message-text').text()).toBe('Invalid token')
    w.unmount()
  })

  it('missing status -> error; missing message -> "Nothing to show"', async () => {
    const { w } = await mountAt('/Message')
    expect(q(w, 'message-alert').attributes('data-status')).toBe('error')
    expect(q(w, 'message-text').text()).toBe('Nothing to show')
    w.unmount()
  })

  it('renders HTML in the message literally (never as markup)', async () => {
    const { w } = await mountAt(`/Message?status=0&message=${encodeURIComponent('<b>bold</b> <img src=x onerror=alert(1)>')}`)
    expect(q(w, 'message-text').text()).toBe('<b>bold</b> <img src=x onerror=alert(1)>')
    expect(q(w, 'message-text').find('b').exists()).toBe(false)
    expect(q(w, 'message-text').find('img').exists()).toBe(false)
    w.unmount()
  })

  it('signed out: the continue button goes to Login', async () => {
    const { w } = await mountAt('/Message?message=Done&status=0')
    const btn = q(w, 'message-continue')
    expect(btn.text()).toBe('Go to sign in')
    expect(btn.attributes('href')).toBe('/Login')
    w.unmount()
  })

  it('signed in: the continue button goes to the dashboard', async () => {
    const { w } = await mountAt('/Message?message=Done&status=0', true)
    const btn = q(w, 'message-continue')
    expect(btn.text()).toBe('Go to the dashboard')
    expect(btn.attributes('href')).toBe('/')
    w.unmount()
  })

  it.each([false, true])('renders without the app shell (signed in: %s)', async (authed) => {
    const { w } = await mountAt('/Message?message=Done&status=0', authed, { app: true })
    expect(q(w, 'message-page').exists()).toBe(true)
    expect(q(w, 'app-shell').exists()).toBe(false)
    w.unmount()
  })

  it('other pages keep the app shell', async () => {
    const { w } = await mountAt('/Profiles', true, { app: true })
    expect(q(w, 'app-shell').exists()).toBe(true)
    w.unmount()
  })
})
