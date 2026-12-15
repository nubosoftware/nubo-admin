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
  replace: vi.fn(),
  confirm: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  route: { params: {} as Record<string, string> },
}))
vi.mock('@/api/client', () => ({ api: { get: h.get, post: h.post, put: h.put, del: h.del } }))
vi.mock('vue-router', async () => {
  const { reactive } = await import('vue')
  h.route = reactive(h.route)
  return { useRoute: () => h.route, useRouter: () => ({ push: h.push, replace: h.replace }) }
})
vi.mock('vue-sonner', () => ({ toast: { success: h.success, error: h.error } }))
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => h.confirm }))

import GroupsPage from '@/pages/groups/GroupsPage.vue'
import GroupPage from '@/pages/groups/GroupPage.vue'
import PickProfilesDialog from '@/components/app/PickProfilesDialog.vue'
import i18n from '@/i18n'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import { usePageContextStore } from '@/stores/pageContext'
import { contextSections, expectNoPii } from '@/pages/__tests__/pageContextTestUtils'

enableAutoUnmount(afterEach)
const ok = (o: object = {}) => ({ status: '1', ...o })
const people = [
  { email: 'a@nubo0.com', firstName: 'Ann', lastName: 'Adler' },
  { email: 'b@nubo0.com', firstName: 'Bob', lastName: 'Barak' },
]
let session: ReturnType<typeof useSessionStore>

function setup(routeParams: Record<string, string> = {}, perms: Record<string, string> = { '/groups': 'rw' }) {
  const pinia = createPinia()
  setActivePinia(pinia)
  session = useSessionStore()
  session.isAuthenticated = true
  session.permissions = perms
  session.productName = 'Nubo'
  h.route.params = routeParams
  return pinia
}
const mountPage = (comp: object, pinia: ReturnType<typeof createPinia>) =>
  mount(comp, { attachTo: document.body, global: { plugins: [pinia, i18n] } })
const body = (sel: string) => document.querySelector<HTMLElement>(`[data-test="${sel}"]`)
const bodyAll = (sel: string) => [...document.querySelectorAll<HTMLElement>(`[data-test="${sel}"]`)]

beforeEach(() => {
  for (const f of [h.get, h.post, h.put, h.del, h.push, h.replace, h.confirm, h.success, h.error]) f.mockReset()
  document.body.innerHTML = ''
  h.route.params = {}
})

