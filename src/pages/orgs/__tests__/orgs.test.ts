import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError } from 'axios'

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
import { reactive } from 'vue'
const route = reactive({ params: {} as Record<string, string> })
let routeParams: Record<string, string> = {}
vi.mock('vue-router', () => ({
  useRouter: () => ({ push, replace }),
  useRoute: () => {
    route.params = routeParams
    return route
  },
}))
const toastSuccess = vi.fn()
const toastError = vi.fn()
const toastOpts: unknown[] = []
vi.mock('vue-sonner', () => ({
  toast: Object.assign((m: string) => toastSuccess(m), {
    success: (m: string, o?: unknown) => (toastOpts.push(o), toastSuccess(m)),
    error: (m: string, o?: unknown) => (toastOpts.push(o), toastError(m)),
  }),
}))
const confirm = vi.fn()
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => confirm }))

import OrgsPage from '@/pages/orgs/OrgsPage.vue'
import OrgPage from '@/pages/orgs/OrgPage.vue'
import i18n from '@/i18n'
import { useSessionStore } from '@/stores/session'
import { usePageContextStore } from '@/stores/pageContext'
import { contextSections, expectNoPii } from '@/pages/__tests__/pageContextTestUtils'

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
const mountPage = async (C: unknown, pinia: ReturnType<typeof createPinia>) => {
  const w = mount(C as never, { attachTo: document.body, global: { plugins: [pinia, i18n] } })
  await flushPromises()
  return w
}

