import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError } from 'axios'

const h = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
  push: vi.fn(),
  confirm: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  route: { params: {} as Record<string, string> },
}))
vi.mock('@/api/client', () => ({ api: { get: h.get, post: h.post, put: h.put, del: h.del } }))
vi.mock('vue-router', async () => {
  const { reactive } = await import('vue')
  h.route = reactive(h.route)
  return { useRoute: () => h.route, useRouter: () => ({ push: h.push }) }
})
vi.mock('vue-sonner', () => ({ toast: { success: h.success, error: h.error } }))
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => h.confirm }))

import AdminsPage from '@/pages/admins/AdminsPage.vue'
import AdminPage from '@/pages/admins/AdminPage.vue'
import { fromForm, toForm } from '@/pages/admins/permissions'
import { Select } from '@/components/ui/select'
import i18n from '@/i18n'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'

enableAutoUnmount(afterEach)
const ok = (o: object = {}) => ({ status: '1', ...o })
const people = [
  { email: 'me@nubo0.com', firstName: 'Me', lastName: 'Self' },
  { email: 'o+x@nubo0.com', firstName: 'Other', lastName: 'Admin' },
]

function setup(patch: Record<string, unknown> = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.productName = 'Nubo'
  s.email = 'me@nubo0.com'
  Object.assign(s, patch)
  return pinia
}
const mountPage = (comp: object, pinia: ReturnType<typeof createPinia>) =>
  mount(comp, { attachTo: document.body, global: { plugins: [pinia, i18n] } })
const body = (sel: string) => document.querySelector<HTMLElement>(`[data-test="${sel}"]`)

beforeEach(() => {
  for (const f of [h.get, h.post, h.put, h.del, h.push, h.confirm, h.success, h.error]) f.mockReset()
  document.body.innerHTML = ''
  h.route.params = {}
})

describe('permissions helpers', () => {
  it('round-trips modules and preserves unknown keys', () => {
    const p = { '/profiles': 'r', '/apps': 'ri', '/reports': 'r', '/appbuilder/review': 'rw' }
    const f = toForm(p)
    expect(f).toMatchObject({ siteAdmin: false, domainAdmin: false, modules: { profiles: 'r', apps: 'ri', reports: 'r' } })
    expect(f.modules.groups).toBeUndefined()
    expect(f.other).toEqual({ '/appbuilder/review': 'rw' })
    expect(fromForm(f)).toEqual(p)
  })
  it('site admin yields only @/, domain admin only /', () => {
    const f = toForm({ '/profiles': 'rw', '/appbuilder/review': 'r' })
    expect(fromForm({ ...f, siteAdmin: true })).toEqual({ '@/': 'rw' })
    expect(fromForm({ ...f, domainAdmin: true })).toEqual({ '/': 'rw' })
    expect(toForm({ '@/': 'rw' }).siteAdmin).toBe(true)
    expect(toForm({ '/': 'rw' }).domainAdmin).toBe(true)
  })
  it('empty form gives empty permissions', () => {
    expect(fromForm(toForm({}))).toEqual({})
  })
  it('GAP-A26: @/ and / with a value other than rw are kept exactly as loaded', () => {
    const p = { '@/': 'r', '/profiles': 'rw' }
    const f = toForm(p)
    expect(f.siteAdmin).toBe(false)
    expect(f.other).toEqual({ '@/': 'r' })
    expect(fromForm(f)).toEqual(p)
    const d = toForm({ '/': 'r', '@/': 'ri' })
    expect(d.domainAdmin).toBe(false)
    expect(fromForm(d)).toEqual({ '/': 'r', '@/': 'ri' })
    // rw stays a flag, never duplicated into other
    expect(toForm({ '@/': 'rw' }).other).toEqual({})
    expect(toForm({ '/': 'rw' }).other).toEqual({})
  })
  it('GAP-A30: a loaded /reports value other than r is kept', () => {
    const f = toForm({ '/reports': 'rw' })
    expect(f.modules.reports).toBe('rw')
    expect(fromForm(f)).toEqual({ '/reports': 'rw' })
  })
})

