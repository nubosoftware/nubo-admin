import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError } from 'axios'

const h = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  route: { params: { id: '' } } as { params: { id: string } },
  confirm: vi.fn(),
}))
vi.mock('@/api/client', () => ({
  api: {
    get: (...a: unknown[]) => h.get(...a),
    post: (...a: unknown[]) => h.post(...a),
    put: (...a: unknown[]) => h.put(...a),
    del: (...a: unknown[]) => h.del(...a),
  },
}))
vi.mock('vue-router', async () => {
  const { reactive: r } = await import('vue')
  h.route = r(h.route)
  return { useRoute: () => h.route, useRouter: () => ({ push: h.push, replace: h.replace }) }
})
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => h.confirm }))
vi.mock('vue-sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

import ProfilePage from '@/pages/profile/ProfilePage.vue'
import i18n from '@/i18n'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import { registerExtension, resetExtensions } from '@/extensions/registry'
import { toast } from 'vue-sonner'

const ok = { status: 1 }
const storage = { status: 1, data: { sizeGB: 0, sizeMB: 2, sizeKB: 0 } }

function details(extra: Record<string, unknown> = {}) {
  return {
    status: 1,
    details: {
      firstname: 'Ann',
      lastname: 'Lee',
      officePhone: '1',
      mobilePhone: '2',
      manager: 'Bob',
      country: 'IL',
      userName: 'ann',
      isActive: true,
      ...extra,
    },
    apps: [],
    devices: [],
    groups: [],
  }
}

let w: VueWrapper
async function mountPage(
  id: string,
  perms: Record<string, string> = { '/profiles': 'rw' },
  extra = {},
  activePlugins = ['test', 'nis-plugin', 'other-plugin'],
) {
  h.route.params.id = id
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.permissions = perms
  s.activePlugins = activePlugins
  s.productName = 'Nubo'
  h.get.mockImplementation(async (url: string) => {
    if (url.startsWith('api/storage/')) return storage
    if (url.startsWith('api/profiles/')) return details({ email: 'ignored', ...extra })
    throw new Error(url)
  })
  w = mount(ProfilePage, { attachTo: document.body, global: { plugins: [pinia, i18n] } })
  await flushPromises()
  return w
}
const q = (sel: string) => w.find(`[data-test="${sel}"]`)
async function submit() {
  await w.find('form').trigger('submit')
  await new Promise((r) => setTimeout(r, 30))
  await flushPromises()
}
const input = (key: string) => q(`profile-field-${key}`).element as HTMLInputElement

beforeEach(() => {
  for (const f of [h.get, h.post, h.put, h.del, h.push, h.replace, h.confirm]) f.mockReset()
  resetExtensions()
  document.body.innerHTML = ''
})
afterEach(() => w?.unmount())

describe('new profile', () => {
  it('same cards without tabs, Storage or badges; email editable, bad email gives the message, Save PUTs', async () => {
    await mountPage('')
    for (const t of ['details', 'activity', 'apps', 'devices', 'groups']) expect(q(`profile-tab-${t}`).exists()).toBe(false)
    expect(q('profile-header').text()).toContain('New Profile')
    expect(q('profile-card-personal').exists()).toBe(true)
    expect(q('profile-card-account').exists()).toBe(true)
    expect(q('profile-card-storage').exists()).toBe(false)
    expect(q('profile-badge-enabled').exists()).toBe(false)
    expect(q('profile-badge-online').exists()).toBe(false)
    expect(q('profile-invite').exists()).toBe(false)
    expect(q('profile-menu').exists()).toBe(false)
    expect(h.get).not.toHaveBeenCalled()
    expect(input('email').readOnly).toBe(false)
    await q('profile-field-firstname').setValue('A')
    await q('profile-field-lastname').setValue('B')
    await q('profile-field-email').setValue('bad')
    await q('profile-enabled').trigger('click') // Account card fields are saved by the Personal card's Save
    await submit()
    expect(q('profile-field-email-error').text()).toBe('Email must be valid')
    expect(h.put).not.toHaveBeenCalled()
    h.put.mockResolvedValue(ok)
    await q('profile-field-email').setValue('a.b@x.com')
    await submit()
    expect(h.put).toHaveBeenCalledWith('api/profiles/a.b%40x.com', {
      first: 'A',
      last: 'B',
      manager: '',
      country: '',
      officePhone: '',
      mobilePhone: '',
      isActive: false,
    })
    expect(toast.success).toHaveBeenCalledWith('Profile Added', expect.anything())
    expect(h.replace).toHaveBeenCalledWith('/Profile/a.b%40x.com')
  })
  it('requires first and last name', async () => {
    await mountPage('')
    await q('profile-field-email').setValue('a@x.com')
    await submit()
    expect(q('profile-field-firstname-error').text()).toBe('Field is required')
    expect(h.put).not.toHaveBeenCalled()
  })
})

describe('existing profile', () => {
  it('loads details, email readonly with the route id, encodes URLs, Save POSTs the body', async () => {
    await mountPage('a+b@x.com')
    expect(h.get).toHaveBeenCalledWith('api/profiles/a%2Bb%40x.com')
    expect(h.get).toHaveBeenCalledWith('api/storage/a%2Bb%40x.com')
    expect(h.get).toHaveBeenCalledWith('api/storage/a%2Bb%40x.com/general')
    for (const t of ['details', 'activity', 'apps', 'devices', 'groups']) expect(q(`profile-tab-${t}`).exists()).toBe(true)
    expect(input('firstname').value).toBe('Ann')
    expect(input('email').value).toBe('a+b@x.com')
    expect(input('email').readOnly).toBe(true)
    expect(input('userName').readOnly).toBe(true)
    expect(q('profile-storage-total').text()).toBe('2.00 MB')
    expect(w.find('h1').text()).toBe('Ann Lee')
    expect(q('profile-avatar').text()).toBe('AL')
    expect(q('profile-header').text()).toContain('a+b@x.com')
    expect(q('profile-badge-enabled').text()).toBe('Enabled')
    expect(q('profile-badge-online').text()).toBe('Offline')
    expect(q('profile-card-personal').text()).toContain('Office Number')
    expect(q('profile-card-personal').text()).toContain('Mobile Number')
    expect(q('profile-save').text()).toBe('Save changes')
    h.post.mockResolvedValue(ok)
    await q('profile-field-manager').setValue('Zed')
    await submit()
    expect(h.post).toHaveBeenCalledWith('api/profiles/a%2Bb%40x.com', {
      first: 'Ann',
      last: 'Lee',
      manager: 'Zed',
      country: 'IL',
      officePhone: '1',
      mobilePhone: '2',
      isActive: true,
    })
    expect(toast.success).toHaveBeenCalledWith('Profile Saved', expect.anything())
  })
  it('header: Disabled and Online badges, tab counts from the loaded profile', async () => {
    await mountPage('a@x.com', { '/profiles': 'rw' }, {})
    w.unmount()
    h.get.mockImplementation(async (url: string) => {
      if (url.startsWith('api/storage/')) return storage
      return {
        ...details({ isActive: 0 }),
        apps: [{ packageName: 'p1', appName: 'A' }, { packageName: 'p2', appName: 'B' }],
        devices: [{ IMEI: 'd1', isOnline: 0 }, { IMEI: 'd2', isOnline: 1 }, { IMEI: 'd3', isOnline: 0 }],
        groups: [{ groupName: 'All' }],
      }
    })
    const pinia = createPinia()
    setActivePinia(pinia)
    const s = useSessionStore()
    s.isAuthenticated = true
    s.permissions = { '/profiles': 'rw' }
    w = mount(ProfilePage, { attachTo: document.body, global: { plugins: [pinia, i18n] } })
    await flushPromises()
    expect(q('profile-badge-enabled').text()).toBe('Disabled')
    expect(q('profile-badge-online').text()).toBe('Online')
    expect(q('profile-tab-apps-count').text()).toBe('2')
    expect(q('profile-tab-devices-count').text()).toBe('3')
    expect(q('profile-tab-groups-count').text()).toBe('1')
    expect(q('profile-tab-details-count').exists()).toBe(false)
    expect(q('profile-tab-details').attributes('aria-selected')).toBe('true')
    await q('profile-tab-details').trigger('keydown', { key: 'ArrowRight' })
    expect(q('profile-tab-activity').attributes('aria-selected')).toBe('true')
  })
  it('Cancel resets every card to the loaded values (incl. Enabled)', async () => {
    await mountPage('a@x.com')
    await q('profile-field-firstname').setValue('Zed')
    await q('profile-enabled').trigger('click')
    expect(q('profile-enabled').attributes('data-state')).toBe('unchecked')
    await q('profile-cancel').trigger('click')
    await flushPromises()
    expect(input('firstname').value).toBe('Ann')
    expect(q('profile-enabled').attributes('data-state')).toBe('checked')
    expect(h.post).not.toHaveBeenCalled()
  })
  it('save failing with HTTP 403 toasts Error', async () => {
    await mountPage('a@x.com')
    vi.mocked(toast.error).mockClear()
    h.post.mockRejectedValue(new AxiosError('forbidden', '403', undefined, undefined, { status: 403 } as never))
    await submit()
    expect(toast.error).toHaveBeenCalledWith('Error', expect.anything())
  })
  it('save with non-1 status toasts Error', async () => {
    await mountPage('a@x.com')
    h.post.mockResolvedValue({ status: 0 })
    await submit()
    expect(toast.error).toHaveBeenCalledWith('Error', expect.anything())
  })
  it('reloads and resets breadcrumbs when :id changes', async () => {
    await mountPage('a@x.com')
    const ui = useUiStore()
    expect(ui.breadcrumbs.map((c) => c.title)).toEqual(['Nubo', 'Profiles', 'a@x.com'])
    h.get.mockClear()
    h.route.params.id = 'b@x.com'
    await flushPromises()
    expect(h.get).toHaveBeenCalledWith('api/profiles/b%40x.com')
    expect(ui.breadcrumbs.map((c) => c.title)).toEqual(['Nubo', 'Profiles', 'b@x.com'])
    expect(ui.breadcrumbs[2]!.to).toBe('/Profile/b%40x.com')
    expect(input('email').value).toBe('b@x.com')
  })
  it('new profile breadcrumb says New Profile', async () => {
    await mountPage('')
    expect(useUiStore().breadcrumbs.map((c) => c.title)).toEqual(['Nubo', 'Profiles', 'New Profile'])
  })
})

describe('read-only admin', () => {
  it('sees disabled fields and no Save, menu or reset buttons', async () => {
    await mountPage('a@x.com', { '/profiles': 'r' })
    expect(input('firstname').disabled).toBe(true)
    expect(q('profile-save').exists()).toBe(false)
    expect(q('profile-cancel').exists()).toBe(false)
    expect(q('profile-invite').exists()).toBe(false)
    expect(q('profile-menu').exists()).toBe(false)
    expect(q('profile-reset-general').exists()).toBe(false)
    expect(q('profile-reset-all').exists()).toBe(false)
  })
})

describe('menu, delete and resets', () => {
  async function openMenu() {
    await q('profile-menu').trigger('keydown', { key: 'Enter' })
    await flushPromises()
  }
  const body = (sel: string) => document.body.querySelector(`[data-test="${sel}"]`) as HTMLElement | null

  it('invite (header button) calls PUT invite and toasts', async () => {
    await mountPage('a+b@x.com')
    h.put.mockResolvedValue(ok)
    await q('profile-invite').trigger('click')
    await flushPromises()
    expect(h.put).toHaveBeenCalledWith('api/profiles/a%2Bb%40x.com/invite')
    expect(toast.success).toHaveBeenCalledWith('Invitation sent', expect.anything())
  })
  it('delete with the storage checkbox removes storage first, then the profile, then goes to /Profiles', async () => {
    await mountPage('a+b@x.com')
    const order: string[] = []
    h.del.mockImplementation(async (url: string) => {
      order.push(url)
      return ok
    })
    await openMenu()
    body('profile-delete')!.click()
    await flushPromises()
    body('profile-delete-storage')!.click()
    await flushPromises()
    body('profile-delete-confirm')!.click()
    await flushPromises()
    expect(order).toEqual(['api/storage/a%2Bb%40x.com', 'api/profiles/a%2Bb%40x.com'])
    expect(toast.success).toHaveBeenCalledWith('Profile and device data deleted', expect.anything())
    expect(h.push).toHaveBeenCalledWith('/Profiles')
  })
  it('delete without the checkbox only deletes the profile', async () => {
    await mountPage('a@x.com')
    h.del.mockResolvedValue(ok)
    await openMenu()
    body('profile-delete')!.click()
    await flushPromises()
    body('profile-delete-confirm')!.click()
    await flushPromises()
    expect(h.del.mock.calls.map((c) => c[0])).toEqual(['api/profiles/a%40x.com'])
    expect(toast.success).toHaveBeenCalledWith('Profile deleted', expect.anything())
  })
  it('reset general / all storage confirm, call, toast and reload sizes', async () => {
    await mountPage('a@x.com')
    h.confirm.mockResolvedValue(true)
    h.del.mockResolvedValue(ok)
    await q('profile-reset-general').trigger('click')
    await flushPromises()
    expect(h.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Are you sure you want to reset general storage data?' }))
    expect(h.del).toHaveBeenCalledWith('api/storage/a%40x.com/general')
    expect(toast.success).toHaveBeenCalledWith('General storage data reset successfully', expect.anything())
    await q('profile-reset-all').trigger('click')
    await flushPromises()
    expect(h.del).toHaveBeenCalledWith('api/storage/a%40x.com')
    expect(toast.success).toHaveBeenCalledWith('All storage data reset successfully', expect.anything())
  })
  it('cancelled reset does nothing', async () => {
    await mountPage('a@x.com')
    h.confirm.mockResolvedValue(false)
    await q('profile-reset-all').trigger('click')
    await flushPromises()
    expect(h.del).not.toHaveBeenCalled()
  })
})

describe('profile.fields extension', () => {
  it('renders after Enabled, loads details[key], editable one is in POST and PUT bodies', async () => {
    registerExtension('profile.fields', [{ key: 'orguser', labelKey: 'Organization User Name', type: 'text' }], 'test')
    await mountPage('a@x.com', { '/profiles': 'rw' }, { orguser: 'ou1' })
    expect(w.text()).toContain('Organization User Name')
    expect(input('orguser').value).toBe('ou1')
    h.post.mockResolvedValue(ok)
    await q('profile-field-orguser').setValue('ou2')
    await submit()
    expect(h.post.mock.calls[0]![1]).toMatchObject({ orguser: 'ou2' })
    w.unmount()
    await mountPage('')
    h.put.mockResolvedValue(ok)
    await q('profile-field-firstname').setValue('A')
    await q('profile-field-lastname').setValue('B')
    await q('profile-field-email').setValue('n@x.com')
    await q('profile-field-orguser').setValue('o3')
    await submit()
    expect(h.put.mock.calls[0]![1]).toMatchObject({ orguser: 'o3' })
  })
  it('readonly extension field is shown but not sent; field without write permission is disabled and not sent', async () => {
    registerExtension(
      'profile.fields',
      [
        { key: 'orgemail', labelKey: 'Org Email', type: 'email', readonly: true },
        { key: 'secret', labelKey: 'Secret', type: 'text', permission: '/admins' },
      ],
      'test',
    )
    await mountPage('a@x.com', { '/profiles': 'rw' }, { orgemail: 'o@x.com', secret: 's' })
    expect(input('orgemail').value).toBe('o@x.com')
    expect(input('orgemail').readOnly).toBe(true)
    expect(input('secret').disabled).toBe(true)
    h.post.mockResolvedValue(ok)
    await submit()
    const body = h.post.mock.calls[0]![1] as Record<string, unknown>
    expect('orgemail' in body).toBe(false)
    expect('secret' in body).toBe(false)
  })
  it("type 'email' field: a bad address blocks Save with the message, empty and valid ones save (C10)", async () => {
    registerExtension('profile.fields', [{ key: 'orgemail', labelKey: 'Organization Email', type: 'email' }], 'test')
    await mountPage('a@x.com', { '/profiles': 'rw' }, { orgemail: '' })
    h.post.mockResolvedValue(ok)
    await q('profile-field-orgemail').setValue('not-an-email')
    await submit()
    expect(q('profile-field-orgemail-error').text()).toBe('Email must be valid')
    expect(h.post).not.toHaveBeenCalled()
    await q('profile-field-orgemail').setValue('')
    await submit()
    expect(h.post.mock.calls[0]![1]).toMatchObject({ orgemail: '' })
    await q('profile-field-orgemail').setValue('o.u@kogas.co.kr')
    await submit()
    expect(h.post.mock.calls[1]![1]).toMatchObject({ orgemail: 'o.u@kogas.co.kr' })
  })
  it("type 'email' validation also on create; a readonly email field with a bad stored value does not block Save", async () => {
    registerExtension('profile.fields', [{ key: 'orgemail', labelKey: 'Organization Email', type: 'email' }], 'test')
    await mountPage('')
    await q('profile-field-firstname').setValue('A')
    await q('profile-field-lastname').setValue('B')
    await q('profile-field-email').setValue('n@x.com')
    await q('profile-field-orgemail').setValue('bad@')
    await submit()
    expect(q('profile-field-orgemail-error').text()).toBe('Email must be valid')
    expect(h.put).not.toHaveBeenCalled()
    w.unmount()
    resetExtensions()
    registerExtension('profile.fields', [{ key: 'orgemail', labelKey: 'Organization Email', type: 'email', readonly: true }], 'test')
    await mountPage('a@x.com', { '/profiles': 'rw' }, { orgemail: 'legacy value' })
    h.post.mockResolvedValue(ok)
    await submit()
    expect(h.post).toHaveBeenCalled()
  })
  it('fields of a plugin that is not active are neither shown nor saved (review #12)', async () => {
    registerExtension('profile.fields', [{ key: 'orguser', labelKey: 'Organization User Name', type: 'text' }], 'nis-plugin')
    registerExtension('profile.fields', [{ key: 'orgemail', labelKey: 'Organization Email', type: 'email' }], 'kogas-plugin')
    await mountPage('a@x.com', { '/profiles': 'rw' }, { orguser: 'ou1', orgemail: 'bad value' }, ['nis-plugin'])
    expect(q('profile-field-orguser').exists()).toBe(true)
    expect(q('profile-field-orgemail').exists()).toBe(false)
    expect(w.text()).not.toContain('Organization Email')
    h.post.mockResolvedValue(ok)
    await submit()
    const body = h.post.mock.calls[0]![1] as Record<string, unknown>
    expect(body).toMatchObject({ orguser: 'ou1' })
    expect('orgemail' in body).toBe(false)
    w.unmount()
    await mountPage('a@x.com', { '/profiles': 'rw' }, { orguser: 'ou1' }, [])
    expect(q('profile-field-orguser').exists()).toBe(false)
  })
  it("label: the plugin's own namespace (plugins.<source>.<labelKey>) first, else the core message / plain text", async () => {
    i18n.global.mergeLocaleMessage('en', { plugins: { 'nis-plugin': { 'Organization User Name': 'Org user (nis)' } } })
    registerExtension('profile.fields', [{ key: 'orguser', labelKey: 'Organization User Name', type: 'text' }], 'nis-plugin')
    registerExtension('profile.fields', [{ key: 'other', labelKey: 'Plain label', type: 'text' }], 'other-plugin')
    await mountPage('a@x.com')
    const text = q('profile-card-account').text()
    expect(text).toContain('Org user (nis)')
    expect(text).toContain('Plain label')
  })
})

describe('load safety (fix round 1)', () => {
  const saveDisabled = () => (q('profile-save').element as HTMLButtonElement).disabled

  it('failed GET (status 0 or error): blank form, Save/menu/resets disabled, no POST', async () => {
    for (const fail of [async () => ({ status: 0 }), async () => { throw new Error('net') }]) {
      await mountPage('a@x.com')
      w.unmount()
      h.get.mockReset()
      h.get.mockImplementation(async (url: string) => {
        if (url.startsWith('api/profiles/')) return fail()
        return storage
      })
      const pinia = createPinia()
      setActivePinia(pinia)
      const s = useSessionStore()
      s.isAuthenticated = true
      s.permissions = { '/profiles': 'rw' }
      w = mount(ProfilePage, { attachTo: document.body, global: { plugins: [pinia, i18n] } })
      await flushPromises()
      expect(saveDisabled()).toBe(true)
      expect((q('profile-reset-all').element as HTMLButtonElement).disabled).toBe(true)
      expect(q('profile-menu').exists()).toBe(false)
      expect(q('profile-invite').exists()).toBe(false)
      expect(q('profile-badge-enabled').exists()).toBe(false)
      await submit()
      await q('profile-save').trigger('click')
      expect(h.post).not.toHaveBeenCalled()
      expect(q('profile-storage-total').text()).not.toBe('Loading...')
      w.unmount()
    }
  })

  it('a to b with a slow response for b: form is blank (not a) and disabled until b arrives', async () => {
    await mountPage('a@x.com')
    expect(input('firstname').value).toBe('Ann')
    let release!: (v: unknown) => void
    h.get.mockImplementation((url: string) =>
      url === 'api/profiles/b%40x.com'
        ? new Promise((r) => (release = r))
        : Promise.resolve(storage),
    )
    h.route.params.id = 'b@x.com'
    await flushPromises()
    expect(input('firstname').value).toBe('')
    expect(input('email').value).toBe('b@x.com')
    expect(saveDisabled()).toBe(true)
    expect(q('profile-storage-total').text()).toBe('Loading...')
    release(details({ firstname: 'Bea' }))
    await flushPromises()
    expect(input('firstname').value).toBe('Bea')
    expect(saveDisabled()).toBe(false)
  })

  it('a late response for a never overwrites b', async () => {
    let releaseA!: (v: unknown) => void
    h.route.params.id = 'a@x.com'
    const pinia = createPinia()
    setActivePinia(pinia)
    const s = useSessionStore()
    s.isAuthenticated = true
    s.permissions = { '/profiles': 'rw' }
    h.get.mockImplementation((url: string) => {
      if (url === 'api/profiles/a%40x.com') return new Promise((r) => (releaseA = r))
      if (url === 'api/profiles/b%40x.com') return Promise.resolve(details({ firstname: 'Bea' }))
      return Promise.resolve(storage)
    })
    w = mount(ProfilePage, { attachTo: document.body, global: { plugins: [pinia, i18n] } })
    await flushPromises()
    h.route.params.id = 'b@x.com'
    await flushPromises()
    releaseA(details({ firstname: 'Ann' }))
    await flushPromises()
    expect(input('firstname').value).toBe('Bea')
    expect(input('email').value).toBe('b@x.com')
    h.post.mockResolvedValue(ok)
    await submit()
    expect(h.post.mock.calls[0]![0]).toBe('api/profiles/b%40x.com')
    expect((h.post.mock.calls[0]![1] as { first: string }).first).toBe('Bea')
  })
})

describe('storage edge cases (fix round 1)', () => {
  it('storage size: N/A when status != 1, Error when the request fails', async () => {
    await mountPage('a@x.com')
    w.unmount()
    h.get.mockImplementation(async (url: string) => {
      if (url === 'api/storage/a%40x.com') return { status: 0 }
      if (url === 'api/storage/a%40x.com/general') throw new Error('net')
      return details()
    })
    const pinia = createPinia()
    setActivePinia(pinia)
    const s = useSessionStore()
    s.isAuthenticated = true
    s.permissions = { '/profiles': 'rw' }
    w = mount(ProfilePage, { attachTo: document.body, global: { plugins: [pinia, i18n] } })
    await flushPromises()
    expect(q('profile-storage-total').text()).toBe('N/A')
    expect(q('profile-storage-general').text()).toBe('Error')
  })
  it('a failing storage delete is swallowed and the profile is still deleted', async () => {
    await mountPage('a@x.com')
    const order: string[] = []
    h.del.mockImplementation(async (url: string) => {
      order.push(url)
      if (url.startsWith('api/storage/')) throw new Error('boom')
      return ok
    })
    await q('profile-menu').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    ;(document.body.querySelector('[data-test="profile-delete"]') as HTMLElement).click()
    await flushPromises()
    ;(document.body.querySelector('[data-test="profile-delete-storage"]') as HTMLElement).click()
    await flushPromises()
    ;(document.body.querySelector('[data-test="profile-delete-confirm"]') as HTMLElement).click()
    await flushPromises()
    expect(order).toEqual(['api/storage/a%40x.com', 'api/profiles/a%40x.com'])
    expect(h.push).toHaveBeenCalledWith('/Profiles')
  })
})