beforeEach(() => {
  for (const f of [listOrgs, getOrg, saveOrg, deleteOrg, push, replace, toastSuccess, toastError, confirm]) f.mockReset()
  document.body.innerHTML = ''
  toastOpts.length = 0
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
    w.unmount()
  })

  it('edit encodes the domain in the route', async () => {
    listOrgs.mockResolvedValue({ status: '1', orgs: [{ maindomain: 'a b.com', orgname: 'Sp' }] })
    const w = await mountPage(OrgsPage, setup({ '@/': 'rw' }))
    await w.find('[data-test="orgs-edit"]').trigger('click')
    expect(push).toHaveBeenCalledWith(`/Org/${encodeURIComponent('a b.com')}`)
    expect(push).toHaveBeenCalledWith('/Org/a%20b.com')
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
    await vi.waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Saved'))
    expect(saveOrg).toHaveBeenCalledWith('a.com', { ...FULL, orgname: 'Alpha2' })
    expect(listOrgs).toHaveBeenCalledTimes(1) // site admin update refreshes the switcher
    w.unmount()
  })

  it('save error (status != 1) toasts "Error" and does not refresh', async () => {
    routeParams = { domain: 'a.com' }
    getOrg.mockResolvedValue({ status: '1', orgs: [FULL] })
    saveOrg.mockResolvedValue({ status: '0' })
    const w = await mountPage(OrgPage, setup({ '@/': 'rw' }))
    await w.find('[data-test="org-save"]').trigger('click')
    await vi.waitFor(() => expect(toastError).toHaveBeenCalledWith('Error'))
    expect(listOrgs).not.toHaveBeenCalled()
    w.unmount()
  })

  it('create: toast, route replace, orgs refreshed into session', async () => {
    saveOrg.mockResolvedValue({ status: '1' })
    const pinia = setup({ '@/': 'rw' })
    const w = await mountPage(OrgPage, pinia)
    expect((w.find('[data-test="org-domain"]').element as HTMLInputElement).readOnly).toBe(false)
    await w.find('[data-test="org-save"]').trigger('click')
    await vi.waitFor(() => expect(w.find('[data-test="org-domain-error"]').text()).toContain('Field is required'))
    expect(saveOrg).not.toHaveBeenCalled() // domain required
    await w.find('[data-test="org-domain"]').setValue('new.com')
    await w.find('[data-test="org-name"]').setValue('New')
    getOrg.mockResolvedValue({ status: '1', orgs: [{ maindomain: 'new.com', orgname: 'New' }] })
    await w.find('[data-test="org-save"]').trigger('click')
    await vi.waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Domain added'))
    expect(saveOrg.mock.calls[0]![0]).toBe('new.com')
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
    await vi.waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Saved'))
    expect(listOrgs).not.toHaveBeenCalled()
    w.unmount()
  })

  it('toasts last 2 s', async () => {
    routeParams = { domain: 'a.com' }
    getOrg.mockResolvedValue({ status: '1', orgs: [FULL] })
    saveOrg.mockResolvedValue({ status: '1' })
    const w = await mountPage(OrgPage, setup({ '/': 'rw' }))
    await w.find('[data-test="org-save"]').trigger('click')
    await vi.waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Saved'))
    expect(toastOpts).toEqual([{ duration: 2000 }])
    w.unmount()
  })

  it('save failing with HTTP 403/500 toasts "Error"', async () => {
    routeParams = { domain: 'a.com' }
    getOrg.mockResolvedValue({ status: '1', orgs: [FULL] })
    saveOrg.mockRejectedValue(new AxiosError('forbidden', '403', undefined, undefined, { status: 403 } as never))
    const w = await mountPage(OrgPage, setup({ '/': 'rw' }))
    await w.find('[data-test="org-save"]').trigger('click')
    await vi.waitFor(() => expect(toastError).toHaveBeenCalledWith('Error'))
    w.unmount()
  })

  it('a failed load keeps Save disabled and never posts', async () => {
    routeParams = { domain: 'a.com' }
    getOrg.mockResolvedValue({ status: '0' })
    const w = await mountPage(OrgPage, setup({ '@/': 'rw' }))
    const save = w.find('[data-test="org-save"]')
    expect((save.element as HTMLButtonElement).disabled).toBe(true)
    await save.trigger('click')
    await flushPromises()
    expect(saveOrg).not.toHaveBeenCalled()
    w.unmount()
  })

  it('a rejected load keeps Save disabled', async () => {
    routeParams = { domain: 'a.com' }
    getOrg.mockRejectedValue(new Error('boom'))
    const w = await mountPage(OrgPage, setup({ '@/': 'rw' }))
    expect((w.find('[data-test="org-save"]').element as HTMLButtonElement).disabled).toBe(true)
    w.unmount()
  })

  it('a -> b with a late reply for a: the form and the saved body are b\'s', async () => {
    routeParams = { domain: 'a.com' }
    let resolveA: (v: unknown) => void = () => {}
    getOrg.mockImplementationOnce(() => new Promise((r) => (resolveA = r)))
    const B = { maindomain: 'b.com', orgname: 'Beta', inviteurl: 'ub', watermark: 'wb', recordingall: 0 }
    getOrg.mockResolvedValueOnce({ status: '1', orgs: [B] })
    saveOrg.mockResolvedValue({ status: '1' })
    const w = await mountPage(OrgPage, setup({ '/': 'rw' }))
    route.params = { domain: 'b.com' }
    await flushPromises()
    resolveA({ status: '1', orgs: [FULL] })
    await flushPromises()
    expect((w.find('[data-test="org-name"]').element as HTMLInputElement).value).toBe('Beta')
    getOrg.mockResolvedValue({ status: '1', orgs: [B] })
    await w.find('[data-test="org-save"]').trigger('click')
    await vi.waitFor(() => expect(saveOrg).toHaveBeenCalled())
    expect(saveOrg).toHaveBeenCalledWith('b.com', B)
    w.unmount()
  })

  it('a -> b where b fails: Save disabled, a\'s values cleared', async () => {
    routeParams = { domain: 'a.com' }
    getOrg.mockResolvedValueOnce({ status: '1', orgs: [FULL] })
    getOrg.mockResolvedValueOnce({ status: '0' })
    const w = await mountPage(OrgPage, setup({ '/': 'rw' }))
    expect((w.find('[data-test="org-save"]').element as HTMLButtonElement).disabled).toBe(false)
    route.params = { domain: 'b.com' }
    await flushPromises()
    expect((w.find('[data-test="org-name"]').element as HTMLInputElement).value).toBe('')
    expect((w.find('[data-test="org-save"]').element as HTMLButtonElement).disabled).toBe(true)
    w.unmount()
  })
})

describe('Orgs chat context', () => {
  it('domain and name only; unregistered on unmount', async () => {
    listOrgs.mockResolvedValue({ status: '1', orgs: ROWS.map((r) => ({ ...r, inviteurl: 'https://x/invite', watermark: 'wm', recordingall: 1 })) })
    const w = await mountPage(OrgsPage, setup({ '@/': 'rw' }))
    const sec = contextSections(route).page
    expect(sec).toEqual({
      view: 'list',
      summary: { count: 2, currentDomain: 'a.com' },
      items: { kind: 'org', total: 2, sample: [{ domain: 'a.com', name: 'Alpha' }, { domain: 'b.com', name: 'Beta' }] },
    })
    expectNoPii(sec, ['invite', 'wm'])
    w.unmount()
    expect(usePageContextStore().size()).toBe(0)
  })
})