describe('AdminsPage', () => {
  beforeEach(() => {
    h.post.mockImplementation(async (_u: string, b: Record<string, unknown>) =>
      b.adminFilter === 'Y' ? ok({ profiles: people }) : ok({ profiles: [people[1]], totalItems: 1 }))
  })

  it('lists admins with {adminFilter:"Y"}; self row has no actions', async () => {
    const w = mountPage(AdminsPage, setup())
    await flushPromises()
    expect(h.post).toHaveBeenCalledWith('api/profiles', { adminFilter: 'Y' })
    const rows = w.findAll('[data-test="admins-table-row"]')
    expect(rows).toHaveLength(2)
    expect(rows[0]!.find('[data-test="admins-edit"]').exists()).toBe(false)
    expect(rows[0]!.find('[data-test="admins-remove"]').exists()).toBe(false)
    await rows[1]!.find('[data-test="admins-edit"]').trigger('click')
    expect(h.push).toHaveBeenCalledWith('/Admin/o%2Bx%40nubo0.com')
    expect(useUiStore().breadcrumbs.map((b) => b.title)).toEqual(['Nubo', 'Administrators'])
    w.unmount()
  })

  it('remove asks confirmation then DELETE', async () => {
    h.del.mockResolvedValue(ok())
    const w = mountPage(AdminsPage, setup())
    await flushPromises()
    h.confirm.mockResolvedValue(false)
    await w.find('[data-test="admins-remove"]').trigger('click')
    await flushPromises()
    expect(h.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Remove administrator o+x@nubo0.com?' }))
    expect(h.del).not.toHaveBeenCalled()
    h.confirm.mockResolvedValue(true)
    await w.find('[data-test="admins-remove"]').trigger('click')
    await flushPromises()
    expect(h.del).toHaveBeenCalledWith('api/admins/o%2Bx%40nubo0.com')
    expect(h.success).toHaveBeenCalledWith('Administrator was removed successfully', expect.anything())
    w.unmount()
  })

  it('remove answered with status 0 reloads; removed admin -> success, no error', async () => {
    h.confirm.mockResolvedValue(true)
    const w = mountPage(AdminsPage, setup())
    await flushPromises()
    h.del.mockResolvedValue({ status: '0', message: 'db error' })
    h.post.mockImplementation(async () => ok({ profiles: [people[0]] }))
    await w.find('[data-test="admins-remove"]').trigger('click')
    await flushPromises()
    expect(h.post).toHaveBeenCalledTimes(2)
    expect(w.findAll('[data-test="admins-table-row"]')).toHaveLength(1)
    expect(h.error).not.toHaveBeenCalled()
    expect(h.success).toHaveBeenCalledWith('Administrator was removed successfully', expect.anything())
    w.unmount()
  })

  it('remove answered with status 0 while the admin is still listed shows the server message', async () => {
    h.confirm.mockResolvedValue(true)
    const w = mountPage(AdminsPage, setup())
    await flushPromises()
    h.del.mockResolvedValue({ status: '0', message: 'db error' })
    await w.find('[data-test="admins-remove"]').trigger('click')
    await flushPromises()
    expect(h.post).toHaveBeenCalledTimes(2)
    expect(h.error).toHaveBeenCalledWith('db error', expect.anything())
    expect(h.success).not.toHaveBeenCalled()
    w.unmount()
  })

  it('Add Administrators lists non-admins; row click navigates', async () => {
    const w = mountPage(AdminsPage, setup())
    await flushPromises()
    await w.find('[data-test="admins-add"]').trigger('click')
    await flushPromises()
    expect(h.post).toHaveBeenCalledWith('api/profiles', expect.objectContaining({ adminFilter: 'N' }))
    expect(document.body.textContent).toContain('Add Administrators')
    body('addprofiles-table-row')!.click()
    expect(h.push).toHaveBeenCalledWith('/Admin/o%2Bx%40nubo0.com')
    w.unmount()
  })

  it('failed load goes to /Login', async () => {
    h.post.mockResolvedValue({ status: '0' })
    const w = mountPage(AdminsPage, setup())
    await flushPromises()
    expect(h.push).toHaveBeenCalledWith('/Login')
    w.unmount()
  })
})

describe('AdminPage', () => {
  const load = (perms: Record<string, string>) =>
    h.get.mockResolvedValue(ok({ details: { admin: { permissions: JSON.stringify(perms) } } }))

  it('loads permissions, saves with unknown keys preserved', async () => {
    load({ '/profiles': 'r', '/appbuilder/review': 'rw' })
    h.put.mockResolvedValue(ok())
    h.route.params = { email: 'a@nubo0.com' }
    const w = mountPage(AdminPage, setup())
    await flushPromises()
    expect(h.get).toHaveBeenCalledWith('api/admins/a%40nubo0.com')
    expect(useUiStore().breadcrumbs.map((b) => b.title)).toEqual(['Nubo', 'Admins', 'a@nubo0.com'])
    await w.find('[data-test="admin-module-groups"]').trigger('click')
    await flushPromises()
    await w.find('[data-test="admin-save"]').trigger('click')
    await flushPromises()
    expect(h.put).toHaveBeenCalledWith('api/admins/a%40nubo0.com', {
      permissions: JSON.stringify({ '/profiles': 'r', '/groups': 'rw', '/appbuilder/review': 'rw' }),
    })
    expect(h.success).toHaveBeenCalledWith('Saved', expect.anything())
    w.unmount()
  })

  it('GAP-A26: saving an admin with "@/":"r" re-sends it unchanged', async () => {
    load({ '@/': 'r', '/reports': 'rw', '/profiles': 'r' })
    h.put.mockResolvedValue(ok())
    h.route.params = { email: 'a@nubo0.com' }
    const w = mountPage(AdminPage, setup())
    await flushPromises()
    expect(w.find('[data-test="admin-module-profiles"]').attributes('data-state')).toBe('checked')
    await w.find('[data-test="admin-save"]').trigger('click')
    await flushPromises()
    expect(JSON.parse(h.put.mock.calls[0]![1].permissions)).toEqual({ '@/': 'r', '/reports': 'rw', '/profiles': 'r' })
    w.unmount()
  })

  it('domain admin checkbox hides modules and saves only /', async () => {
    load({ '/profiles': 'rw' })
    h.put.mockResolvedValue(ok())
    h.route.params = { email: 'a@nubo0.com' }
    const w = mountPage(AdminPage, setup())
    await flushPromises()
    expect(w.find('[data-test="admin-site"]').exists()).toBe(false)
    await w.find('[data-test="admin-domain"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-test="admin-module-profiles"]').exists()).toBe(false)
    await w.find('[data-test="admin-save"]').trigger('click')
    await flushPromises()
    expect(h.put.mock.calls[0]![1]).toEqual({ permissions: JSON.stringify({ '/': 'rw' }) })
    w.unmount()
  })

  it('site admin checkbox only for a site admin on the site domain; saves only @/', async () => {
    load({})
    h.put.mockResolvedValue(ok())
    h.route.params = { email: 'a@nubo0.com' }
    let w = mountPage(AdminPage, setup({ siteAdmin: true, mainDomain: 'x.com', siteAdminDomain: 'y.com' }))
    await flushPromises()
    expect(w.find('[data-test="admin-site"]').exists()).toBe(false)
    w.unmount()
    w = mountPage(AdminPage, setup({ siteAdmin: true, mainDomain: 'x.com', siteAdminDomain: 'x.com' }))
    await flushPromises()
    await w.find('[data-test="admin-site"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-test="admin-domain"]').exists()).toBe(false)
    await w.find('[data-test="admin-save"]').trigger('click')
    await flushPromises()
    expect(h.put.mock.calls[0]![1]).toEqual({ permissions: JSON.stringify({ '@/': 'rw' }) })
    w.unmount()
  })

  it('empty permissions are blocked with the notice', async () => {
    load({})
    h.route.params = { email: 'a@nubo0.com' }
    const w = mountPage(AdminPage, setup())
    await flushPromises()
    await w.find('[data-test="admin-save"]').trigger('click')
    await flushPromises()
    expect(h.put).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Please select at least one permission')
    w.unmount()
  })

  it('a non-admin ("Admin not found") loads an empty form and Save promotes', async () => {
    h.get.mockResolvedValue({ status: '0', message: 'Admin not found: x@nubo0.com,nubo0.com' })
    h.put.mockResolvedValue(ok())
    h.route.params = { email: 'x@nubo0.com' }
    const w = mountPage(AdminPage, setup())
    await flushPromises()
    expect(h.error).not.toHaveBeenCalled()
    const save = w.find('[data-test="admin-save"]')
    expect((save.element as HTMLButtonElement).disabled).toBe(false)
    expect(w.find('[data-test="admin-module-profiles"]').attributes('data-state')).toBe('unchecked')
    await w.find('[data-test="admin-module-profiles"]').trigger('click')
    await flushPromises()
    await save.trigger('click')
    await flushPromises()
    expect(h.put).toHaveBeenCalledWith('api/admins/x%40nubo0.com', { permissions: '{"/profiles":"rw"}' })
    w.unmount()
  })

  it('save failing with HTTP 500 toasts Error', async () => {
    load({ '/reports': 'r' })
    h.put.mockRejectedValue(new AxiosError('boom', '500', undefined, undefined, { status: 500 } as never))
    h.route.params = { email: 'a@nubo0.com' }
    const w = mountPage(AdminPage, setup())
    await flushPromises()
    await w.find('[data-test="admin-save"]').trigger('click')
    await flushPromises()
    expect(h.error).toHaveBeenCalledWith('Error', expect.anything())
    w.unmount()
  })

  it('failed load (status 0, other message) keeps Save disabled and sends no PUT', async () => {
    h.get.mockResolvedValue({ status: '0', message: 'Database error' })
    h.route.params = { email: 'a@nubo0.com' }
    const w = mountPage(AdminPage, setup())
    await flushPromises()
    expect(h.error).toHaveBeenCalledWith('Error', expect.anything())
    const save = w.find('[data-test="admin-save"]')
    expect((save.element as HTMLButtonElement).disabled).toBe(true)
    await save.trigger('click')
    await flushPromises()
    expect(h.put).not.toHaveBeenCalled()
    expect((w.find('[data-test="admin-domain"]').element as HTMLButtonElement).disabled).toBe(true)
    w.unmount()
  })

  it('a slow response for a does not overwrite b', async () => {
    const pendingA: ((v: unknown) => void)[] = []
    h.get.mockImplementation((url: string) =>
      url.endsWith('a%40nubo0.com')
        ? new Promise((r) => { pendingA.push(r) })
        : Promise.resolve(ok({ details: { admin: { permissions: JSON.stringify({ '/reports': 'r' }) } } })))
    h.route.params = { email: 'a@nubo0.com' }
    const w = mountPage(AdminPage, setup())
    await flushPromises()
    expect(h.get.mock.calls.filter((c) => String(c[0]).endsWith('a%40nubo0.com'))).toHaveLength(1)
    h.route.params = { email: 'b@nubo0.com' }
    await flushPromises()
    pendingA[0]!(ok({ details: { admin: { permissions: JSON.stringify({ '/profiles': 'rw' }) } } }))
    await flushPromises()
    expect(w.find('[data-test="admin-module-profiles"]').attributes('data-state')).toBe('unchecked')
    expect(w.find('[data-test="admin-module-reports"]').attributes('data-state')).toBe('checked')
    w.unmount()
  })

  it('changing Profiles access to Read only reaches the PUT body', async () => {
    load({ '/profiles': 'rw' })
    h.put.mockResolvedValue(ok())
    h.route.params = { email: 'a@nubo0.com' }
    const w = mountPage(AdminPage, setup())
    await flushPromises()
    w.findAllComponents(Select)[0]!.vm.$emit('update:modelValue', 'r')
    await flushPromises()
    await w.find('[data-test="admin-save"]').trigger('click')
    await flushPromises()
    expect(h.put.mock.calls[0]![1]).toEqual({ permissions: JSON.stringify({ '/profiles': 'r' }) })
    w.unmount()
  })

  it('error status toasts Error; param change reloads', async () => {
    load({ '/reports': 'r' })
    h.put.mockResolvedValue({ status: '0' })
    h.route.params = { email: 'a@nubo0.com' }
    const w = mountPage(AdminPage, setup())
    await flushPromises()
    await w.find('[data-test="admin-save"]').trigger('click')
    await flushPromises()
    expect(h.error).toHaveBeenCalledWith('Error', expect.anything())
    h.route.params = { email: 'b@nubo0.com' }
    await flushPromises()
    expect(h.get).toHaveBeenCalledWith('api/admins/b%40nubo0.com')
    expect(useUiStore().breadcrumbs.at(-1)!.title).toBe('b@nubo0.com')
    w.unmount()
  })
})
