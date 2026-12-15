import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError, AxiosHeaders } from 'axios'

const h = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
  getBlob: vi.fn(),
  downloadBlob: vi.fn(),
}))
vi.mock('@/api/client', () => ({
  api: {
    get: (...a: unknown[]) => h.get(...a),
    post: (...a: unknown[]) => h.post(...a),
    put: (...a: unknown[]) => h.put(...a),
    del: (...a: unknown[]) => h.del(...a),
    getBlob: (...a: unknown[]) => h.getBlob(...a),
  },
}))
vi.mock('@/lib/download', () => ({ downloadBlob: (...a: unknown[]) => h.downloadBlob(...a) }))
vi.mock('vue-sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

import EntraPage from '@/pages/entra/EntraPage.vue'
import i18n from '@/i18n'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import { toast } from 'vue-sonner'

const MAIN = 'nubo0.com'
const G1 = '33333333-3333-3333-3333-333333333333'
const G2 = '44444444-4444-4444-4444-444444444444'

const publicView = {
  tenantId: '11111111-1111-1111-1111-111111111111',
  clientId: '22222222-2222-2222-2222-222222222222',
  hasSecret: true,
  selectedGroups: ['g-1'],
  allowedDomains: [] as string[],
  deltaSync: false,
  nestedGroups: true,
  syncAllUsers: false,
  lastSyncTime: null as string | null,
  lastFullSyncTime: null as string | null,
  lastSyncMode: null as string | null,
  lastSyncStatus: null as string | null,
  lastSyncMessage: null as string | null,
}
const signinView = {
  status: 1, enabled: false, adminEnabled: false, adminLoginConfigured: true, tenantIds: [] as string[],
  suggestedTenantId: null as string | null, clientIdConfigured: true, adminConsentClientId: null as string | null,
}
const ssoView = {
  status: 1, enabled: false, crlUrl: 'http://mgmt.nubo0.com/entra/crl/nubo0.com.crl', caAvailable: true,
  counts: { active: 3, revoked: 1 }, missingApps: [] as string[],
}

interface Opts {
  config?: Record<string, unknown> | null
  canEditDomains?: boolean
  groupsInfo?: unknown[]
  mainGet?: () => Promise<unknown>
  signin?: Partial<typeof signinView> | (() => Promise<unknown>)
  sso?: Partial<typeof ssoView> | (() => Promise<unknown>)
  groups?: (search: string) => Promise<unknown>
  edition?: string
}

const httpErr = (status: number, data: unknown = 'boom') =>
  new AxiosError(`Request failed with status code ${status}`, 'ERR_BAD_RESPONSE', undefined, undefined, {
    status, data, statusText: '', headers: {}, config: { headers: new AxiosHeaders() },
  })

let w: VueWrapper
async function mountPage(o: Opts = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.edition = o.edition ?? 'enterprise'
  s.mainDomain = MAIN
  s.productName = 'Nubo'
  s.permissions = { '/': 'rw' }
  const config = o.config === undefined ? publicView : o.config
  h.get.mockImplementation(async (url: string) => {
    if (url === 'api/entra') {
      if (o.mainGet) return o.mainGet()
      return { status: 1, config, selectedGroupsInfo: o.groupsInfo ?? [], canEditDomains: o.canEditDomains ?? false }
    }
    if (url.startsWith('api/entra/groups?search=')) {
      const q = decodeURIComponent(url.slice('api/entra/groups?search='.length))
      return o.groups ? o.groups(q) : { status: 1, groups: [{ id: 'g-1', displayName: 'Engineering' }] }
    }
    if (url === 'api/entra/signin') return typeof o.signin === 'function' ? o.signin() : { ...signinView, ...(o.signin ?? {}) }
    if (url === 'api/entra/sso') return typeof o.sso === 'function' ? o.sso() : { ...ssoView, ...(o.sso ?? {}) }
    throw new Error(url)
  })
  h.put.mockImplementation(async (url: string, body: Record<string, unknown>) => {
    if (url === 'api/entra') return { status: 1, config: { ...(config ?? publicView), ...body }, selectedGroupsInfo: o.groupsInfo ?? [] }
    if (url === 'api/entra/domains') return { status: 1, config: { allowedDomains: body.domains } }
    if (url === 'api/entra/signin') return { status: 1 }
    if (url === 'api/entra/sso') return { ...ssoView, ...(typeof o.sso === 'object' ? o.sso : {}), enabled: body.enabled }
    throw new Error(url)
  })
  w = mount(EntraPage, { attachTo: document.body, global: { plugins: [pinia, i18n] } })
  await flushPromises()
  return w
}

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.body.querySelector<T>(`[data-test="${id}"]`)
const all = (id: string) => [...document.body.querySelectorAll<HTMLElement>(`[data-test="${id}"]`)]
const click = async (id: string) => {
  const e = el(id)
  if (!e) throw new Error(`missing ${id}`)
  e.click()
  await flushPromises()
}
const fill = async (id: string, v: string) => {
  const e = el<HTMLInputElement>(id)!
  e.value = v
  e.dispatchEvent(new Event('input'))
  await flushPromises()
}
const checked = (id: string) => el(id)!.getAttribute('aria-checked') === 'true'
const disabled = (id: string) => (el(id) as HTMLButtonElement | HTMLInputElement).disabled
const puts = (url: string) => h.put.mock.calls.filter((c) => c[0] === url)

beforeEach(() => {
  document.body.innerHTML = ''
  for (const m of Object.values(h)) m.mockReset()
  vi.mocked(toast.success).mockReset()
  vi.mocked(toast.error).mockReset()
})
afterEach(() => {
  w?.unmount()
  vi.useRealTimers()
})

describe('Entra page: gate and layout', () => {
  it('non-enterprise: edition EmptyState and no API call at all', async () => {
    await mountPage({ edition: 'mobile' })
    expect(el('entra-gate-edition')).not.toBeNull()
    expect(h.get).not.toHaveBeenCalled()
    expect(h.put).not.toHaveBeenCalled()
    expect(h.post).not.toHaveBeenCalled()
    expect(el('entra-sync-card')).toBeNull()
  })

  it('HTTP 404 on the main GET (expired licence): module-missing state, no error toast', async () => {
    await mountPage({ mainGet: () => Promise.reject(httpErr(404)) })
    expect(el('entra-gate-missing')).not.toBeNull()
    expect(el('entra-signin-card')).toBeNull()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('HTTP 403 on the main GET: permission state', async () => {
    await mountPage({ mainGet: () => Promise.reject(httpErr(403)) })
    expect(el('entra-gate-forbidden')).not.toBeNull()
  })

  it('breadcrumbs, three cards, loads all three endpoints', async () => {
    await mountPage()
    expect(useUiStore().breadcrumbs).toEqual([{ title: 'Nubo', to: '/' }, { title: 'Microsoft Entra ID', to: '/Entra' }])
    expect(el('entra-sync-card')).not.toBeNull()
    expect(el('entra-signin-card')).not.toBeNull()
    expect(el('entra-sso-card')).not.toBeNull()
    expect(h.get.mock.calls.map((c) => c[0]).sort()).toEqual(['api/entra', 'api/entra/signin', 'api/entra/sso'])
  })

  it('breadcrumbs follow a product name change', async () => {
    await mountPage()
    useSessionStore().productName = 'Acme'
    await flushPromises()
    expect(useUiStore().breadcrumbs).toEqual([{ title: 'Acme', to: '/' }, { title: 'Microsoft Entra ID', to: '/Entra' }])
  })

  it('sign-in and SSO cards render despite a main load error (500)', async () => {
    await mountPage({ mainGet: () => Promise.reject(httpErr(500)) })
    expect(el('entra-load-error')!.textContent).toContain('Error')
    expect(el('entra-signin-card')).not.toBeNull()
    expect(el('entra-sso-enabled')).not.toBeNull()
  })
})

describe('Entra page: directory sync', () => {
  it('shows the config, permissions, and keeps delta / nested exclusive', async () => {
    await mountPage()
    expect(el<HTMLInputElement>('entra-tenant')!.value).toBe(publicView.tenantId)
    expect(el<HTMLInputElement>('entra-client')!.value).toBe(publicView.clientId)
    expect(el<HTMLInputElement>('entra-secret')!.value).toBe('')
    expect(el<HTMLInputElement>('entra-secret')!.placeholder).toBe('Saved - leave empty to keep')
    expect(el<HTMLInputElement>('entra-secret')!.getAttribute('autocomplete')).toBe('new-password')
    expect(el('entra-permissions')!.textContent).toContain('GroupMember.Read.All')
    expect(el('entra-permissions')!.textContent).toContain('User.Read.All')
    expect(checked('entra-nested')).toBe(true)
    expect(checked('entra-delta')).toBe(false)
    await click('entra-delta')
    expect(checked('entra-delta')).toBe(true)
    expect(checked('entra-nested')).toBe(false)
    await click('entra-nested')
    expect(checked('entra-nested')).toBe(true)
    expect(checked('entra-delta')).toBe(false)
    expect(el('entra-new-domain')).toBeNull()
    expect(el('entra-domains-readonly')!.textContent).toContain('Only a super administrator can change the email domains.')
    expect(el('entra-domains')!.textContent).toContain(`${MAIN} (organization domain)`)
  })

  it('save without a secret omits clientSecret; a typed secret is sent; Saved toast', async () => {
    await mountPage()
    await click('entra-save')
    expect(puts('api/entra')).toHaveLength(1)
    const first = puts('api/entra')[0]![1]
    expect(first).toEqual({
      tenantId: publicView.tenantId, clientId: publicView.clientId, selectedGroups: ['g-1'],
      deltaSync: false, nestedGroups: true, syncAllUsers: false,
    })
    expect(toast.success).toHaveBeenCalledWith('Saved', { duration: 2000 })
    await fill('entra-secret', 'new-secret-value')
    await click('entra-save')
    expect(puts('api/entra')[1]![1].clientSecret).toBe('new-secret-value')
    // cleared after a save
    expect(el<HTMLInputElement>('entra-secret')!.value).toBe('')
  })

  it('trims tenant and client ids', async () => {
    await mountPage()
    await fill('entra-tenant', `  ${G1}  `)
    await click('entra-save')
    expect(puts('api/entra')[0]![1].tenantId).toBe(G1)
  })

  it('not configured: secret required, Save disabled until filled; group picker disabled with hint', async () => {
    await mountPage({ config: null })
    expect(disabled('entra-save')).toBe(true)
    expect(disabled('entra-group-search')).toBe(true)
    expect(el('entra-group-hint')!.textContent).toContain('Save the credentials first to search groups')
    expect(el('entra-last-sync')).toBeNull()
    expect(disabled('entra-sync')).toBe(true)
    expect(disabled('entra-remove')).toBe(true)
    await fill('entra-tenant', G1)
    await fill('entra-client', G2)
    expect(disabled('entra-save')).toBe(true)
    await fill('entra-secret', 's')
    expect(disabled('entra-save')).toBe(false)
  })

  it('a cleared required field shows Required after blur and disables Save', async () => {
    await mountPage()
    await fill('entra-tenant', '  ')
    el('entra-tenant')!.dispatchEvent(new Event('blur'))
    await flushPromises()
    expect(el('entra-tenant-error')!.textContent).toContain('Required')
    expect(disabled('entra-save')).toBe(true)
  })

  it('ruling §1.8-1: caption under Save; cron-failure status 0 shows the message and reloads the config', async () => {
    await mountPage()
    expect(el('entra-save-caption')!.textContent).toContain('Saving starts a sync when groups are selected or all users are synced')
    h.put.mockResolvedValueOnce({ status: 0, message: 'Config saved, but scheduling the sync job failed' })
    const gets = () => h.get.mock.calls.filter((c) => c[0] === 'api/entra').length
    expect(gets()).toBe(1)
    await click('entra-save')
    expect(toast.error).toHaveBeenCalledWith('Config saved, but scheduling the sync job failed', { duration: 2000 })
    expect(gets()).toBe(2)
  })

  it('ruling §1.8-1: the reload after a cron failure shows what the server stored', async () => {
    await mountPage()
    await fill('entra-tenant', G1)
    await fill('entra-secret', 'typed-secret')
    h.put.mockResolvedValueOnce({ status: 0, message: 'Config saved, but scheduling the sync job failed' })
    const prev = h.get.getMockImplementation()!
    h.get.mockImplementation(async (url: string) => {
      if (url === 'api/entra') {
        return {
          status: 1, canEditDomains: false,
          config: { ...publicView, tenantId: G2, deltaSync: true, nestedGroups: false, selectedGroups: ['g-7'] },
          selectedGroupsInfo: [{ id: 'g-7', displayName: 'Stored group', memberCount: 4 }],
        }
      }
      return prev(url)
    })
    await click('entra-save')
    expect(el<HTMLInputElement>('entra-tenant')!.value).toBe(G2)
    expect(el<HTMLInputElement>('entra-secret')!.value).toBe('')
    expect(checked('entra-delta')).toBe(true)
    expect(checked('entra-nested')).toBe(false)
    expect(el('entra-selected-groups')!.textContent).toContain('Stored group (4 members)')
  })

  it('GAP-B18: any status-0 save reply shows the message and reloads, whatever the message text', async () => {
    await mountPage()
    const gets = () => h.get.mock.calls.filter((c) => c[0] === 'api/entra').length
    h.put.mockResolvedValueOnce({ status: 0, message: 'Invalid tenantId' })
    await click('entra-save')
    expect(toast.error).toHaveBeenCalledWith('Invalid tenantId', { duration: 2000 })
    expect(gets()).toBe(2)
    h.put.mockResolvedValueOnce({ status: 0, message: 'Konfiguration gespeichert, Zeitplan fehlgeschlagen' })
    await click('entra-save')
    expect(gets()).toBe(3)
    h.put.mockResolvedValueOnce({ status: 0 })
    await click('entra-save')
    expect(toast.error).toHaveBeenLastCalledWith('Error', { duration: 2000 })
    expect(gets()).toBe(4)
  })

  it('long save: progress hint while saving, Save disabled (no double submit)', async () => {
    await mountPage()
    let release!: (v: unknown) => void
    h.put.mockImplementationOnce(() => new Promise((r) => { release = r }))
    await click('entra-save')
    expect(el('entra-save-progress')!.textContent).toContain('This can take up to a minute')
    expect(disabled('entra-save')).toBe(true)
    release({ status: 1, config: publicView })
    await flushPromises()
    expect(el('entra-save-progress')).toBeNull()
  })

  it('load error: Save, Sync, Remove disabled; Enter in the form sends nothing', async () => {
    await mountPage({ mainGet: () => Promise.reject(httpErr(500)) })
    await fill('entra-tenant', G1)
    await fill('entra-client', G2)
    await fill('entra-secret', 'some-secret')
    expect(disabled('entra-save')).toBe(true)
    expect(disabled('entra-sync')).toBe(true)
    expect(disabled('entra-remove')).toBe(true)
    el('entra-secret')!.closest('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    await flushPromises()
    expect(h.put).not.toHaveBeenCalled()
    expect(h.post).not.toHaveBeenCalled()
  })

  it('status-0 load shows the server message', async () => {
    await mountPage({ mainGet: async () => ({ status: 0, message: 'Load boom' }) })
    expect(el('entra-load-error')!.textContent).toContain('Load boom')
    expect(disabled('entra-save')).toBe(true)
  })

  it('group chips: names and member counts; remove asks ("after you save") and is local until Save', async () => {
    await mountPage({
      config: { ...publicView, selectedGroups: ['g-1', 'g-2'] },
      groupsInfo: [{ id: 'g-1', displayName: 'Engineering', memberCount: 12 }, { id: 'g-2', displayName: 'g-2', memberCount: null }],
    })
    const chips = el('entra-selected-groups')!.textContent!
    expect(chips).toContain('Engineering (12 members)')
    expect(chips).toContain('g-2')
    expect(chips).not.toContain('g-2 (')
    await click('entra-group-close-g-1')
    expect(el('entra-group-remove-name')!.textContent).toBe('Engineering (12 members)')
    expect(el('entra-group-remove-text')!.textContent).toContain('Users who belong only to this group will be disabled at the next sync after you save.')
    await click('entra-group-remove-cancel')
    expect(el('entra-group-chip-g-1')).not.toBeNull()
    await click('entra-group-close-g-1')
    await click('entra-group-remove-ok')
    expect(el('entra-group-chip-g-1')).toBeNull()
    expect(h.put).not.toHaveBeenCalled()
    await click('entra-save')
    expect(puts('api/entra')[0]![1].selectedGroups).toEqual(['g-2'])
  })

  it('no groups selected text', async () => {
    await mountPage({ config: { ...publicView, selectedGroups: [] } })
    expect(el('entra-selected-groups')!.textContent).toContain('No groups selected')
  })

  it('mode dialog: Cancel reverts; Continue disables picker and nested, unchecks nested, keeps groups; saves the flag', async () => {
    await mountPage()
    expect(checked('entra-all-users')).toBe(false)
    expect(disabled('entra-group-search')).toBe(false)
    await click('entra-all-users')
    expect(el('entra-mode-text')!.textContent).toContain('their members are removed')
    expect(el('entra-mode-text')!.textContent).toContain('Guest users are not synced, and existing guest users will be disabled')
    expect(document.body.textContent).toContain('Sync all users in the tenant?')
    await click('entra-mode-cancel')
    expect(checked('entra-all-users')).toBe(false)
    expect(checked('entra-nested')).toBe(true)
    expect(disabled('entra-nested')).toBe(false)
    expect(disabled('entra-group-search')).toBe(false)
    await click('entra-all-users')
    await click('entra-mode-ok')
    expect(checked('entra-all-users')).toBe(true)
    expect(checked('entra-nested')).toBe(false)
    expect(disabled('entra-nested')).toBe(true)
    expect(disabled('entra-group-search')).toBe(true)
    expect(el('entra-all-users-hint')!.textContent).toContain('Guest users are not synced')
    expect(el('entra-group-close-g-1')).toBeNull()
    await click('entra-save')
    expect(puts('api/entra')[0]![1]).toMatchObject({ syncAllUsers: true, nestedGroups: false, selectedGroups: ['g-1'] })
  })

  it('mode dialog: back from all users to groups warns about users outside the groups', async () => {
    await mountPage({ config: { ...publicView, nestedGroups: false, deltaSync: true, syncAllUsers: true } })
    expect(checked('entra-all-users')).toBe(true)
    expect(disabled('entra-group-search')).toBe(true)
    expect(disabled('entra-nested')).toBe(true)
    expect(disabled('entra-delta')).toBe(false)
    await click('entra-all-users')
    expect(el('entra-mode-text')!.textContent).toContain('not in a selected group will be disabled')
    expect(document.body.textContent).toContain('Sync only the selected groups?')
    await click('entra-mode-ok')
    expect(disabled('entra-group-search')).toBe(false)
    await click('entra-save')
    expect(puts('api/entra')[0]![1]).toMatchObject({ syncAllUsers: false, deltaSync: true })
  })

  it('mode dialog is not shown when not configured', async () => {
    await mountPage({ config: null })
    await click('entra-all-users')
    expect(el('entra-mode-text')).toBeNull()
    expect(checked('entra-all-users')).toBe(true)
  })

  it('Remove is disabled while the DELETE is in flight (no double request)', async () => {
    await mountPage()
    let release!: (v: unknown) => void
    h.del.mockImplementationOnce(() => new Promise((r) => { release = r }))
    await click('entra-remove')
    await click('entra-remove-ok')
    expect(disabled('entra-remove')).toBe(true)
    expect(h.del).toHaveBeenCalledTimes(1)
    release({ status: 0, message: 'nope' })
    await flushPromises()
    expect(disabled('entra-remove')).toBe(false)
    expect(toast.error).toHaveBeenCalledWith('nope', { duration: 2000 })
  })

  it('Escape does not close the persistent mode dialog', async () => {
    await mountPage()
    await click('entra-all-users')
    const text = el('entra-mode-text')!
    text.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await flushPromises()
    expect(el('entra-mode-text')).not.toBeNull()
    expect(checked('entra-all-users')).toBe(true)
    await click('entra-mode-cancel')
    expect(el('entra-mode-text')).toBeNull()
  })

  it('Escape closes a non-persistent dialog as Cancel', async () => {
    await mountPage()
    await click('entra-remove')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await flushPromises()
    expect(el('entra-remove-ok')).toBeNull()
    expect(h.del).not.toHaveBeenCalled()
  })

  it('remove configuration asks first, then DELETEs and resets the form', async () => {
    await mountPage()
    h.del.mockResolvedValue({ status: 1 })
    await click('entra-remove')
    expect(document.body.textContent).toContain('Synced users and groups are kept, but no longer synchronized.')
    expect(h.del).not.toHaveBeenCalled()
    await click('entra-remove-ok')
    expect(h.del).toHaveBeenCalledWith('api/entra')
    expect(el<HTMLInputElement>('entra-tenant')!.value).toBe('')
    expect(toast.success).toHaveBeenCalledWith('Entra configuration removed', { duration: 2000 })
    expect(disabled('entra-remove')).toBe(true)
  })

  it('last sync line with translated status and mode, full sync time, or Not synced yet', async () => {
    await mountPage({
      config: { ...publicView, lastSyncTime: '2026-12-01T10:00:00Z', lastSyncMode: 'full', lastSyncStatus: 'partial', lastSyncMessage: 'msg here', lastFullSyncTime: '2026-11-30T10:00:00Z' },
    })
    const txt = el('entra-last-sync')!.textContent!
    expect(txt).toContain('Last sync')
    expect(txt).toContain('mode: full')
    expect(txt).toContain('completed with errors')
    expect(txt).toContain('msg here')
    expect(txt).toContain('Last full sync')
    w.unmount()
    document.body.innerHTML = ''
    await mountPage()
    expect(el('entra-last-sync')!.textContent).toContain('Not synced yet')
  })
})

describe('Entra page: email domains', () => {
  const domainsOpts = (list: string[]) => ({ canEditDomains: true, config: { ...publicView, allowedDomains: list } })

  it('super-admin adds a domain (trimmed, lower-cased); main domain chip has no close', async () => {
    await mountPage(domainsOpts([MAIN]))
    expect(el(`entra-domain-${MAIN}`)).not.toBeNull()
    expect(el(`entra-domain-close-${MAIN}`)).toBeNull()
    expect(disabled('entra-add-domain')).toBe(true)
    await fill('entra-new-domain', ' Extra.Example.com ')
    await click('entra-add-domain')
    expect(puts('api/entra/domains')).toEqual([['api/entra/domains', { domains: [MAIN, 'extra.example.com'] }]])
    expect(el('entra-domain-close-extra.example.com')).not.toBeNull()
    expect(el<HTMLInputElement>('entra-new-domain')!.value).toBe('')
    expect(toast.success).toHaveBeenCalledWith('Saved', { duration: 2000 })
  })

  it('ruling §1.8-3/4: Enter adds the domain only, never the main Save', async () => {
    await mountPage(domainsOpts([MAIN]))
    await fill('entra-new-domain', 'extra.example.com')
    const form = el('entra-new-domain')!.closest('form')!
    expect(form.contains(el('entra-tenant'))).toBe(false)
    form.dispatchEvent(new Event('submit', { cancelable: true }))
    await flushPromises()
    expect(puts('api/entra/domains')).toHaveLength(1)
    expect(puts('api/entra')).toHaveLength(0)
  })

  it('ruling §1.8-4: Enter-add honours the same guards (load error, not configured, empty)', async () => {
    await mountPage({ ...domainsOpts([MAIN]), mainGet: async () => ({ status: 0, message: 'x' }) })
    // a failed load leaves canEditDomains false: no editor at all
    expect(el('entra-new-domain')).toBeNull()
    w.unmount()
    document.body.innerHTML = ''
    await mountPage({ canEditDomains: true, config: null })
    await fill('entra-new-domain', 'extra.example.com')
    expect(disabled('entra-add-domain')).toBe(true)
    el('entra-new-domain')!.closest('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    await flushPromises()
    expect(h.put).not.toHaveBeenCalled()
    w.unmount()
    document.body.innerHTML = ''
    await mountPage(domainsOpts([MAIN]))
    await fill('entra-new-domain', '   ')
    el('entra-new-domain')!.closest('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    await flushPromises()
    expect(h.put).not.toHaveBeenCalled()
  })

  it('a duplicate domain is not re-sent', async () => {
    await mountPage(domainsOpts([MAIN, 'extra.example.com']))
    await fill('entra-new-domain', 'EXTRA.example.com')
    await click('entra-add-domain')
    expect(h.put).not.toHaveBeenCalled()
  })

  it('removing a domain asks; Cancel sends nothing; OK sends the remaining list', async () => {
    await mountPage(domainsOpts([MAIN, 'extra.example.com']))
    await click('entra-domain-close-extra.example.com')
    const text = el('entra-domain-remove-text')!.textContent!
    expect(text).toContain('Users with this domain will be disabled at the next sync')
    expect(text).toContain('extra.example.com')
    await click('entra-domain-remove-cancel')
    expect(h.put).not.toHaveBeenCalled()
    expect(el('entra-domain-extra.example.com')).not.toBeNull()
    await click('entra-domain-close-extra.example.com')
    await click('entra-domain-remove-ok')
    expect(puts('api/entra/domains')[0]![1]).toEqual({ domains: [MAIN] })
    expect(el('entra-domain-extra.example.com')).toBeNull()
  })

  it('domain close buttons are disabled while a domain save is in flight', async () => {
    await mountPage(domainsOpts([MAIN, 'a.example.com']))
    let release!: (v: unknown) => void
    h.put.mockImplementationOnce(() => new Promise((r) => { release = r }))
    await fill('entra-new-domain', 'b.example.com')
    await click('entra-add-domain')
    expect(disabled('entra-domain-close-a.example.com')).toBe(true)
    expect(disabled('entra-add-domain')).toBe(true)
    await click('entra-domain-close-a.example.com')
    expect(el('entra-domain-remove-text')).toBeNull()
    release({ status: 1, config: { allowedDomains: [MAIN, 'a.example.com', 'b.example.com'] } })
    await flushPromises()
    expect(disabled('entra-domain-close-a.example.com')).toBe(false)
    expect(h.put).toHaveBeenCalledTimes(1)
  })

  it('a domain error reply shows the server message', async () => {
    await mountPage(domainsOpts([MAIN]))
    h.put.mockResolvedValueOnce({ status: 0, message: 'invalid domain: x' })
    await fill('entra-new-domain', 'x')
    await click('entra-add-domain')
    expect(toast.error).toHaveBeenCalledWith('invalid domain: x', { duration: 2000 })
    expect(el('entra-domain-x')).toBeNull()
  })
})

describe('Entra page: group search', () => {
  it('first focus lists the first page with search="" once; pick appends without duplicates and clears', async () => {
    const searches: string[] = []
    await mountPage({
      config: { ...publicView, selectedGroups: [] },
      groups: async (q) => {
        searches.push(q)
        return { status: 1, groups: [{ id: 'g-1', displayName: 'Engineering' }, { id: 'g-2', displayName: 'Sales' }] }
      },
    })
    const input = el<HTMLInputElement>('entra-group-search')!
    input.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(searches).toEqual([''])
    const opts = [...document.body.querySelectorAll('[role="option"]')].map((o) => o.textContent!.trim())
    expect(opts).toEqual(['Engineering', 'Sales'])
    input.dispatchEvent(new Event('blur'))
    input.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(searches).toEqual([''])
    el('entra-group-option-g-2')!.dispatchEvent(new Event('mousedown'))
    await flushPromises()
    expect(el('entra-selected-groups')!.textContent).toContain('Sales')
    expect(input.value).toBe('')
    input.dispatchEvent(new Event('focus'))
    await flushPromises()
    el('entra-group-option-g-2')!.dispatchEvent(new Event('mousedown'))
    await flushPromises()
    expect(all('entra-group-chip-g-2')).toHaveLength(1)
    await click('entra-save')
    expect(puts('api/entra')[0]![1].selectedGroups).toEqual(['g-2'])
  })

  it('typing searches after 300 ms; stale replies are dropped; empty result shows No groups found', async () => {
    vi.useFakeTimers()
    const pending: Record<string, (v: unknown) => void> = {}
    const searches: string[] = []
    await mountPage({
      groups: (q) => {
        searches.push(q)
        if (q === '') return Promise.resolve({ status: 1, groups: [{ id: 'g-1', displayName: 'Engineering' }] })
        return new Promise((r) => { pending[q] = r })
      },
    })
    const input = el<HTMLInputElement>('entra-group-search')!
    input.dispatchEvent(new Event('focus'))
    await flushPromises()
    input.value = 'en'
    input.dispatchEvent(new Event('input'))
    await vi.advanceTimersByTimeAsync(299)
    expect(searches).toEqual([''])
    await vi.advanceTimersByTimeAsync(1)
    expect(searches).toEqual(['', 'en'])
    input.value = 'zzz'
    input.dispatchEvent(new Event('input'))
    await vi.advanceTimersByTimeAsync(300)
    expect(searches).toEqual(['', 'en', 'zzz'])
    pending.zzz!({ status: 1, groups: [] })
    await flushPromises()
    pending.en!({ status: 1, groups: [{ id: 'g-9', displayName: 'Stale' }] })
    await flushPromises()
    expect(document.body.textContent).not.toContain('Stale')
    expect(el('entra-group-nodata')!.textContent!.trim()).toBe('No groups found')
  })

  it('keyboard: ArrowDown/Up move the active option (aria), Enter picks, Escape closes', async () => {
    await mountPage({
      config: { ...publicView, selectedGroups: [] },
      groups: async () => ({ status: 1, groups: [{ id: 'g-1', displayName: 'Engineering' }, { id: 'g-2', displayName: 'Sales' }, { id: 'g-3', displayName: 'Ops' }] }),
    })
    const input = el<HTMLInputElement>('entra-group-search')!
    const key = async (k: string) => {
      const ev = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })
      input.dispatchEvent(ev)
      await flushPromises()
      return ev
    }
    input.dispatchEvent(new Event('focus'))
    await flushPromises()
    const list = el('entra-group-list')!
    expect(list.getAttribute('role')).toBe('listbox')
    expect(input.getAttribute('role')).toBe('combobox')
    expect(input.getAttribute('aria-controls')).toBe(list.id)
    expect(list.id).not.toBe('')
    expect(input.getAttribute('aria-expanded')).toBe('true')
    expect(input.hasAttribute('aria-activedescendant')).toBe(false)
    const selected = () => [...document.body.querySelectorAll('[role="option"][aria-selected="true"]')].map((o) => o.textContent!.trim())
    expect(selected()).toEqual([])
    await key('ArrowDown')
    expect(selected()).toEqual(['Engineering'])
    expect(input.getAttribute('aria-activedescendant')).toBe(el('entra-group-option-g-1')!.id)
    await key('ArrowDown')
    await key('ArrowDown')
    expect(selected()).toEqual(['Ops'])
    await key('ArrowDown')
    expect(selected()).toEqual(['Engineering'])
    await key('ArrowUp')
    expect(selected()).toEqual(['Ops'])
    await key('ArrowUp')
    expect(selected()).toEqual(['Sales'])
    const enter = await key('Enter')
    expect(enter.defaultPrevented).toBe(true)
    expect(el('entra-selected-groups')!.textContent).toContain('Sales')
    expect(el('entra-group-list')).toBeNull()
    expect(input.value).toBe('')
    expect(h.put).not.toHaveBeenCalled()
    // reopen with ArrowDown, then Escape closes
    await key('ArrowDown')
    expect(el('entra-group-list')).not.toBeNull()
    await key('ArrowDown')
    expect(selected()).toEqual(['Engineering'])
    await key('Escape')
    expect(el('entra-group-list')).toBeNull()
    expect(input.getAttribute('aria-expanded')).toBe('false')
    expect(input.hasAttribute('aria-activedescendant')).toBe(false)
    // Enter with nothing active picks nothing
    input.dispatchEvent(new Event('focus'))
    await flushPromises()
    await key('Enter')
    expect(all('entra-group-chip-g-1')).toHaveLength(0)
  })

  it('shows Searching... while the first page loads', async () => {
    let release!: (v: unknown) => void
    await mountPage({ groups: () => new Promise((r) => { release = r }) })
    el('entra-group-search')!.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(el('entra-group-nodata')!.textContent!.trim()).toBe('Searching...')
    release({ status: 1, groups: [] })
    await flushPromises()
    expect(el('entra-group-nodata')!.textContent!.trim()).toBe('No groups found')
  })

  it('a search error shows the server message', async () => {
    await mountPage({ groups: async () => ({ status: 0, message: 'Graph down' }) })
    el('entra-group-search')!.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(toast.error).toHaveBeenCalledWith('Graph down', { duration: 2000 })
  })
})

describe('Entra page: sync now', () => {
  it('blocked sync asks for confirmation then forces; bodies {} then {force:true}', async () => {
    await mountPage()
    h.post.mockImplementation(async (_url: string, body: Record<string, unknown>) => ({
      status: 1,
      result: body.force ? { status: 'ok', mode: 'full', counts: { disabled: 7 } } : { status: 'blocked', mode: 'full', message: 'This sync would disable 7 users.' },
    }))
    await click('entra-sync')
    expect(el('entra-blocked-text')!.textContent).toContain('This sync would disable 7 users. Run anyway?')
    expect(el('entra-sync-result')!.textContent).toContain('Sync blocked: This sync would disable 7 users.')
    await click('entra-force-sync')
    expect(el('entra-sync-result')!.textContent).toContain('Sync completed (7 disabled)')
    expect(el('entra-sync-result')!.className).toMatch(/success/)
    expect(h.post.mock.calls.map((c) => [c[0], c[1]])).toEqual([['api/entra/sync', {}], ['api/entra/sync', { force: true }]])
  })

  it('maps partial / busy / error / status 0 / thrown results', async () => {
    await mountPage()
    h.post.mockResolvedValueOnce({ status: 1, result: { status: 'partial', counts: { created: 2, failed: 1, updated: 0 }, message: 'add a@x.com to Sales: boom' } })
    await click('entra-sync')
    let r = el('entra-sync-result')!
    expect(r.textContent!.trim()).toBe('Sync completed with errors (2 new, 1 failed): add a@x.com to Sales: boom')
    expect(r.className).toMatch(/warning/)
    h.post.mockResolvedValueOnce({ status: 1, result: { status: 'busy' } })
    await click('entra-sync')
    r = el('entra-sync-result')!
    expect(r.textContent!.trim()).toBe('A sync is already running')
    expect(r.className).toMatch(/warning/)
    h.post.mockResolvedValueOnce({ status: 1, result: { status: 'error', message: 'No groups selected; nothing synced' } })
    await click('entra-sync')
    r = el('entra-sync-result')!
    expect(r.textContent!.trim()).toBe('No groups selected; nothing synced')
    expect(r.className).toMatch(/error/)
    h.post.mockResolvedValueOnce({ status: 1, result: { status: 'error' } })
    await click('entra-sync')
    expect(el('entra-sync-result')!.textContent!.trim()).toBe('Sync failed')
    h.post.mockResolvedValueOnce({ status: 0, message: 'Entra ID is not configured' })
    await click('entra-sync')
    expect(el('entra-sync-result')!.textContent!.trim()).toBe('Entra ID is not configured')
    h.post.mockRejectedValueOnce(httpErr(502))
    await click('entra-sync')
    expect(el('entra-sync-result')!.textContent!.trim()).toBe('Error')
    h.post.mockRejectedValueOnce(httpErr(500, { status: 0, message: 'Graph token failed' }))
    await click('entra-sync')
    expect(el('entra-sync-result')!.textContent!.trim()).toBe('Graph token failed')
    // An object message never reaches the page or a toast.
    h.post.mockResolvedValueOnce({ status: 0, message: { name: 'X', message: 'y' } })
    await click('entra-sync')
    expect(el('entra-sync-result')!.textContent!.trim()).toBe('Error')
    h.post.mockResolvedValueOnce({ status: 1, result: { status: 'blocked', message: { code: 1 } } })
    await click('entra-sync')
    expect(el('entra-sync-result')!.textContent!.trim()).toBe('Sync blocked')
    for (const c of vi.mocked(toast.error).mock.calls) expect(typeof c[0]).toBe('string')
  })

  it('shows the running hint, disables the button, then refreshes the last-sync line', async () => {
    await mountPage()
    let release!: (v: unknown) => void
    h.post.mockImplementationOnce(() => new Promise((r) => { release = r }))
    await click('entra-sync')
    expect(el('entra-sync-progress')!.textContent).toContain('Syncing… this can take several minutes')
    expect(disabled('entra-sync')).toBe(true)
    h.get.mockImplementation(async (url: string) => {
      if (url === 'api/entra') return { status: 1, config: { ...publicView, lastSyncTime: '2026-12-01T10:00:00Z', lastSyncMode: 'full', lastSyncStatus: 'ok' } }
      throw new Error(url)
    })
    release({ status: 1, result: { status: 'ok' } })
    await flushPromises()
    expect(el('entra-sync-progress')).toBeNull()
    expect(el('entra-last-sync')!.textContent).toContain('mode: full')
    expect(el('entra-sync-result')!.textContent!.trim()).toBe('Sync completed')
  })
})

describe('Entra page: Microsoft sign-in card', () => {
  it('renders without a sync config; switch off', async () => {
    await mountPage({ config: null })
    expect(el('entra-signin-card')!.textContent).toContain('Microsoft sign-in')
    expect(checked('entra-signin-enabled')).toBe(false)
  })

  it('tenant id prefilled from the suggestion; saved ids win', async () => {
    await mountPage({ signin: { suggestedTenantId: G1 } })
    expect(el<HTMLInputElement>('entra-signin-tenant-0')!.value).toBe(G1)
    w.unmount()
    document.body.innerHTML = ''
    await mountPage({ signin: { enabled: true, tenantIds: [G2], suggestedTenantId: G1 } })
    expect(el<HTMLInputElement>('entra-signin-tenant-0')!.value).toBe(G2)
    expect(el('entra-signin-tenant-1')).toBeNull()
  })

  it('invalid GUID blocks save; valid ids are trimmed + lower-cased and sent with both switches', async () => {
    await mountPage({ config: null })
    await click('entra-signin-enabled')
    await fill('entra-signin-tenant-0', 'not-a-guid')
    expect(el('entra-signin-tenant-0-error')!.textContent).toContain('Enter a valid tenant ID (GUID)')
    expect(disabled('entra-signin-save')).toBe(true)
    await fill('entra-signin-tenant-0', ` ${G1.toUpperCase()} `)
    await click('entra-signin-add')
    await fill('entra-signin-tenant-1', G2)
    await click('entra-signin-save')
    expect(puts('api/entra/signin')).toEqual([['api/entra/signin', { enabled: true, adminEnabled: false, tenantIds: [G1, G2] }]])
    expect(el<HTMLInputElement>('entra-signin-tenant-0')!.value).toBe(G1)
    expect(toast.success).toHaveBeenCalledWith('Saved', { duration: 2000 })
  })

  it('enabling with no tenant id blocks save; rows can be removed (last leaves one empty)', async () => {
    await mountPage({ signin: { tenantIds: [G1, G2] } })
    await click('entra-signin-remove-1')
    expect(el('entra-signin-tenant-1')).toBeNull()
    await click('entra-signin-remove-0')
    expect(el<HTMLInputElement>('entra-signin-tenant-0')!.value).toBe('')
    expect(disabled('entra-signin-save')).toBe(false)
    await click('entra-signin-enabled')
    expect(disabled('entra-signin-save')).toBe(true)
    expect(h.put).not.toHaveBeenCalled()
  })

  it('at most 10 tenant rows', async () => {
    await mountPage()
    for (let i = 0; i < 12; i++) await click('entra-signin-add')
    expect(all('entra-signin-remove-9')).toHaveLength(1)
    expect(el('entra-signin-tenant-10')).toBeNull()
    expect(disabled('entra-signin-add')).toBe(true)
  })

  it('not-configured hints follow the server flags', async () => {
    await mountPage({ signin: { clientIdConfigured: false, adminLoginConfigured: false } })
    expect(el('entra-signin-notconfigured')!.textContent).toContain('Microsoft sign-in is not configured on this Nubo server. Contact your Nubo administrator.')
    expect(el('entra-signin-admin-notconfigured')!.textContent).toContain('not configured on this Nubo server')
    w.unmount()
    document.body.innerHTML = ''
    await mountPage()
    expect(el('entra-signin-notconfigured')).toBeNull()
    expect(el('entra-signin-admin-notconfigured')).toBeNull()
  })

  it('one admin-consent link per distinct valid tenant id, only with a client id', async () => {
    await mountPage({ signin: { tenantIds: [G1, G2, G1], adminConsentClientId: 'cid 1' } })
    const links = all('entra-signin-consent') as HTMLAnchorElement[]
    expect(links.map((l) => l.getAttribute('href'))).toEqual([
      `https://login.microsoftonline.com/${G1}/adminconsent?client_id=cid%201`,
      `https://login.microsoftonline.com/${G2}/adminconsent?client_id=cid%201`,
    ])
    expect(links[0]!.target).toBe('_blank')
    expect(links[0]!.rel).toContain('noopener')
    w.unmount()
    document.body.innerHTML = ''
    await mountPage({ signin: { tenantIds: [G1], adminConsentClientId: null } })
    expect(all('entra-signin-consent')).toHaveLength(0)
    w.unmount()
    document.body.innerHTML = ''
    await mountPage({ signin: { tenantIds: [], adminConsentClientId: 'cid-1' } })
    expect(all('entra-signin-consent')).toHaveLength(0)
  })

  it('admin-portal switch reflects and saves adminEnabled', async () => {
    await mountPage({ config: null, signin: { adminEnabled: true, tenantIds: [G1] } })
    expect(checked('entra-signin-admin-enabled')).toBe(true)
    w.unmount()
    document.body.innerHTML = ''
    await mountPage({ config: null })
    await click('entra-signin-admin-enabled')
    expect(disabled('entra-signin-save')).toBe(true)
    await fill('entra-signin-tenant-0', G1)
    await click('entra-signin-save')
    expect(puts('api/entra/signin')[0]![1]).toEqual({ enabled: false, adminEnabled: true, tenantIds: [G1] })
  })

  it('a server error on save is shown; a load error replaces the form', async () => {
    await mountPage({ signin: { tenantIds: [G1], enabled: true } })
    h.put.mockResolvedValueOnce({ status: 0, message: 'Boom from server' })
    await click('entra-signin-save')
    expect(toast.error).toHaveBeenCalledWith('Boom from server', { duration: 2000 })
    w.unmount()
    document.body.innerHTML = ''
    await mountPage({ signin: () => Promise.reject(httpErr(500, { message: 'Signin boom' })) })
    expect(el('entra-signin-load-error')!.textContent).toContain('Signin boom')
    expect(el('entra-signin-save')).toBeNull()
  })
})

describe('Entra page: Microsoft 365 SSO card', () => {
  it('renders state, CRL url, counts, 4 steps, no missing-apps warning', async () => {
    await mountPage()
    const card = el('entra-sso-card')!
    expect(card.textContent).toContain('Microsoft 365 sign-in inside sessions (certificate)')
    expect(card.textContent).toContain('Not supported with Security Defaults.')
    expect(checked('entra-sso-enabled')).toBe(false)
    expect(el<HTMLInputElement>('entra-sso-crl')!.value).toBe(ssoView.crlUrl)
    expect(el('entra-sso-crl-copy')).not.toBeNull()
    expect(el('entra-sso-active')!.textContent).toBe('3')
    expect(el('entra-sso-revoked')!.textContent).toBe('1')
    expect(el('entra-sso-steps')!.querySelectorAll('li')).toHaveLength(4)
    expect(el('entra-sso-missing-apps')).toBeNull()
  })

  it('switching on sends PUT {enabled:true} and applies the reply', async () => {
    await mountPage()
    await click('entra-sso-enabled')
    expect(puts('api/entra/sso')).toEqual([['api/entra/sso', { enabled: true }]])
    expect(checked('entra-sso-enabled')).toBe(true)
    expect(toast.success).toHaveBeenCalledWith('Saved', { duration: 2000 })
  })

  it('switching off asks (switch shows off meanwhile); Cancel sends nothing and sets it back on; Turn off sends {enabled:false}', async () => {
    await mountPage({ sso: { enabled: true } })
    expect(checked('entra-sso-enabled')).toBe(true)
    await click('entra-sso-enabled')
    expect(el('entra-sso-off-text')!.textContent).toContain('All certificates issued to this organization')
    expect(checked('entra-sso-enabled')).toBe(false)
    await click('entra-sso-off-cancel')
    expect(checked('entra-sso-enabled')).toBe(true)
    expect(h.put).not.toHaveBeenCalled()
    await click('entra-sso-enabled')
    await click('entra-sso-off-ok')
    expect(puts('api/entra/sso')).toEqual([['api/entra/sso', { enabled: false }]])
    expect(checked('entra-sso-enabled')).toBe(false)
  })

  it('Escape does not close the persistent SSO off dialog', async () => {
    await mountPage({ sso: { enabled: true } })
    await click('entra-sso-enabled')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await flushPromises()
    expect(el('entra-sso-off-text')).not.toBeNull()
    expect(h.put).not.toHaveBeenCalled()
  })

  it('a failed PUT shows the message and reloads', async () => {
    await mountPage()
    h.put.mockResolvedValueOnce({ status: 0, message: 'CA failed' })
    await click('entra-sso-enabled')
    expect(toast.error).toHaveBeenCalledWith('CA failed', { duration: 2000 })
    expect(h.get.mock.calls.filter((c) => c[0] === 'api/entra/sso')).toHaveLength(2)
    expect(checked('entra-sso-enabled')).toBe(false)
  })

  it('missing apps warning lists the apps', async () => {
    await mountPage({ sso: { missingApps: ['com.microsoft.office.outlook', 'com.azure.authenticator'] } })
    expect(el('entra-sso-missing-apps')!.textContent).toContain("missing from the organization's apps")
    expect(el('entra-sso-missing-list')!.textContent).toBe('com.microsoft.office.outlook, com.azure.authenticator')
  })

  it('ruling §1.8-9: download disabled without a CA; with one, getBlob(ca.cer) + downloadBlob with nubo-ca.cer fallback', async () => {
    await mountPage({ sso: { caAvailable: false } })
    expect(disabled('entra-sso-download')).toBe(true)
    w.unmount()
    document.body.innerHTML = ''
    await mountPage()
    const resp = { blob: new Blob([new Uint8Array([0x30, 3, 2, 1, 1])]), headers: {} }
    h.getBlob.mockResolvedValue(resp)
    h.downloadBlob.mockResolvedValue('nubo-ca-nubo0.com.cer')
    expect(disabled('entra-sso-download')).toBe(false)
    await click('entra-sso-download')
    expect(h.getBlob).toHaveBeenCalledWith('api/entra/sso/ca.cer')
    expect(h.downloadBlob).toHaveBeenCalledWith(resp, 'nubo-ca.cer')
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('a download error (JSON reply or HTTP error) is a toast', async () => {
    await mountPage()
    h.getBlob.mockResolvedValue({ blob: new Blob(['{}']), headers: {} })
    h.downloadBlob.mockRejectedValue(new Error('No CA for this organization'))
    await click('entra-sso-download')
    expect(toast.error).toHaveBeenCalledWith('No CA for this organization', { duration: 2000 })
    expect(disabled('entra-sso-download')).toBe(false)
    // HTTP error: the client has parsed the JSON blob body; its message is shown, not axios's English text.
    h.getBlob.mockRejectedValueOnce(httpErr(404, { status: 0, message: 'CA certificate not found' }))
    await click('entra-sso-download')
    expect(toast.error).toHaveBeenLastCalledWith('CA certificate not found', { duration: 2000 })
    h.getBlob.mockRejectedValueOnce(httpErr(404, new Blob(['Not Found'])))
    await click('entra-sso-download')
    expect(toast.error).toHaveBeenLastCalledWith('Error', { duration: 2000 })
  })

  it('a load error is shown in the card', async () => {
    await mountPage({ sso: async () => ({ status: 0, message: 'SSO boom' }) })
    expect(el('entra-sso-load-error')!.textContent).toContain('SSO boom')
    expect(el('entra-sso-enabled')).toBeNull()
  })
})