describe('GroupsPage', () => {
  const groups = [
    { groupName: 'All', adDomain: '' },
    { groupName: 'Sales', adDomain: '' },
    { groupName: 'Sales/EU', adDomain: 'corp.local' },
  ]
  beforeEach(() => h.get.mockResolvedValue(ok({ groups })))

  it('labels group types and hides delete for All', async () => {
    const w = mountPage(GroupsPage, setup())
    await flushPromises()
    const rows = w.findAll('[data-test="groups-table-row"]')
    expect(rows.map((r) => r.findAll('td')[1]!.text())).toEqual(['Automatic', 'Manual', 'Active Directory'])
    expect(w.findAll('[data-test="groups-delete"]')).toHaveLength(2)
    expect(rows[0]!.find('[data-test="groups-delete"]').exists()).toBe(false)
    expect(useUiStore().breadcrumbs.map((b) => b.title)).toEqual(['Nubo', 'Groups'])
    w.unmount()
  })

  it('without /groups w there is no New Group and no delete', async () => {
    const w = mountPage(GroupsPage, setup({}, { '/groups': 'r' }))
    await flushPromises()
    expect(w.find('[data-test="groups-new"]').exists()).toBe(false)
    expect(w.find('[data-test="groups-delete"]').exists()).toBe(false)
    w.unmount()
  })

  it('new group button routes to /Group/', async () => {
    const w = mountPage(GroupsPage, setup())
    await flushPromises()
    await w.find('[data-test="groups-new"]').trigger('click')
    expect(h.push).toHaveBeenCalledWith('/Group/')
    w.unmount()
  })

  it('encodes group names', async () => {
    const w = mountPage(GroupsPage, setup())
    await flushPromises()
    await w.findAll('[data-test="groups-table-row"]')[2]!.trigger('click')
    expect(h.push).toHaveBeenCalledWith('/Group/Sales%2FEU/corp.local')
    await w.findAll('[data-test="groups-table-row"]')[1]!.trigger('click')
    expect(h.push).toHaveBeenLastCalledWith('/Group/Sales')
    h.confirm.mockResolvedValue(true)
    h.del.mockResolvedValue(ok())
    await w.findAll('[data-test="groups-delete"]')[1]!.trigger('click')
    await flushPromises()
    expect(h.del).toHaveBeenCalledWith('api/groups/Sales%2FEU%23corp.local')
    expect(h.success).toHaveBeenCalledWith('Group removed', expect.anything())
    expect(h.get).toHaveBeenCalledTimes(2)
    w.unmount()
  })

  it('delete not confirmed or failing', async () => {
    const w = mountPage(GroupsPage, setup())
    await flushPromises()
    h.confirm.mockResolvedValue(false)
    await w.findAll('[data-test="groups-delete"]')[0]!.trigger('click')
    await flushPromises()
    expect(h.del).not.toHaveBeenCalled()
    h.confirm.mockResolvedValue(true)
    h.del.mockResolvedValue({ status: '0' })
    await w.findAll('[data-test="groups-delete"]')[0]!.trigger('click')
    await flushPromises()
    expect(h.error).toHaveBeenCalledWith('Error', expect.anything())
    w.unmount()
  })

  it('GAP-A21: delete failing with HTTP 403 or 500 toasts Error, no network error toast', async () => {
    const w = mountPage(GroupsPage, setup())
    await flushPromises()
    h.confirm.mockResolvedValue(true)
    for (const status of [403, 500]) {
      h.error.mockReset()
      h.del.mockRejectedValue(new AxiosError('x', String(status), undefined, undefined, { status } as never))
      await w.findAll('[data-test="groups-delete"]')[0]!.trigger('click')
      await flushPromises()
      expect(h.error).toHaveBeenCalledWith('Error', expect.anything())
    }
    h.error.mockReset()
    h.del.mockRejectedValue(new AxiosError('Network Error'))
    await w.findAll('[data-test="groups-delete"]')[0]!.trigger('click')
    await flushPromises()
    expect(h.error).not.toHaveBeenCalled()
    w.unmount()
  })

  it('search matches raw name/domain', async () => {
    const w = mountPage(GroupsPage, setup())
    await flushPromises()
    await w.find('[data-test="groups-search"]').setValue('corp')
    await new Promise((r) => setTimeout(r, 350))
    await flushPromises()
    expect(w.findAll('[data-test="groups-table-row"]')).toHaveLength(1)
    w.unmount()
  })

  it('non-1 status goes to /Login', async () => {
    h.get.mockResolvedValue({ status: '0' })
    const w = mountPage(GroupsPage, setup())
    await flushPromises()
    expect(h.push).toHaveBeenCalledWith('/Login')
    w.unmount()
  })
})

