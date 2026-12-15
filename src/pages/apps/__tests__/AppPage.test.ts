import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h as vh, reactive } from 'vue'
import { createPinia, setActivePinia } from 'pinia'

const h = vi.hoisted(() => ({
  getAppDetails: vi.fn(), saveAppDetails: vi.fn(), installAppToProfiles: vi.fn(), installAppToGroup: vi.fn(),
  uninstallAppFromProfile: vi.fn(), uninstallAppFromGroup: vi.fn(), listProfiles: vi.fn(), listGroups: vi.fn(),
  push: vi.fn(), success: vi.fn(), error: vi.fn(), route: { params: { packageName: 'com.a' } as Record<string, string> },
}))
vi.mock('@/api/appDetails', () => ({
  getAppDetails: h.getAppDetails, saveAppDetails: h.saveAppDetails, installAppToProfiles: h.installAppToProfiles,
  installAppToGroup: h.installAppToGroup, uninstallAppFromProfile: h.uninstallAppFromProfile, uninstallAppFromGroup: h.uninstallAppFromGroup,
}))
vi.mock('@/api/profiles', () => ({ listProfiles: h.listProfiles }))
vi.mock('@/api/groups', () => ({ listGroups: h.listGroups }))
vi.mock('vue-router', () => ({ useRoute: () => h.route, useRouter: () => ({ push: h.push }) }))
vi.mock('vue-sonner', () => ({ toast: { success: h.success, error: h.error } }))

import i18n from '@/i18n'
import AppPage from '../AppPage.vue'
import ConfirmDialog from '@/components/app/ConfirmDialog.vue'
import ActionDialog from '@/components/app/ActionDialog.vue'
import { useSessionStore } from '@/stores/session'
import { usePageContextStore } from '@/stores/pageContext'
import { contextSections, expectNoPii } from '@/pages/__tests__/pageContextTestUtils'

enableAutoUnmount(afterEach)
const q = (s: string) => document.querySelector<HTMLElement>(`[data-test="${s}"]`)
const qa = (s: string) => [...document.querySelectorAll<HTMLElement>(`[data-test="${s}"]`)]
const confirmUninstall = async () => {
  ;[...document.querySelectorAll<HTMLElement>('[role="alertdialog"] button')].find((b) => b.textContent!.trim() === 'Uninstall App')!.click()
  await flushPromises()
}
const click = async (s: string) => { q(s)!.click(); await flushPromises() }

const reply = (over: Record<string, unknown> = {}) => ({
  status: 1,
  appDetails: { appname: 'Alpha', packagename: 'com.a', imageurl: 'a.png', summary: 'S', categories: 'c1,c2', description: 'D', versionname: '1.2', versioncode: 7, displayprotocol: 2, base_image_app: 1 },
  totalNumOfUsers: 9,
  emails: [{ email: 'bob@nubo0.com', firstname: 'Bob', lastname: 'Lee' }],
  groups: [{ groupName: 'Devs', adDomain: '' }, { groupName: 'All', adDomain: '' }],
  ...over,
})

async function mountPage(perms: Record<string, string> = { '/apps': 'rwi' }) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.permissions = perms
  const Root = defineComponent({ setup: () => () => vh('div', [vh(AppPage), vh(ConfirmDialog), vh(ActionDialog)]) })
  const w = mount(Root, { attachTo: document.body, global: { plugins: [pinia, i18n] } })
  await flushPromises()
  return w
}

beforeEach(() => {
  localStorage.clear()
  document.body.innerHTML = ''
  for (const m of Object.values(h)) if (typeof m === 'function') (m as ReturnType<typeof vi.fn>).mockReset()
  h.route.params = reactive({ packageName: 'com.a' }) as Record<string, string>
  h.getAppDetails.mockResolvedValue(reply())
  h.listProfiles.mockResolvedValue({ status: 1, profiles: [{ email: 'ann@nubo0.com', firstName: 'Ann', lastName: 'Ray' }, { email: 'bob@nubo0.com', firstName: 'Bob', lastName: 'Lee' }], totalItems: 2 })
  h.listGroups.mockResolvedValue({ status: 1, groups: [{ groupName: 'Devs', adDomain: '' }, { groupName: 'AD1', adDomain: 'corp' }] })
})

