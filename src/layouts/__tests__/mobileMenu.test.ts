import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'

vi.mock('@/api/client', () => ({ api: { get: vi.fn(), put: vi.fn() } }))

import AppShell from '@/layouts/AppShell.vue'
import i18n from '@/i18n'
import { createAppRouter } from '@/router'
import { useSessionStore } from '@/stores/session'

// Phone width: the sidebar is a sheet (SysAid 13821 follow-up: it stayed open after picking an item).
const sheet = () => document.body.querySelector('[data-sidebar="sidebar"][data-mobile="true"]')
const q = (sel: string) => document.body.querySelector(sel) as HTMLElement | null

async function mountPhoneShell(path = '/') {
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.adminLoginToken = 't'
  s.mainDomain = 'a.com'
  s.orgname = 'Acme'
  s.email = 'ada@a.com'
  s.edition = 'standard'
  s.permissions = { '/': 'rw', '/profiles': 'rw', '/groups': 'rw' }
  const router = createAppRouter(createMemoryHistory())
  await router.push(path)
  await router.isReady()
  const w = mount(AppShell, { attachTo: document.body, global: { plugins: [pinia, router, i18n] } })
  await flushPromises()
  return { w, router }
}

async function openMenu() {
  q('[data-test="sidebar-toggle"]')!.click()
  await flushPromises()
  expect(sheet()).not.toBeNull()
}

beforeEach(() => {
  localStorage.clear()
  document.body.innerHTML = ''
  Element.prototype.scrollIntoView = vi.fn()
  window.matchMedia = ((query: string) => ({
    matches: query.includes('max-width'), media: query, addEventListener() {}, removeEventListener() {},
    addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
})

describe('mobile menu', () => {
  it('picking a menu item navigates and closes the sheet', async () => {
    const { w, router } = await mountPhoneShell('/')
    await openMenu()
    ;(sheet()!.querySelector('[data-test="nav-Profiles"]') as HTMLElement).click()
    await flushPromises()
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/Profiles'))
    await vi.waitFor(() => expect(sheet()).toBeNull())
    w.unmount()
  })

  it('picking the current page closes the sheet too', async () => {
    const { w, router } = await mountPhoneShell('/Profiles')
    await openMenu()
    ;(sheet()!.querySelector('[data-test="nav-Profiles"]') as HTMLElement).click()
    await flushPromises()
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/Profiles'))
    await vi.waitFor(() => expect(sheet()).toBeNull())
    w.unmount()
  })

  it('a navigation from elsewhere closes the sheet', async () => {
    const { w, router } = await mountPhoneShell('/')
    await openMenu()
    await router.push('/Groups')
    await flushPromises()
    await vi.waitFor(() => expect(sheet()).toBeNull())
    w.unmount()
  })
})