describe('GroupPage', () => {
  beforeEach(() => {
    h.get.mockImplementation(async (url: string) => {
      if (url === 'api/groups') return ok({ groups: [{ groupName: 'Taken', adDomain: '' }] })
      return ok({ profiles: [people[0]] })
    })
    h.post.mockImplementation(async (url: string) => {
      if (url === 'api/profiles') return ok({ profiles: people, totalItems: 2 })
      return ok()
    })
  })

  it('new group never calls members GET; name rules', async () => {
    const w = mountPage(GroupPage, setup())
    await flushPromises()
    expect(h.get.mock.calls.map((c) => c[0])).toEqual(['api/groups'])
    expect((w.find('[data-test="group-add-profiles"]').element as HTMLButtonElement).disabled).toBe(true)
    await w.find('[data-test="group-name"]').setValue('Taken')
    expect(w.text()).toContain('Group name already exists')
    expect((w.find('[data-test="group-add-profiles"]').element as HTMLButtonElement).disabled).toBe(true)
    await w.find('[data-test="group-name"]').setValue('')
    expect(w.text()).toContain('Enter group name')
    await w.find('[data-test="group-name"]').setValue('Fresh')
    expect((w.find('[data-test="group-add-profiles"]').element as HTMLButtonElement).disabled).toBe(false)
    w.unmount()
  })

  it('dialog disables rows already in the group, no select-all', async () => {
    const w = mountPage(GroupPage, setup({ groupName: 'Sales' }))
    await flushPromises()
    await w.find('[data-test="group-add-profiles"]').trigger('click')
    await flushPromises()
    expect(h.post).toHaveBeenCalledWith('api/profiles', expect.objectContaining({ offset: 0 }))
    expect(h.post.mock.calls[0]![1]).not.toHaveProperty('adminFilter')
    expect(body('addprofiles-table-select-all')).toBeNull()
    const boxes = bodyAll('addprofiles-table-select')
    expect(boxes).toHaveLength(2)
    expect(boxes[0]!.hasAttribute('disabled')).toBe(true)
    expect(boxes[1]!.hasAttribute('disabled')).toBe(false)
    w.unmount()
  })

  it('assign on a new group: PUT, then replace route, toast, breadcrumbs', async () => {
    h.put.mockResolvedValue(ok())
    const w = mountPage(GroupPage, setup())
    await flushPromises()
    await w.find('[data-test="group-name"]').setValue('Sales/EU')
    await w.find('[data-test="group-add-profiles"]').trigger('click')
    await flushPromises()
    bodyAll('addprofiles-table-select')[1]!.click()
    await flushPromises()
    body('addprofiles-assign')!.click()
    await flushPromises()
    expect(h.put).toHaveBeenCalledWith('api/groups/Sales%2FEU/', { email: ['b@nubo0.com'] })
    expect(h.replace).toHaveBeenCalledWith('/Group/Sales%2FEU')
    expect(h.success).toHaveBeenCalledWith('Group Added', expect.anything())
    expect(useUiStore().breadcrumbs.map((b) => b.title)).toEqual(['Nubo', 'Groups', 'Sales/EU'])
    w.unmount()
  })

  it('assign on an existing group: addProfiles POST then reload; error toast', async () => {
    const w = mountPage(GroupPage, setup({ groupName: 'Sales', adDomain: 'corp.local' }))
    await flushPromises()
    expect(h.get).toHaveBeenCalledWith('api/groups/Sales%23corp.local')
    await w.find('[data-test="group-add-profiles"]').trigger('click')
    await flushPromises()
    bodyAll('addprofiles-table-select')[1]!.click()
    await flushPromises()
    body('addprofiles-assign')!.click()
    await flushPromises()
    expect(h.post).toHaveBeenCalledWith('api/groups/Sales%23corp.local/addProfiles', { email: ['b@nubo0.com'] })
    expect(h.success).toHaveBeenCalledWith('Profiles Added', expect.anything())
    h.post.mockImplementation(async (url: string) =>
      url === 'api/profiles' ? ok({ profiles: people, totalItems: 2 }) : { status: '0', message: 'boom' })
    await w.find('[data-test="group-add-profiles"]').trigger('click')
    await flushPromises()
    bodyAll('addprofiles-table-select')[1]!.click()
    await flushPromises()
    body('addprofiles-assign')!.click()
    await flushPromises()
    expect(h.error).toHaveBeenCalledWith('Error - boom', expect.anything())
    // GAP-A24: empty or object messages give plain "Error", never "Error - " / "[object Object]"
    for (const message of [undefined, '', { name: 'x' }]) {
      h.error.mockReset()
      h.post.mockImplementation(async (url: string) =>
        url === 'api/profiles' ? ok({ profiles: people, totalItems: 2 }) : { status: '0', message })
      // the dialog stays open with the selection after a failed assign
      body('addprofiles-assign')!.click()
      await flushPromises()
      expect(h.error).toHaveBeenCalledWith('Error', expect.anything())
    }
    w.unmount()
  })

  it('All is read-only', async () => {
    const w = mountPage(GroupPage, setup({ groupName: 'All' }))
    await flushPromises()
    expect((w.find('[data-test="group-add-profiles"]').element as HTMLButtonElement).disabled).toBe(true)
    expect((w.find('[data-test="group-remove-selected"]').element as HTMLButtonElement).disabled).toBe(true)
    w.unmount()
  })

  it('remove selected: confirm, GET removeProfiles, reload, no toast', async () => {
    h.confirm.mockResolvedValue(true)
    const w = mountPage(GroupPage, setup({ groupName: 'Sales' }))
    await flushPromises()
    expect((w.find('[data-test="group-remove-selected"]').element as HTMLButtonElement).disabled).toBe(true)
    await w.find('[data-test="group-members-select"]').trigger('click')
    await flushPromises()
    await w.find('[data-test="group-remove-selected"]').trigger('click')
    await flushPromises()
    const rm = h.get.mock.calls.find((c) => String(c[0]) === 'api/groups/Sales/removeProfiles')!
    expect(rm[1].params.getAll('email')).toEqual(['a@nubo0.com'])
    expect(h.success).not.toHaveBeenCalled()
    expect(h.get.mock.calls.filter((c) => c[0] === 'api/groups/Sales')).toHaveLength(2)
    w.unmount()
  })

  it('remove failing with HTTP 403 toasts Error', async () => {
    h.confirm.mockResolvedValue(true)
    const w = mountPage(GroupPage, setup({ groupName: 'Sales' }))
    await flushPromises()
    h.get.mockImplementation(async (url: string) => {
      if (url.endsWith('/removeProfiles')) throw new AxiosError('forbidden', '403', undefined, undefined, { status: 403 } as never)
      return ok({ profiles: [people[0]] })
    })
    await w.find('[data-test="group-members-select"]').trigger('click')
    await flushPromises()
    await w.find('[data-test="group-remove-selected"]').trigger('click')
    await flushPromises()
    expect(h.error).toHaveBeenCalledWith('Error', expect.anything())
    w.unmount()
  })

  it('remove sends repeated email params and encodes the AD group', async () => {
    h.confirm.mockResolvedValue(true)
    h.get.mockImplementation(async (url: string) =>
      url === 'api/groups' ? ok({ groups: [] }) : ok({ profiles: people }))
    const w = mountPage(GroupPage, setup({ groupName: 'Sales/EU', adDomain: 'corp.local' }))
    await flushPromises()
    for (const b of w.findAll('[data-test="group-members-select"]')) await b.trigger('click')
    await flushPromises()
    await w.find('[data-test="group-remove-selected"]').trigger('click')
    await flushPromises()
    const rm = h.get.mock.calls.find((c) => String(c[0]).endsWith('/removeProfiles'))!
    expect(rm[0]).toBe('api/groups/Sales%2FEU%23corp.local/removeProfiles')
    expect(rm[1].params.toString()).toBe('email=a%40nubo0.com&email=b%40nubo0.com')
    w.unmount()
  })

  it('a stale members response does not overwrite the new group', async () => {
    const pendingA: ((v: unknown) => void)[] = []
    h.get.mockImplementation((url: string) =>
      url === 'api/groups/a'
        ? new Promise((r) => { pendingA.push(r) })
        : Promise.resolve(ok({ profiles: [people[1]] })))
    const w = mountPage(GroupPage, setup({ groupName: 'a' }))
    await flushPromises()
    expect(h.get.mock.calls.filter((c) => c[0] === 'api/groups/a')).toHaveLength(1)
    h.route.params = { groupName: 'b' }
    await flushPromises()
    pendingA[0]!(ok({ profiles: [people[0]] }))
    await flushPromises()
    expect(w.findAll('[data-test="group-members-row"]').map((r) => r.text())).toEqual([expect.stringContaining('b@nubo0.com')])
    w.unmount()
  })

  it('member row click goes to the encoded profile', async () => {
    const w = mountPage(GroupPage, setup({ groupName: 'Sales' }))
    await flushPromises()
    await w.find('[data-test="group-members-row"]').trigger('click')
    expect(h.push).toHaveBeenCalledWith('/Profile/a%40nubo0.com')
    w.unmount()
  })

  it('same-route param change reloads and re-sets breadcrumbs', async () => {
    const w = mountPage(GroupPage, setup({ groupName: 'a' }))
    await flushPromises()
    expect(useUiStore().breadcrumbs.at(-1)!.title).toBe('a')
    h.route.params = { groupName: 'b' }
    await flushPromises()
    expect(useUiStore().breadcrumbs.at(-1)!.title).toBe('b')
    expect(h.get).toHaveBeenCalledWith('api/groups/b')
    w.unmount()
  })
})