describe('App page', () => {
  it('shows the header card and loads with an encoded package', async () => {
    h.route.params.packageName = 'com.a/b'
    await mountPage()
    expect(h.getAppDetails).toHaveBeenCalledWith('com.a/b')
    expect(q('app-title')!.textContent).toBe('Alpha')
    expect(q('app-package')!.textContent).toContain('com.a/b')
    expect(q('app-version')!.textContent).toContain('1.2')
    expect(q('app-total')!.textContent).toContain('9')
    expect((q('app-field-name') as HTMLInputElement).value).toBe('Alpha')
    expect(q('app-field-baseimage')).not.toBeNull()
    expect(q('app-tab-profiles')!.textContent).toContain('1')
  })

  it('not found (status != 1) is an EmptyState, not a /Login redirect', async () => {
    h.getAppDetails.mockResolvedValue({ status: 0, message: 'nope' })
    await mountPage()
    expect(q('app-notfound')).not.toBeNull()
    expect(q('app-tab-details')).toBeNull()
    expect(h.push).not.toHaveBeenCalled()
  })

  it('Save stays disabled until the load succeeded, then posts the form with the rendering mode', async () => {
    let release!: (v: unknown) => void
    h.getAppDetails.mockImplementation(() => new Promise((r) => { release = r }))
    h.saveAppDetails.mockResolvedValue({ status: 1 })
    await mountPage()
    expect((q('app-save') as HTMLButtonElement).disabled).toBe(true)
    release(reply())
    await flushPromises()
    expect((q('app-save') as HTMLButtonElement).disabled).toBe(false)
    const name = q('app-field-name') as HTMLInputElement
    name.value = 'Beta'
    name.dispatchEvent(new Event('input'))
    await flushPromises()
    await click('app-save')
    expect(h.saveAppDetails).toHaveBeenCalledWith('com.a', {
      appName: 'Beta', appDescription: 'D', appSummary: 'S', appCategories: 'c1,c2', displayprotocol: '2',
    })
    expect(h.success).toHaveBeenCalledWith('Saved', { duration: 2000 })
    expect(h.getAppDetails).toHaveBeenCalledTimes(2) // reloaded after save
  })

  it('save failure shows Error', async () => {
    h.saveAppDetails.mockResolvedValue({ status: 0 })
    await mountPage()
    await click('app-save')
    expect(h.error).toHaveBeenCalledWith('Error', { duration: 2000 })
  })

  it('no /apps w: no Save button, fields disabled', async () => {
    await mountPage({ '/apps': 'ri' })
    expect(q('app-save')).toBeNull()
    expect((q('app-field-name') as HTMLInputElement).disabled).toBe(true)
  })

  it('a route change clears the previous app and ignores a stale reply', async () => {
    let first!: (v: unknown) => void
    h.getAppDetails.mockImplementationOnce(() => new Promise((r) => { first = r }))
    h.getAppDetails.mockResolvedValueOnce(reply({ appDetails: { appname: 'Second', packagename: 'com.b' } }))
    await mountPage()
    h.route.params.packageName = 'com.b'
    await flushPromises()
    first(reply())
    await flushPromises()
    expect(q('app-title')!.textContent).toBe('Second')
  })

  it('persists the tab under its own key page_data_AppDetails (not shared with Firewall)', async () => {
    localStorage.setItem('page_data_AppDetails', JSON.stringify({ tab: 3, options: {}, search: '' }))
    await mountPage()
    expect(q('app-card-details')).not.toBeNull() // Firewall's tab index 3 is invalid here and sanitised
    await click('app-tab-groups')
    expect(JSON.parse(localStorage.getItem('page_data_AppDetails')!)).toEqual({ tab: 'groups' })
  })
})

