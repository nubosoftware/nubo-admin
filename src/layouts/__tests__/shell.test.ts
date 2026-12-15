import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { nextTick } from 'vue'

const get = vi.fn()
const put = vi.fn()
vi.mock('@/api/client', () => ({ api: { get: (...a: unknown[]) => get(...a), put: (...a: unknown[]) => put(...a) } }))

import AppShell from '@/layouts/AppShell.vue'
import i18n from '@/i18n'
import { createAppRouter } from '@/router'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'

const q = (sel: string) => document.body.querySelector(sel) as HTMLElement | null

async function mountShell(path = '/') {
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.adminLoginToken = 't'
  s.mainDomain = 'a.com'
  s.orgname = 'Acme'
  s.firstname = 'Ada'
  s.lastname = 'L'
  s.email = 'ada@a.com'
  s.edition = 'standard'
  s.permissions = { '/': 'rw', '/profiles': 'rw', '/groups': 'rw', '/apps': 'rw' }
  s.setOrgs([{ maindomain: 'a.com', orgname: 'Acme' }, { maindomain: 'b.com' }])
  const router = createAppRouter(createMemoryHistory())
  await router.push(path)
  await router.isReady()
  const w = mount(AppShell, { attachTo: document.body, global: { plugins: [pinia, router, i18n] } })
  await flushPromises()
  return { w, s, router }
}

beforeEach(() => {

  document.documentElement.className = ''
  localStorage.clear()
  Element.prototype.scrollIntoView = vi.fn()
  get.mockReset()
  put.mockReset()
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, addEventListener() {}, removeEventListener() {},
    addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
})

describe('AppShell', () => {
  it('renders groups and items from buildMenu', async () => {
    const { w } = await mountShell()
    expect(w.find('[data-test="nav-Dashboard"]').exists()).toBe(true)
    expect(w.find('[data-test="nav-Profiles"]').exists()).toBe(true)
    expect(w.find('[data-test="nav-Apps"]').exists()).toBe(true)
    expect(w.find('[data-test="nav-group-users"]').text()).toContain('Users & access')
    expect(w.find('[data-test="nav-group-workspace"]').text()).toContain('Workspace')
    w.unmount()
  })

  it('hides sidebar items listed in window.customDisabledMenuItems (site customisation)', async () => {
    window.customDisabledMenuItems = ['Apps']
    try {
      const { w } = await mountShell()
      expect(w.find('[data-test="nav-Apps"]').exists()).toBe(false)
      expect(w.find('[data-test="nav-Profiles"]').exists()).toBe(true)
      w.unmount()
    } finally {
      delete window.customDisabledMenuItems
    }
  })

  it('shows the org switcher when authenticated and lists orgs by domainName', async () => {
    const { w } = await mountShell()
    const trigger = w.find('[data-test="org-switcher"]')
    expect(trigger.exists()).toBe(true)
    await trigger.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(document.body.textContent).toContain('Acme - a.com')
    expect(document.body.textContent).toContain('b.com')
    w.unmount()
  })

  it('switching org PUTs api/orgs/<domain>, stores it and goes to /', async () => {
    put.mockResolvedValue({ status: 1 })
    const { w, s, router } = await mountShell('/Profiles')
    await w.find('[data-test="org-switcher"]').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    q('[data-test="org-b.com"]')!.click()
    await flushPromises()
    expect(put).toHaveBeenCalledWith('api/orgs/b.com')
    expect(s.mainDomain).toBe('b.com')
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/'))
    w.unmount()
  })

  it('after an org switch the switcher label (and the chat org name) follow the selected org (GAP-A3)', async () => {
    put.mockResolvedValue({ status: 1 })
    const { w, s } = await mountShell('/Profiles')
    s.setOrgs([{ maindomain: 'a.com', orgname: 'Acme' }, { maindomain: 'b.com', orgname: 'Beta' }, { maindomain: 'c.com' }])
    expect(w.find('[data-test="org-switcher"]').text()).toContain('Acme')
    await w.find('[data-test="org-switcher"]').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    q('[data-test="org-b.com"]')!.click()
    await flushPromises()
    expect(s.orgname).toBe('Beta')
    expect(localStorage.getItem('orgname')).toBe('Beta')
    expect(w.find('[data-test="org-switcher"]').text()).toContain('Beta')
    expect(w.find('[data-test="org-switcher"]').text()).not.toContain('Acme')
    // an org without a name shows its domain, as at login
    s.setActiveOrg('c.com')
    await nextTick()
    expect(w.find('[data-test="org-switcher"]').text()).toContain('c.com')
    w.unmount()
  })

  it('theme-toggle flips html.dark', async () => {
    const { w } = await mountShell()
    const btn = w.find('[data-test="theme-toggle"]')
    await btn.trigger('click')
    await nextTick()
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    await btn.trigger('click')
    await nextTick()
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    w.unmount()
  })

  it('breadcrumb shows group / route title', async () => {
    const { w } = await mountShell('/Profiles')
    const text = w.find('header').text()
    expect(text).toContain('Users & access')
    expect(text).toContain('Profiles')
    w.unmount()
  })

  it('a message that fails to compile renders as its key; sidebar, breadcrumb and palette stay (review #1)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const en = i18n.global.getLocaleMessage('en') as Record<string, unknown>
    const saved = { Profiles: en.Profiles, Groups: en.Groups }
    i18n.global.mergeLocaleMessage('en', { Profiles: 'Users (help@corp.com)', Groups: 'Groups {x' })
    try {
      const { w } = await mountShell('/Profiles')
      expect(w.find('[data-test="nav-Profiles"]').text()).toBe('Profiles')
      expect(w.find('[data-test="nav-Dashboard"]').exists()).toBe(true)
      expect(w.find('header').text()).toContain('Profiles')
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))
      await flushPromises()
      expect(q('[data-test="cmdk-Groups"]')?.textContent).toContain('Groups')
      w.unmount()
    } finally {
      i18n.global.mergeLocaleMessage('en', saved)
      vi.restoreAllMocks()
    }
  })

  it('Ctrl+K opens the palette and selecting navigates', async () => {
    const { w, router } = await mountShell()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))
    await flushPromises()
    const item = q('[data-test="cmdk-Groups"]')
    expect(item).not.toBeNull()
    item!.click()
    await flushPromises()
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/Groups'))
    w.unmount()
  })

  it('logout calls api/logout, clears the session and goes to /Login', async () => {
    get.mockResolvedValue({})
    const { w, s, router } = await mountShell()
    await w.find('[data-test="account-menu"]').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    q('[data-test="logout"]')!.click()
    await flushPromises()
    expect(get).toHaveBeenCalledWith('api/logout')
    expect(s.isAuthenticated).toBe(false)
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/Login'))
    w.unmount()
  })

  it('network-error dialog: Try Again clears the flag', async () => {
    const { w } = await mountShell()
    const ui = useUiStore()
    ui.networkError = true
    await flushPromises()
    expect(q('[data-test="network-error"]')).not.toBeNull()
    q('[data-test="network-error-retry"]')!.click()
    await flushPromises()
    expect(ui.networkError).toBe(false)
    w.unmount()
  })

  it('session-expired dialog: Log In closes and goes to /Login', async () => {
    const { w, router } = await mountShell()
    const ui = useUiStore()
    ui.sessionExpired = true
    await flushPromises()
    expect(q('[data-test="session-expired"]')).not.toBeNull()
    q('[data-test="session-expired-login"]')!.click()
    await flushPromises()
    expect(ui.sessionExpired).toBe(false)
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/Login'))
    w.unmount()
  })
})
