import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError, AxiosHeaders } from 'axios'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'

const h = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
  confirm: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}))
vi.mock('@/api/client', () => ({ api: { get: h.get, post: h.post, put: h.put, del: h.del } }))
vi.mock('vue-router', () => ({
  useRoute: () => ({ name: 'AIUsage', fullPath: '/AIUsage', path: '/AIUsage', params: {} }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}))
vi.mock('vue-sonner', () => ({ toast: { success: h.success, error: h.error } }))
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => h.confirm }))

import AiRegistryTab from '@/pages/aiUsage/AiRegistryTab.vue'
import i18n from '@/i18n'
import { useSessionStore } from '@/stores/session'
import { usePageContextStore } from '@/stores/pageContext'

enableAutoUnmount(afterEach)

const REG = 'api/ai-service-registry'
const svc = (o: object = {}) => ({
  id: 1,
  name: 'ChatGPT',
  description: 'OpenAI chat',
  category: 'conversational_ai',
  riskLevel: 'medium',
  accessMethod: 'web',
  allowed: true,
  status: 'active',
  isBuiltIn: true,
  domains: '["chat.openai.com"]',
  urlPatterns: null,
  applicationNames: [],
  windowTitlePatterns: null,
  createdAt: '2026-01-01',
  updatedAt: '2026-01-02',
  ...o,
})
const ROWS = [
  svc(),
  svc({
    id: 2,
    name: 'MyBot',
    isBuiltIn: 0,
    allowed: 0,
    riskLevel: 'high',
    category: 'code_assistant',
    status: 'learning',
    // double-encoded by the old UI (B10)
    domains: JSON.stringify([JSON.stringify(['mybot.io', 'api.mybot.io'])]),
    urlPatterns: '["*://mybot.io/*"]',
    applicationNames: '["mybot.exe"]',
    windowTitlePatterns: '["*MyBot*"]',
  }),
]

/** The table list call (it carries sortBy); serviceNameTaken's paging calls do not. */
const listCalls = () => h.post.mock.calls.filter(([url, body]) => url === REG && body?.sortBy)
const lastListBody = () => listCalls().at(-1)?.[1] as Record<string, unknown>

let registry = ROWS
function routePost(over: Record<string, unknown> = {}) {
  h.post.mockImplementation(async (url: string) => {
    if (url in over) {
      const v = over[url]
      if (v instanceof Error) throw v
      return v
    }
    if (url === REG) return { status: 1, count: registry.length, services: registry }
    if (url === `${REG}/create`) return { status: 1 }
    throw new Error(`unexpected POST ${url}`)
  })
}

const q = (sel: string) => document.querySelector<HTMLElement>(`[data-test="${sel}"]`)
const qa = (sel: string) => [...document.querySelectorAll<HTMLElement>(`[data-test="${sel}"]`)]

async function typeIn(sel: string, v: string) {
  const el = q(sel) as HTMLInputElement | HTMLTextAreaElement
  el.value = v
  el.dispatchEvent(new Event('input', { bubbles: true }))
  await flushPromises()
}
async function pick(sel: string, v: string) {
  const el = q(sel) as HTMLSelectElement
  el.value = v
  el.dispatchEvent(new Event('change', { bubbles: true }))
  await flushPromises()
}
async function addChip(sel: string, v: string) {
  const el = q(`${sel}-input`) as HTMLInputElement
  el.value = v
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  await flushPromises()
}
async function click(sel: string, i = 0) {
  qa(sel)[i]!.click()
  await flushPromises()
}

let queryClient: QueryClient
function setup(perms: Record<string, string> = { '/': 'rw' }) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.permissions = perms
  s.productName = 'Nubo'
  s.mainDomain = 'nubo0.com'
  s.activePlugins = ['session-monitor']
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return mount(AiRegistryTab, { attachTo: document.body, global: { plugins: [pinia, i18n, [VueQueryPlugin, { queryClient }]] } })
}

beforeEach(() => {
  for (const f of [h.get, h.post, h.put, h.del, h.confirm, h.success, h.error]) f.mockReset()
  document.body.innerHTML = ''
  registry = ROWS
  routePost()
  h.put.mockResolvedValue({ status: 1 })
  h.del.mockResolvedValue({ status: 1 })
})