describe('Profiles tab', () => {
  async function toProfiles(perms?: Record<string, string>) {
    await mountPage(perms)
    await click('app-tab-profiles')
  }
  async function pickAnn() {
    await click('app-assign-profiles')
    ;(qa('addprofiles-table-select')[0] as HTMLElement).click()
    await flushPromises()
  }

  it('Install App assigns the picked profiles (status 2 counts as success)', async () => {
    h.installAppToProfiles.mockResolvedValue({ status: 2 })
    await toProfiles()
    expect(qa('app-profiles-row')).toHaveLength(1)
    await pickAnn()
    await click('addprofiles-assign')
    // The install confirmation opens over the picker (stacked kit dialog); the picker stays until a choice is made.
    expect(q('addprofiles-dialog')).not.toBeNull()
    expect(q('action-dialog')!.textContent).toContain('selected profiles')
    expect(h.installAppToProfiles).not.toHaveBeenCalled()
    await click('action-dialog-install')
    expect(h.installAppToProfiles).toHaveBeenCalledWith('com.a', ['ann@nubo0.com'], false)
    expect(h.success).toHaveBeenCalledWith('Added', { duration: 2000 })
    expect(q('addprofiles-dialog')).toBeNull() // picker closed after the call
  })

  it('Cancel returns to the picker with its cross-page selection; Add to Appstore sends appStoreOnly', async () => {
    h.installAppToProfiles.mockResolvedValue({ status: 1 })
    h.listProfiles.mockImplementation(async (p: { offset?: number }) => {
      const second = Number(p?.offset ?? 0) > 0
      return second
        ? { status: 1, profiles: [{ email: 'cid@nubo0.com', firstName: 'Cid', lastName: 'Zed' }], totalItems: 6 }
        : { status: 1, profiles: Array.from({ length: 5 }, (_, i) => ({ email: `p${i}@nubo0.com`, firstName: 'P', lastName: String(i) })), totalItems: 6 }
    })
    await toProfiles()
    await click('app-assign-profiles')
    ;(qa('addprofiles-table-select')[0] as HTMLElement).click() // p0 on page 1
    await flushPromises()
    await click('addprofiles-table-next')
    expect(qa('addprofiles-table-row')[0]!.textContent).toContain('cid@nubo0.com')
    ;(qa('addprofiles-table-select')[0] as HTMLElement).click() // cid on page 2
    await flushPromises()
    await click('addprofiles-assign')
    await click('action-dialog-cancel')
    expect(h.installAppToProfiles).not.toHaveBeenCalled()
    expect(q('action-dialog')).toBeNull()
    expect(q('addprofiles-dialog')).not.toBeNull() // back in the picker
    expect((q('addprofiles-assign') as HTMLButtonElement).disabled).toBe(false)
    await click('addprofiles-assign')
    await click('action-dialog-store')
    expect(h.installAppToProfiles).toHaveBeenCalledWith('com.a', ['p0@nubo0.com', 'cid@nubo0.com'], true)
    expect(q('addprofiles-dialog')).toBeNull()
  })

  it('install failure shows Error', async () => {
    h.installAppToProfiles.mockResolvedValue({ status: 0 })
    await toProfiles()
    await pickAnn()
    await click('addprofiles-assign')
    await click('action-dialog-install')
    expect(h.error).toHaveBeenCalledWith('Error', { duration: 2000 })
  })

  it('uninstall asks first, then posts the email and says "App uninstalled"', async () => {
    h.uninstallAppFromProfile.mockResolvedValue({ status: 1 })
    await toProfiles()
    await click('app-profile-remove')
    expect(h.uninstallAppFromProfile).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Bob Lee')
    await confirmUninstall()
    expect(h.uninstallAppFromProfile).toHaveBeenCalledWith('com.a', 'bob@nubo0.com')
    expect(h.success).toHaveBeenCalledWith('App uninstalled', { duration: 2000 })
  })

  it('no /apps i: no assign or remove', async () => {
    await toProfiles({ '/apps': 'r' })
    expect(q('app-assign-profiles')).toBeNull()
    expect(q('app-profile-remove')).toBeNull()
  })
})