describe('PickProfilesDialog', () => {
  beforeEach(() => h.post.mockResolvedValue(ok({ profiles: people, totalItems: 2 })))
  const props = { open: true, title: 'Add Administrators', exclude: new Set<string>(), confirmLabel: 'Go' }

  it('passes adminFilter and shows title', async () => {
    const pinia = setup()
    const w = mount(PickProfilesDialog, { props: { ...props, adminFilter: 'N' as const }, attachTo: document.body, global: { plugins: [pinia, i18n] } })
    await flushPromises()
    expect(h.post).toHaveBeenCalledWith('api/profiles', expect.objectContaining({ adminFilter: 'N' }))
    expect(document.body.textContent).toContain('Add Administrators')
    w.unmount()
  })

  it('sends one request per open', async () => {
    const pinia = setup()
    const w = mount(PickProfilesDialog, { props: { ...props, open: false }, attachTo: document.body, global: { plugins: [pinia, i18n] } })
    await flushPromises()
    expect(h.post).toHaveBeenCalledTimes(0)
    await w.setProps({ open: true })
    await flushPromises()
    expect(h.post).toHaveBeenCalledTimes(1)
    await w.setProps({ open: false })
    await w.setProps({ open: true })
    await flushPromises()
    expect(h.post).toHaveBeenCalledTimes(2)
    w.unmount()
    h.post.mockClear()
    const w2 = mount(PickProfilesDialog, { props, attachTo: document.body, global: { plugins: [pinia, i18n] } })
    await flushPromises()
    expect(h.post).toHaveBeenCalledTimes(1)
    w2.unmount()
  })

  it('navigate mode emits navigate on row click and has no checkboxes or confirm', async () => {
    const pinia = setup()
    const w = mount(PickProfilesDialog, { props: { ...props, mode: 'navigate' as const }, attachTo: document.body, global: { plugins: [pinia, i18n] } })
    await flushPromises()
    expect(bodyAll('addprofiles-table-select')).toHaveLength(0)
    expect(body('addprofiles-assign')).toBeNull()
    bodyAll('addprofiles-table-row')[1]!.click()
    expect(w.emitted('navigate')![0]).toEqual(['b@nubo0.com'])
    w.unmount()
  })

  it('confirm emits the selected emails', async () => {
    const pinia = setup()
    const w = mount(PickProfilesDialog, { props, attachTo: document.body, global: { plugins: [pinia, i18n] } })
    await flushPromises()
    expect(body('addprofiles-assign')!.hasAttribute('disabled')).toBe(true)
    bodyAll('addprofiles-table-select')[0]!.click()
    await flushPromises()
    body('addprofiles-assign')!.click()
    expect(w.emitted('confirm')![0]).toEqual([['a@nubo0.com']])
    w.unmount()
  })
})