describe('AiRegistryTab: table and filters', () => {
  it('loads page 1 sorted by name, renders rows with badges', async () => {
    setup()
    await flushPromises()
    expect(lastListBody()).toEqual({ offset: 0, limit: 10, sortBy: ['name'], sortDesc: [false] })
    const rows = qa('ai-registry-table-row')
    expect(rows).toHaveLength(2)
    expect(rows[0]!.textContent).toContain('ChatGPT')
    expect(rows[0]!.textContent).toContain('Conversational AI')
    expect(rows[0]!.textContent).toContain('Allowed')
    expect(rows[0]!.textContent).toContain('Built-in')
    expect(rows[1]!.textContent).toContain('Blocked')
    expect(rows[1]!.textContent).toContain('Learning')
    expect(rows[1]!.querySelector('[data-test="ai-registry-builtin"]')).toBeNull()
  })

  it('only Name is sortable (3.8-13)', async () => {
    setup()
    await flushPromises()
    const sortable = qa('ai-registry-table').flatMap((t) => [...t.querySelectorAll('[data-test^="ai-registry-table-sort-"]')])
    expect(sortable.map((e) => e.getAttribute('data-test'))).toEqual(['ai-registry-table-sort-name'])
  })

  it('filters send DB values; Allowed / Built-in tri-state as \'true\'/\'false\' and omitted when unset (B9)', async () => {
    setup()
    await flushPromises()
    await pick('ai-registry-filter-category', 'code_assistant')
    expect(lastListBody()).toMatchObject({ offset: 0, category: 'code_assistant' })
    await pick('ai-registry-filter-risk', 'high')
    expect(lastListBody()).toMatchObject({ category: 'code_assistant', risk_level: 'high' })
    await pick('ai-registry-filter-allowed', 'false')
    expect(lastListBody()).toMatchObject({ allowed: 'false' })
    await pick('ai-registry-filter-builtin', 'true')
    expect(lastListBody()).toMatchObject({ allowed: 'false', is_built_in: 'true' })
    await pick('ai-registry-filter-allowed', '')
    await pick('ai-registry-filter-builtin', 'false')
    const b = lastListBody()
    expect(b).not.toHaveProperty('allowed')
    expect(b.is_built_in).toBe('false')
    expect(b).not.toHaveProperty('search')
  })

  it('refresh reloads; a load error shows the server text with Retry', async () => {
    setup()
    await flushPromises()
    const n = listCalls().length
    await click('ai-registry-refresh')
    expect(listCalls().length).toBe(n + 1)
    const err = new AxiosError('x', 'ERR', undefined, undefined, {
      status: 500, data: { error: 'registry exploded' }, statusText: '', headers: {}, config: { headers: new AxiosHeaders() },
    })
    routePost({ [REG]: err })
    await click('ai-registry-refresh')
    expect(q('ai-registry-error')!.textContent).toContain('registry exploded')
    routePost()
    await click('ai-registry-retry')
    expect(q('ai-registry-error')).toBeNull()
    expect(qa('ai-registry-table-row')).toHaveLength(2)
  })

  it('a plugin 403 on load → the permission EmptyState; a core 404 (plugin gone) → not enabled', async () => {
    const err = (status: number, data: unknown) => new AxiosError('x', 'ERR', undefined, undefined, {
      status, data, statusText: '', headers: {}, config: { headers: new AxiosHeaders() },
    })
    routePost({ [REG]: err(403, { error: 'Forbidden' }) })
    setup()
    await flushPromises()
    expect(q('ai-registry-gate-forbidden')).not.toBeNull()
    expect(q('ai-registry-table')).toBeNull()
    document.body.innerHTML = ''
    routePost({ [REG]: err(404, '404 Not Found') })
    setup()
    await flushPromises()
    expect(q('ai-registry-gate-inactive')).not.toBeNull()
    expect(q('ai-registry-error')).toBeNull()
  })

  it('cached per org: the query key is [aiUsage, registry, mainDomain, …]', async () => {
    setup()
    await flushPromises()
    const keys = queryClient.getQueryCache().getAll().map((x) => x.queryKey)
    expect(keys.some((k) => k[0] === 'aiUsage' && k[1] === 'registry' && k[2] === 'nubo0.com')).toBe(true)
  })

  it('without / w: no Add, Edit or Delete (3.8-2)', async () => {
    setup({ '/profiles': 'rw' })
    await flushPromises()
    expect(qa('ai-registry-table-row')).toHaveLength(2)
    expect(q('ai-registry-add')).toBeNull()
    expect(q('ai-registry-edit')).toBeNull()
    expect(q('ai-registry-delete')).toBeNull()
  })

  it('with / w: Edit on every row, Delete only on custom services', async () => {
    setup()
    await flushPromises()
    expect(q('ai-registry-add')).not.toBeNull()
    expect(qa('ai-registry-edit')).toHaveLength(2)
    expect(qa('ai-registry-delete')).toHaveLength(1)
  })

  it('registers page context: total, filters, sample without lists', async () => {
    setup()
    await flushPromises()
    await pick('ai-registry-filter-allowed', 'true')
    const snap = usePageContextStore().snapshot(
      { name: 'AIUsage', fullPath: '/AIUsage', path: '/AIUsage', params: {} } as never,
      { org: { mainDomain: 'nubo0.com', orgName: 'Org' }, admin: { siteAdmin: false, perms: [] }, routes: [] },
    )
    const sec = (snap.page.sections as Record<string, Record<string, unknown>>).registry!
    expect(sec.filters).toEqual({ allowed: true })
    expect(sec.items).toMatchObject({ kind: 'aiService', total: 2 })
    expect((sec.items as { sample: unknown[] }).sample[0]).toEqual({
      name: 'ChatGPT', category: 'conversational_ai', riskLevel: 'medium', allowed: true, isBuiltIn: true,
    })
  })
})

