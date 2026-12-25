import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h as vh, reactive } from 'vue'
import { createPinia, setActivePinia } from 'pinia'

const h = vi.hoisted(() => ({
  getAppDetails: vi.fn(),
  route: { params: { packageName: 'com.a' } as Record<string, string>, query: {} as Record<string, string> },
}))
vi.mock('@/api/appDetails', () => ({
  getAppDetails: h.getAppDetails, saveAppDetails: vi.fn(), installAppToProfiles: vi.fn(),
  installAppToGroup: vi.fn(), uninstallAppFromProfile: vi.fn(), uninstallAppFromGroup: vi.fn(),
}))
vi.mock('@/api/profiles', () => ({ listProfiles: vi.fn() }))
vi.mock('@/api/groups', () => ({ listGroups: vi.fn() }))
vi.mock('vue-router', () => ({ useRoute: () => h.route, useRouter: () => ({ push: vi.fn() }) }))
vi.mock('vue-sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

import i18n from '@/i18n'
import AppPage from '../AppPage.vue'
import { registerExtension, resetExtensions } from '@/extensions/registry'
import { useSessionStore } from '@/stores/session'

enableAutoUnmount(afterEach)
const q = (s: string) => document.querySelector<HTMLElement>(`[data-test="${s}"]`)
const reply = () => ({
  status: 1,
  appDetails: { appname: 'Alpha', packagename: 'com.a', versionname: '1.2', versioncode: 7, displayprotocol: 2, base_image_app: 1 },
  totalNumOfUsers: 1,
  emails: [{ email: 'bob@nubo0.com', firstname: 'Bob', lastname: 'Lee' }],
  groups: [{ groupName: 'Devs', adDomain: '' }],
})
const Panel = defineComponent({ props: { packageName: { type: String, default: '' } }, setup: (p) => () => vh('div', { 'data-test': 'panel' }, `panel ${p.packageName}`) })
const info = { label: 'App Builder', managed: true }

async function mountPage() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.permissions = { '/apps': 'rwi' }
  const w = mount(AppPage, { attachTo: document.body, global: { plugins: [pinia, i18n] } })
  await flushPromises()
  return w
}
const tabs = (appliesTo: () => Promise<boolean>) =>
  registerExtension('app.tabs', [{ value: 'appbuilder', labelKey: 'Deployments', component: Panel, appliesTo }], 'appbuilder')
const source = (lookup: () => Promise<Record<string, unknown>>) =>
  registerExtension('apps.source', [{ id: 'appbuilder', lookup: lookup as never }], 'appbuilder')

beforeEach(() => {
  localStorage.clear()
  document.body.innerHTML = ''
  resetExtensions()
  h.route.params = reactive({ packageName: 'com.a' }) as Record<string, string>
  h.route.query = {}
  h.getAppDetails.mockReset().mockResolvedValue(reply())
})

