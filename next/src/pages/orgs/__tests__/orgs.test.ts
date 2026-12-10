import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const listOrgs = vi.fn()
const getOrg = vi.fn()
const saveOrg = vi.fn()
const deleteOrg = vi.fn()
vi.mock('@/api/orgs', () => ({
  listOrgs: (...a: unknown[]) => listOrgs(...a),
  getOrg: (...a: unknown[]) => getOrg(...a),
  saveOrg: (...a: unknown[]) => saveOrg(...a),
  deleteOrg: (...a: unknown[]) => deleteOrg(...a),
}))
const push = vi.fn()
const replace = vi.fn()
let routeParams: Record<string, string> = {}
vi.mock('vue-router', () => ({
  useRouter: () => ({ push, replace }),
  useRoute: () => ({ params: routeParams }),
}))
const toastSuccess = vi.fn()
const toastError = vi.fn()
vi.mock('vue-sonner', () => ({ toast: Object.assign((m: string) => toastSuccess(m), { success: (m: string) => toastSuccess(m), error: (m: string) => toastError(m) }) }))
const confirm = vi.fn()
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => confirm }))

import OrgsPage from '@/pages/orgs/OrgsPage.vue'
import OrgPage from '@/pages/orgs/OrgPage.vue'
import i18n from '@/i18n'
import { useSessionStore } from '@/stores/session'

const ROWS = [
  { maindomain: 'a.com', orgname: 'Alpha' },
  { maindomain: 'b.com', orgname: 'Beta' },
]

function setup(perms: Record<string, string>) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.mainDomain = 'a.com'
  s.permissions = perms
  return pinia
}
// vee-validate validates asynchronously
const settle = async () => { await new Promise((r) => setTimeout(r, 30)); await flushPromises() }
const mountPage = async (C: unknown, pinia: ReturnType<typeof createPinia>) => {
  const w = mount(C as never, { attachTo: document.body, global: { plugins: [pinia, i18n] } })
  await flushPromises()
  return w
}

beforeEach(() => {
  for (const f of [listOrgs, getOrg, saveOrg, deleteOrg, push, replace, toastSuccess, toastError, confirm]) f.mockReset()
  document.body.innerHTML = ''
  routeParams = {}
  listOrgs.mockResolvedValue({ status: '1', orgs: ROWS })
})

describe('OrgsPage', () => {
  it('lists orgs; delete hidden for the active domain; add navigates', async () => {
    const w = await mountPage(OrgsPage, setup({ '@/': 'rw' }))
    expect(w.find('[data-test="orgs-table"]').text()).toContain('Beta')
    expect(w.findAll('[data-test="orgs-edit"]')).toHaveLength(2)
    expect(w.findAll('[data-test="orgs-delete"]')).toHaveLength(1)
    await w.find('[data-test="orgs-add"]').trigger('click')
    expect(push).toHaveBeenCalledWith('/Org/')
    await w.find('[data-test="orgs-edit"]').trigger('click')
    expect(push).toHaveBeenCalledWith('/Org/a.com')
    w.unmount()
  })

  it('delete confirms, removes, refreshes session orgs (site admin)', async () => {
    const pinia = setup({ '@/': 'rw' })
    confirm.mockResolvedValue(true)
    deleteOrg.mockResolvedValue({ status: '1' })
    const w = await mountPage(OrgsPage, pinia)
    listOrgs.mockResolvedValue({ status: '1', orgs: [ROWS[0]] })
    await w.find('[data-test="orgs-delete"]').trigger('click')
    await flushPromises()
    expect(confirm.mock.calls[0]![0].description).toContain('Warning: All data including profiles')
    expect(confirm.mock.calls[0]![0].title).toContain('b.com')
    expect(deleteOrg).toHaveBeenCalledWith('b.com')
    expect(toastSuccess).toHaveBeenCalledWith('Organization removed')
    expect(useSessionStore().orgs.map((o) => o.maindomain)).toEqual(['a.com'])
    w.unmount()
  })

  it('delete error shows "Error - <message>"', async () => {
    confirm.mockResolvedValue(true)
    deleteOrg.mockResolvedValue({ status: '0', message: 'boom' })
    const w = await mountPage(OrgsPage, setup({ '@/': 'rw' }))
    await w.find('[data-test="orgs-delete"]').trigger('click')
    await flushPromises()
    expect(toastError).toHaveBeenCalledWith('Error - boom')
    w.unmount()
  })
})

describe('OrgPage', () => {
  const FULL = { maindomain: 'a.com', orgname: 'Alpha', inviteurl: 'u', watermark: 'w', recordingall: 1, recordingretentiondays: 30 }

  it('save existing posts the whole object incl. recordingall', async () => {
    routeParams = { domain: 'a.com' }
    getOrg.mockResolvedValue({ status: '1', orgs: [FULL] })
    saveOrg.mockResolvedValue({ status: '1' })
    const w = await mountPage(OrgPage, setup({ '@/': 'rw' }))
    expect((w.find('[data-test="org-domain"]').element as HTMLInputElement).readOnly).toBe(true)
    await w.find('[data-test="org-name"]').setValue('Alpha2')
    await w.find('[data-test="org-save"]').trigger('click')
    await settle()
    expect(saveOrg).toHaveBeenCalledWith('a.com', { ...FULL, orgname: 'Alpha2' })
    expect(toastSuccess).toHaveBeenCalledWith('Saved')
    expect(listOrgs).toHaveBeenCalledTimes(1)
    w.unmount()
  })

  it('create: toast, route replace, orgs refreshed into session', async () => {
    saveOrg.mockResolvedValue({ status: '1' })
    const pinia = setup({ '@/': 'rw' })
    const w = await mountPage(OrgPage, pinia)
    expect((w.find('[data-test="org-domain"]').element as HTMLInputElement).readOnly).toBe(false)
    await w.find('[data-test="org-save"]').trigger('click')
    await settle()
    expect(saveOrg).not.toHaveBeenCalled() // domain required
    await w.find('[data-test="org-domain"]').setValue('new.com')
    await w.find('[data-test="org-name"]').setValue('New')
    getOrg.mockResolvedValue({ status: '1', orgs: [{ maindomain: 'new.com', orgname: 'New' }] })
    await w.find('[data-test="org-save"]').trigger('click')
    await settle()
    expect(saveOrg.mock.calls[0]![0]).toBe('new.com')
    expect(toastSuccess).toHaveBeenCalledWith('Domain added')
    expect(replace).toHaveBeenCalledWith('/Org/new.com')
    expect(listOrgs).toHaveBeenCalled()
    expect(useSessionStore().orgs.map((o) => o.maindomain)).toEqual(['a.com', 'b.com'])
    w.unmount()
  })

  it('domain admin saving own org does not call listOrgs', async () => {
    routeParams = { domain: 'a.com' }
    getOrg.mockResolvedValue({ status: '1', orgs: [FULL] })
    saveOrg.mockResolvedValue({ status: '1' })
    const w = await mountPage(OrgPage, setup({ '/': 'rw' }))
    await w.find('[data-test="org-save"]').trigger('click')
    await settle()
    expect(saveOrg).toHaveBeenCalled()
    expect(listOrgs).not.toHaveBeenCalled()
    w.unmount()
  })
})