describe('AiRegistryTab: add / edit dialog', () => {
  it('add: defaults, validation, body sends only editable fields with arrays (B10)', async () => {
    setup()
    await flushPromises()
    await click('ai-registry-add')
    expect(q('ai-registry-dialog')!.textContent).toContain('Add AI Service')
    expect((q('ai-registry-form-category') as HTMLSelectElement).value).toBe('conversational_ai')
    expect((q('ai-registry-form-access') as HTMLSelectElement).value).toBe('web')
    expect((q('ai-registry-form-status') as HTMLSelectElement).value).toBe('active')
    const accessOpts = [...(q('ai-registry-form-access') as HTMLSelectElement).options].map((o) => o.value)
    expect(accessOpts).toEqual(['web', 'desktop', 'mobile', 'api', 'extension'])
    const statusOpts = [...(q('ai-registry-form-status') as HTMLSelectElement).options].map((o) => o.value)
    expect(statusOpts).toEqual(['active', 'learning', 'rejected'])
    expect((q('ai-registry-save') as HTMLButtonElement).disabled).toBe(true)

    await typeIn('ai-registry-form-name', 'x'.repeat(101))
    await click('ai-registry-save')
    expect(q('ai-registry-form-name-error')!.textContent).toContain('Name must be less than 100 characters')
    await typeIn('ai-registry-form-name', ' NewBot ')
    await typeIn('ai-registry-form-description', 'd'.repeat(501))
    await click('ai-registry-save')
    expect(q('ai-registry-form-description-error')!.textContent).toContain('Description must be less than 500 characters')
    expect(h.post.mock.calls.some(([u]) => u === `${REG}/create`)).toBe(false)

    await typeIn('ai-registry-form-description', 'A new bot')
    await pick('ai-registry-form-risk', 'high')
    await pick('ai-registry-form-access', 'extension')
    await addChip('ai-registry-form-domains', 'newbot.ai')
    await addChip('ai-registry-form-domains', 'app.newbot.ai')
    await addChip('ai-registry-form-urls', '*://newbot.ai/*')
    await click('ai-registry-form-allowed')
    await click('ai-registry-save')
    const create = h.post.mock.calls.find(([u]) => u === `${REG}/create`)!
    expect(create[1]).toEqual({
      name: 'NewBot',
      description: 'A new bot',
      category: 'conversational_ai',
      riskLevel: 'high',
      accessMethod: 'extension',
      allowed: false,
      status: 'active',
      domains: ['newbot.ai', 'app.newbot.ai'],
      urlPatterns: ['*://newbot.ai/*'],
      applicationNames: [],
      windowTitlePatterns: [],
    })
    expect(h.success).toHaveBeenCalledWith('Service created successfully', expect.anything())
    expect(q('ai-registry-dialog')).toBeNull()
  })

  it('add: refuses a name already in the registry (3.8-S7), case-insensitive', async () => {
    setup()
    await flushPromises()
    await click('ai-registry-add')
    await typeIn('ai-registry-form-name', 'chatgpt')
    await click('ai-registry-save')
    expect(q('ai-registry-form-name-error')!.textContent).toContain('A service with this name already exists')
    expect(h.post.mock.calls.some(([u]) => u === `${REG}/create`)).toBe(false)
    expect(q('ai-registry-dialog')).not.toBeNull()
  })

  it('add: server error keeps the dialog open and shows the server text', async () => {
    setup()
    await flushPromises()
    const err = new AxiosError('x', 'ERR', undefined, undefined, {
      status: 400, data: { error: 'Service name is required' }, statusText: '', headers: {}, config: { headers: new AxiosHeaders() },
    })
    routePost({ [`${REG}/create`]: err })
    await click('ai-registry-add')
    await typeIn('ai-registry-form-name', 'Other')
    await click('ai-registry-save')
    expect(h.error).toHaveBeenCalledWith('Service name is required', expect.anything())
    expect(q('ai-registry-dialog')).not.toBeNull()
  })

  it('edit: unwraps double-encoded lists; PUT repairs them; built-in note shown', async () => {
    setup()
    await flushPromises()
    await click('ai-registry-edit', 1)
    expect(q('ai-registry-dialog')!.textContent).toContain('Edit AI Service')
    expect(q('ai-registry-form-builtin-note')).toBeNull()
    expect((q('ai-registry-form-name') as HTMLInputElement).value).toBe('MyBot')
    await click('ai-registry-save')
    expect(h.put).toHaveBeenCalledWith(`${REG}/2`, {
      name: 'MyBot',
      description: 'OpenAI chat',
      category: 'code_assistant',
      riskLevel: 'high',
      accessMethod: 'web',
      allowed: false,
      status: 'learning',
      domains: ['mybot.io', 'api.mybot.io'],
      urlPatterns: ['*://mybot.io/*'],
      applicationNames: ['mybot.exe'],
      windowTitlePatterns: ['*MyBot*'],
    })
    // unchanged name: no duplicate scan
    expect(h.post.mock.calls.filter(([u, b]) => u === REG && !b?.sortBy)).toHaveLength(0)
    expect(h.success).toHaveBeenCalledWith('Service updated successfully', expect.anything())
  })

  it('edit built-in: lock note, still editable', async () => {
    setup()
    await flushPromises()
    await click('ai-registry-edit', 0)
    expect(q('ai-registry-form-builtin-note')!.textContent).toContain('Built-in service')
    expect((q('ai-registry-form-name') as HTMLInputElement).disabled).toBe(false)
  })

  it('edit: renaming to another service\'s name is refused', async () => {
    setup()
    await flushPromises()
    await click('ai-registry-edit', 1)
    await typeIn('ai-registry-form-name', 'ChatGPT')
    await click('ai-registry-save')
    expect(q('ai-registry-form-name-error')!.textContent).toContain('A service with this name already exists')
    expect(h.put).not.toHaveBeenCalled()
  })

  it('save is disabled while saving', async () => {
    setup()
    await flushPromises()
    let resolve!: (v: unknown) => void
    h.put.mockImplementation(() => new Promise((r) => { resolve = r }))
    await click('ai-registry-edit', 1)
    await click('ai-registry-save')
    expect((q('ai-registry-save') as HTMLButtonElement).disabled).toBe(true)
    await click('ai-registry-save')
    expect(h.put).toHaveBeenCalledTimes(1)
    resolve({ status: 1 })
    await flushPromises()
    expect(q('ai-registry-dialog')).toBeNull()
  })

  it('a non-1 reply shows its error and keeps the dialog', async () => {
    setup()
    await flushPromises()
    h.put.mockResolvedValue({ status: 0, error: 'nope' })
    await click('ai-registry-edit', 1)
    await click('ai-registry-save')
    expect(h.error).toHaveBeenCalledWith('nope', expect.anything())
    expect(q('ai-registry-dialog')).not.toBeNull()
  })
})