describe('App page sources and tabs', () => {
  it('plugin tab appended only when appliesTo is true, opened by ?tab=appbuilder', async () => {
    tabs(async () => false)
    const w1 = await mountPage()
    expect(q('app-tab-appbuilder')).toBeNull()
    expect(q('app-tab-details')).not.toBeNull()

    w1.unmount()
    resetExtensions()
    localStorage.clear()
    const applies = vi.fn().mockResolvedValue(true)
    tabs(applies)
    h.route.query = { tab: 'appbuilder' }
    await mountPage()
    expect(applies).toHaveBeenCalledWith('com.a')
    expect(q('app-tab-appbuilder')!.textContent).toContain('Deployments')
    expect(q('panel')!.textContent).toBe('panel com.a')
  })

  it('an appliesTo that throws leaves the core tabs only', async () => {
    tabs(async () => { throw new Error('down') })
    await mountPage()
    expect(q('app-tab-appbuilder')).toBeNull()
    expect(q('app-tab-profiles')).not.toBeNull()
  })

  it('managed apps: Profiles/Groups editable like any app, no managed line', async () => {
    source(async () => ({ 'com.a': info }))
    await mountPage()
    q('app-tab-profiles')!.click()
    await flushPromises()
    expect(q('app-assign-profiles')).not.toBeNull()
    expect(q('app-profile-remove')).not.toBeNull()
    expect(q('app-managed-note')).toBeNull()
    q('app-tab-groups')!.click()
    await flushPromises()
    expect(q('app-add-groups')).not.toBeNull()
    expect(q('app-group-remove')).not.toBeNull()
    expect(q('app-managed-note')).toBeNull()
  })

  it('managed app: no core Delete of the app on any tab (the plugin removes it; the list hides its Delete too)', async () => {
    source(async () => ({ 'com.a': info }))
    await mountPage()
    const appDelete = () => [
      ...document.querySelectorAll('[data-test^="apps-delete"], [data-test^="app-delete"]'),
      ...[...document.querySelectorAll('button')].filter((b) => b.textContent?.trim() === 'Delete'),
    ]
    expect(q('app-tab-profiles')).not.toBeNull()
    expect(appDelete()).toEqual([])
    for (const tab of ['app-tab-profiles', 'app-tab-groups', 'app-tab-details']) {
      q(tab)!.click()
      await flushPromises()
      expect(appDelete(), tab).toEqual([])
    }
  })

  it('unmanaged app unchanged', async () => {
    source(async () => ({ 'com.a': { label: 'Other', managed: false } }))
    await mountPage()
    q('app-tab-profiles')!.click()
    await flushPromises()
    expect(q('app-assign-profiles')).not.toBeNull()
    expect(q('app-profile-remove')).not.toBeNull()
    expect(q('app-managed-note')).toBeNull()
  })

  it('managed_only_from_successful_lookup', async () => {
    source(async () => { throw new Error('plugin unreachable') })
    await mountPage()
    q('app-tab-profiles')!.click()
    await flushPromises()
    expect(q('app-assign-profiles')).not.toBeNull()
    expect(q('app-profile-remove')).not.toBeNull()
    expect(q('app-managed-note')).toBeNull()
    q('app-tab-groups')!.click()
    await flushPromises()
    expect(q('app-add-groups')).not.toBeNull()
    expect(q('app-group-remove')).not.toBeNull()
  })

  it('wide plugin tab cannot stretch the page: page grid column minmax(0,1fr), tab wrapped in min-w-0', async () => {
    tabs(async () => true)
    h.route.query = { tab: 'appbuilder' }
    await mountPage()
    expect(q('app-page')!.className).toContain('grid-cols-[minmax(0,1fr)]')
    const wrap = q('app-ext')!
    expect(wrap.className).toContain('min-w-0')
    expect(wrap.querySelector('[data-test="panel"]')).not.toBeNull()
  })

  it('?tab= applied when only the query changes on the open app page', async () => {
    const route = reactive({ params: { packageName: 'com.a' }, query: {} as Record<string, string> })
    h.route = route as never
    tabs(async () => true)
    await mountPage()
    expect(q('app-tab-appbuilder')).not.toBeNull()
    expect(q('panel')).toBeNull()
    route.query = { tab: 'appbuilder' }
    await flushPromises()
    expect(q('panel')!.textContent).toBe('panel com.a')
    expect(h.getAppDetails).toHaveBeenCalledTimes(1)
    route.query = { tab: 'groups' }
    await flushPromises()
    expect(q('panel')).toBeNull()
    expect(q('app-add-groups')).not.toBeNull()
  })

  it('?tab= set before the extension tabs load is applied once they load', async () => {
    const route = reactive({ params: { packageName: 'com.a' }, query: {} as Record<string, string> })
    h.route = route as never
    let release!: (v: boolean) => void
    tabs(() => new Promise<boolean>((r) => { release = r }))
    await mountPage()
    route.query = { tab: 'appbuilder' }
    await flushPromises()
    expect(q('panel')).toBeNull()
    release(true)
    await flushPromises()
    expect(q('panel')!.textContent).toBe('panel com.a')
  })

  it('managed app header shows the source label + version, wrapper version smaller', async () => {
    source(async () => ({ 'com.a': { ...info, version: '0.2.1' } }))
    await mountPage()
    expect(q('app-version')!.textContent!.trim()).toBe('App Builder 0.2.1')
    const wrapper = q('app-wrapper-version')!
    expect(wrapper.textContent!.trim()).toBe('Wrapper 1.2')
    expect(wrapper.className).toContain('text-xs')
  })

  it('managed app header: where it runs; the wrapper version only when the app has an Android package', async () => {
    source(async () => ({ 'com.a': { ...info, version: '0.2.1', runsOn: 'Web portal only', packaged: false } }))
    const w = await mountPage()
    expect(q('app-runs-on')!.textContent!.trim()).toBe('Web portal only')
    expect(q('app-version')!.textContent!.trim()).toBe('App Builder 0.2.1')
    expect(q('app-wrapper-version')).toBeNull()
    w.unmount()
    for (const packaged of [true, undefined, 'no']) {
      resetExtensions()
      source(async () => ({ 'com.a': { ...info, version: '0.2.1', runsOn: 'Web portal and VMI', packaged } }))
      const x = await mountPage()
      expect(q('app-runs-on')!.textContent!.trim()).toBe('Web portal and VMI')
      expect(q('app-wrapper-version')!.textContent!.trim()).toBe('Wrapper 1.2')
      x.unmount()
    }
  })

  it('no "runs on" in the header when the source does not say', async () => {
    source(async () => ({ 'com.a': { ...info, version: '0.2.1' } }))
    await mountPage()
    expect(q('app-version')).not.toBeNull()
    expect(q('app-runs-on')).toBeNull()
  })

  it('unmanaged app header keeps Version Name', async () => {
    source(async () => ({ 'com.a': { label: 'Other', managed: false, version: '9' } }))
    await mountPage()
    expect(q('app-version')!.textContent!.trim()).toBe('Version Name: 1.2')
    expect(q('app-wrapper-version')).toBeNull()
  })
})