describe('Groups tab', () => {
  async function toGroups() {
    await mountPage()
    await click('app-tab-groups')
  }
  it('shows the group type (All = Automatic, empty = Manual)', async () => {
    await toGroups()
    const rows = qa('app-groups-row').map((r) => r.textContent)
    expect(rows[0]).toContain('Manual')
    expect(rows[1]).toContain('Automatic')
  })

  it('a row click in Add Groups goes straight to the install dialog; AD group sends its domain', async () => {
    h.installAppToGroup.mockResolvedValue({ status: 1 })
    await toGroups()
    await click('app-add-groups')
    qa('app-addgroups-table-row')[1]!.click()
    await flushPromises()
    expect(q('app-addgroups-dialog')).not.toBeNull() // the confirmation opens over the list
    expect(q('action-dialog')!.textContent).toContain('selected group AD1')
    await click('action-dialog-install')
    expect(h.installAppToGroup).toHaveBeenCalledWith('com.a', 'AD1', 'corp', false)
    expect(q('app-addgroups-dialog')).toBeNull()
  })

  it('Cancel on the group install confirmation returns to the Add Groups list', async () => {
    await toGroups()
    await click('app-add-groups')
    qa('app-addgroups-table-row')[0]!.click()
    await flushPromises()
    await click('action-dialog-cancel')
    expect(h.installAppToGroup).not.toHaveBeenCalled()
    expect(q('action-dialog')).toBeNull()
    expect(q('app-addgroups-dialog')).not.toBeNull()
    qa('app-addgroups-table-row')[1]!.click()
    await flushPromises()
    await click('action-dialog-store')
    expect(h.installAppToGroup).toHaveBeenCalledWith('com.a', 'AD1', 'corp', true)
    expect(q('app-addgroups-dialog')).toBeNull()
  })

  it('uninstall from a group posts name and domain', async () => {
    h.uninstallAppFromGroup.mockResolvedValue({ status: 1 })
    await toGroups()
    await click('app-group-remove')
    await confirmUninstall()
    expect(h.uninstallAppFromGroup).toHaveBeenCalledWith('com.a', 'Devs', '')
  })
})

describe('App chat context', () => {
  it('page + details sections; unregistered on unmount', async () => {
    const w = await mountPage()
    const secs = contextSections(h.route)
    expect(secs.page).toEqual({
      view: 'details',
      tab: 'details',
      summary: {
        packageName: 'com.a', appName: 'Alpha', versionName: '1.2', versionCode: 7, displayProtocol: 2, baseImageApp: true,
        totalProfiles: 9, loaded: true, notFound: false, canEdit: true, canInstall: true,
      },
    })
    expect(secs.details.summary).toEqual({ appSummary: 'S', categories: 'c1,c2', description: 'D', canEdit: true })
    expect(secs.profiles).toBeUndefined()
    expectNoPii(secs)
    w.unmount()
    expect(usePageContextStore().size()).toBe(0)
  })

  it('profiles and groups tab sections', async () => {
    await mountPage()
    await click('app-tab-profiles')
    let secs = contextSections(h.route)
    expect(secs.page.tab).toBe('profiles')
    expect(secs.details).toBeUndefined()
    expect(secs.profiles.items).toEqual({ kind: 'installedProfile', total: 1, sample: [{ email: 'bob@nubo0.com', firstName: 'Bob', lastName: 'Lee' }] })
    await click('app-tab-groups')
    secs = contextSections(h.route)
    expect(secs.profiles).toBeUndefined()
    expect(secs.groups.items.sample).toEqual([
      { name: 'Devs', adDomain: null, type: 'Manual' },
      { name: 'All', adDomain: null, type: 'Automatic' },
    ])
  })
})