describe('AiRegistryTab: delete', () => {
  it('confirms with the name, deletes, toasts and reloads', async () => {
    setup()
    await flushPromises()
    h.confirm.mockResolvedValueOnce(false)
    await click('ai-registry-delete')
    expect(h.confirm).toHaveBeenCalledWith(expect.objectContaining({
      description: 'Are you sure you want to delete MyBot? This cannot be undone.', destructive: true,
    }))
    expect(h.del).not.toHaveBeenCalled()
    const n = listCalls().length
    h.confirm.mockResolvedValueOnce(true)
    await click('ai-registry-delete')
    expect(h.del).toHaveBeenCalledWith(`${REG}/2`)
    expect(h.success).toHaveBeenCalledWith('Service deleted successfully', expect.anything())
    expect(listCalls().length).toBe(n + 1)
  })

  it('a failed delete shows the server text', async () => {
    setup()
    await flushPromises()
    h.confirm.mockResolvedValue(true)
    h.del.mockRejectedValue(new AxiosError('x', 'ERR', undefined, undefined, {
      status: 400, data: { error: 'Cannot delete built-in services.' }, statusText: '', headers: {}, config: { headers: new AxiosHeaders() },
    }))
    await click('ai-registry-delete')
    expect(h.error).toHaveBeenCalledWith('Cannot delete built-in services.', expect.anything())
  })
})