describe('Groups chat context', () => {
  it('GroupsPage: counts, groups and search; unregistered on unmount', async () => {
    h.get.mockResolvedValue(ok({ groups: [
      { groupName: 'All', adDomain: '' },
      { groupName: 'Sales', adDomain: '' },
      { groupName: 'Sales/EU', adDomain: 'corp.local' },
    ] }))
    const w = mountPage(GroupsPage, setup())
    await flushPromises()
    await w.find('[data-test="groups-search"]').setValue('corp')
    await new Promise((r) => setTimeout(r, 350))
    const sec = contextSections(h.route).page
    expect(sec.view).toBe('list')
    expect(sec.summary).toEqual({ count: 3, adGroups: 1, manualGroups: 2, canCreate: true, canDelete: true })
    expect(sec.items.sample[2]).toEqual({ name: 'Sales/EU', adDomain: 'corp.local', type: 'Active Directory' })
    expect(sec.filters).toEqual({ search: 'corp' })
    expectNoPii(sec)
    w.unmount()
    expect(usePageContextStore().size()).toBe(0)
  })

  it('GroupPage: group, members, selection; dialog section only while the picker is open', async () => {
    h.get.mockResolvedValue(ok({ profiles: people }))
    h.post.mockResolvedValue(ok({ profiles: people, totalItems: 2 }))
    const w = mountPage(GroupPage, setup({ groupName: 'Sales' }))
    await flushPromises()
    let secs = contextSections(h.route)
    expect(secs.page.view).toBe('details')
    expect(secs.page.summary).toEqual({ groupName: 'Sales', adDomain: null, type: 'Manual', isReadOnly: false, memberCount: 2, canModify: true })
    expect(secs.page.items.sample).toEqual(people)
    expect(secs.dialog).toBeUndefined()
    await w.find('[data-test="group-add-profiles"]').trigger('click')
    await flushPromises()
    secs = contextSections(h.route)
    expect(secs.dialog).toEqual({ view: 'addProfiles', summary: { groupName: 'Sales', isNewGroup: false, existingMembers: 2, saving: false } })
    expectNoPii(secs)
    w.unmount()
    expect(usePageContextStore().size()).toBe(0)
  })

  it('GroupPage new: view new', async () => {
    h.get.mockResolvedValue(ok({ groups: [] }))
    const w = mountPage(GroupPage, setup())
    await flushPromises()
    expect(contextSections(h.route).page.view).toBe('new')
    w.unmount()
  })
})
