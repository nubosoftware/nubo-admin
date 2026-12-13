import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { AxiosError, AxiosHeaders } from 'axios'

const h = vi.hoisted(() => ({
  push: vi.fn(),
  post: vi.fn(),
  route: { name: 'AIUsage', fullPath: '/AIUsage', path: '/AIUsage', params: {} },
}))
vi.mock('vue-router', () => ({ useRoute: () => h.route, useRouter: () => ({ push: h.push }) }))
// The real API module over a mocked client: the assertions are on the request bodies the server gets (B9).
vi.mock('@/api/client', () => ({ api: { post: (...a: unknown[]) => h.post(...a), get: vi.fn(), put: vi.fn(), del: vi.fn() } }))
const toastError = vi.fn()
const toastSuccess = vi.fn()
vi.mock('vue-sonner', () => ({
  toast: Object.assign(vi.fn(), { error: (...a: unknown[]) => toastError(...a), success: (...a: unknown[]) => toastSuccess(...a) }),
}))
const saveBlob = vi.fn()
vi.mock('@/lib/download', () => ({ saveBlob: (...a: unknown[]) => saveBlob(...a) }))

import AiUsagePage from '@/pages/aiUsage/AiUsagePage.vue'
import DateRangeSelect from '@/components/app/DateRangeSelect.vue'
import RangeSlider from '@/components/app/RangeSlider.vue'
import i18n from '@/i18n'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import { usePageContextStore } from '@/stores/pageContext'

const SESSION_ROW = {
  id: 'r1', session_id: 'abcdef1234567890', ai_service_name: 'ChatGPT', service_type: 'web',
  service_url: 'https://chat.openai.com/c/1', detection_method: 'url_pattern', detection_confidence: 0.87,
  first_detected: '2026-12-13T10:00:00.000Z', last_detected: '2026-12-13T11:02:03.000Z', interaction_count: 7,
  risk_level: 'high', risk_factors: '["pasted source code"]', maindomain: 'nubo0.com',
  session: { email: 'user@nubo0.com', deviceId: 'dev-1', deviceTitle: 'Pixel 8' }, createdAt: '2026-12-13T10:00:00Z', updatedAt: '2026-12-13T11:00:00Z',
}
const VIOLATION = {
  id: 5, session_id: 's-2', detected_at: '2026-12-13T09:00:00Z', violation_type: 'shadow_ai', service_name: 'DeepSeek',
  risk_level: 'critical', is_authorized: 0, evidence: ['typed a secret', 'url deepseek.com'], policy_violation_details: 'Unapproved AI tool',
  maindomain: 'nubo0.com', session: { email: 'v@nubo0.com', deviceTitle: 'Tab' }, createdAt: '', updatedAt: '',
}
const PROMPT = {
  id: 6, session_id: null, detected_at: '2026-12-13T09:00:00Z', ai_service: 'Claude', prompt_summary: 'Summarise the Q3 report',
  prompt_type: 'analysis', risk_level: 'medium', policy_compliance: 'needs_review', contains_sensitive_data: 1,
  risk_factors: null, reasoning: 'Report contains revenue', maindomain: 'nubo0.com', session: null, createdAt: '', updatedAt: '',
}
const EXPOSURE = {
  id: 7, session_id: 's-3', detected_at: '2026-12-13T09:00:00Z', data_type: 'api_keys', ai_service: 'ChatGPT',
  exposure_method: 'copy_paste', risk_level: 'high', confidence: '0.65', content_hash: 'abc123', mitigation_suggested: null,
  maindomain: 'nubo0.com', session: { email: 'e@nubo0.com' }, createdAt: '', updatedAt: '',
}

let names: string[] = ['ChatGPT', 'Claude']
function reply(url: string, body: Record<string, unknown>) {
  if (url === 'api/ai-service-registry') return { status: 1, count: names.length, services: names.map((name, id) => ({ id, name })) }
  if (url === 'api/ai-usage-sessions') return { status: 1, count: 30, sessions: [SESSION_ROW] }
  if (url === 'api/ai-policy-violations') return { status: 1, count: 1, violations: [VIOLATION] }
  if (url === 'api/ai-prompt-analysis') return { status: 1, count: 1, analyses: [PROMPT] }
  if (url === 'api/ai-sensitive-exposures') return { status: 1, count: 1, exposures: [EXPOSURE] }
  throw new Error(`unexpected ${url} ${JSON.stringify(body)}`)
}

function httpError(status: number, data: unknown = '') {
  const e = new AxiosError('Request failed', 'ERR_BAD_REQUEST')
  e.response = { status, data, statusText: '', headers: {}, config: { headers: new AxiosHeaders() } }
  return e
}

let w: VueWrapper | undefined
async function mountPage({ plugin = true, perms = { '@/': 'rw' } as Record<string, string> } = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.mainDomain = 'nubo0.com'
  s.email = 'admin@nubo0.com'
  s.permissions = perms
  s.activePlugins = plugin ? ['session-monitor'] : []
  w = mount(AiUsagePage, {
    attachTo: document.body,
    global: { plugins: [pinia, i18n, [VueQueryPlugin, { queryClient: new QueryClient({ defaultOptions: { queries: { retry: false } } }) }]] },
  })
  await settle()
  return w
}
async function settle() {
  for (let i = 0; i < 5; i++) {
    await flushPromises()
    await new Promise((r) => setTimeout(r, 0))
  }
}
const $ = (sel: string) => document.body.querySelector(sel) as HTMLElement | null
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)] as HTMLElement[]
const click = async (sel: string) => {
  $(sel)!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await settle()
}
async function select(sel: string, value: string) {
  const el = $(sel) as HTMLSelectElement
  el.value = value
  el.dispatchEvent(new Event('change'))
  await settle()
}
const calls = (url: string) => h.post.mock.calls.filter((c) => c[0] === url).map((c) => c[1] as Record<string, unknown>)
const last = (url: string) => calls(url).at(-1)!
const saved = () => JSON.parse(localStorage.getItem('page_data_AIUsageMonitor') ?? '{}')
type AnyW = VueWrapper<any> // eslint-disable-line @typescript-eslint/no-explicit-any

beforeEach(() => {
  localStorage.clear()
  document.body.innerHTML = ''
  names = ['ChatGPT', 'Claude']
  for (const m of [h.push, h.post, toastError, toastSuccess, saveBlob]) m.mockReset()
  h.post.mockImplementation(async (url: string, body: Record<string, unknown>) => reply(url, body))
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver
})
afterEach(() => {
  w?.unmount()
  w = undefined
})

describe('shell', () => {
  it('without the plugin: EmptyState, no API calls', async () => {
    await mountPage({ plugin: false })
    expect($('[data-test="ai-usage-gate-inactive"]')).not.toBeNull()
    expect($('[data-test="ai-tab"]')).toBeNull()
    expect(h.post).not.toHaveBeenCalled()
  })

  it('a non-site-admin: the forbidden state and no API calls (not even the service names)', async () => {
    await mountPage({ perms: { '/': 'rw' } })
    expect($('[data-test="ai-usage-gate-forbidden"]')).not.toBeNull()
    expect($('[data-test="ai-tab"]')).toBeNull()
    expect(h.post).not.toHaveBeenCalled()
  })

  it('six tabs, breadcrumbs, Sessions by default with the Last 24 hours range and no search box (B8)', async () => {
    const before = Date.now()
    await mountPage()
    expect($$('[role="tab"]').map((b) => b.textContent?.trim())).toEqual(
      ['Sessions', 'Policy violations', 'Prompt analysis', 'Sensitive exposures', 'Service registry', 'Settings'],
    )
    expect(useUiStore().breadcrumbs.at(-1)).toEqual({ title: 'AI Usage Monitor', to: '/AIUsage' })
    expect($('[data-test="ai-sessions-tab"]')).not.toBeNull()
    expect($('input[type="search"], [data-test$="-search"]')).toBeNull()
    expect($('[data-test="ai-range-caption"]')).toBeNull()
    expect(calls('api/ai-usage-sessions')).toHaveLength(1)
    const b = last('api/ai-usage-sessions')
    expect(b).not.toHaveProperty('search')
    expect(b).toMatchObject({ offset: 0, limit: 10, sortBy: [], sortDesc: [] })
    const span = Date.parse(b.to as string) - Date.parse(b.from as string)
    expect(span).toBe(24 * 3600 * 1000)
    expect(Date.parse(b.to as string)).toBeGreaterThanOrEqual(before - 1000)
  })

  it('the range shows on tabs 1–4 with the caption on 2–4, hidden on Registry and Settings; tab saved as its index', async () => {
    await mountPage()
    await click('[data-test="ai-tab-violations"]')
    expect($('[data-test="ai-range-caption"]')?.textContent).toContain('Shows findings up to the end of the range')
    expect(saved().tab).toBe(1)
    await click('[data-test="ai-tab-registry"]')
    expect($('[data-test="ai-toolbar"]')).toBeNull()
    expect($('[data-test="ai-usage-registry"]')).not.toBeNull()
    await click('[data-test="ai-tab-settings"]')
    expect($('[data-test="ai-usage-settings"]')).not.toBeNull()
    expect(saved().tab).toBe(5)
  })

  it('a range change resets every findings tab to page 1 and refetches once', async () => {
    localStorage.setItem('page_data_AIUsageMonitor', JSON.stringify({ usageSessionOptions: { page: 2, itemsPerPage: 10, sortBy: [], sortDesc: [] }, violationOptions: { page: 3, itemsPerPage: 10, sortBy: [], sortDesc: [] } }))
    await mountPage()
    expect(last('api/ai-usage-sessions').offset).toBe(10)
    const n = calls('api/ai-usage-sessions').length
    ;(w!.findComponent(DateRangeSelect as never) as unknown as AnyW).vm.$emit('update:modelValue', { preset: 'last7days' })
    await settle()
    expect(calls('api/ai-usage-sessions')).toHaveLength(n + 1)
    const b = last('api/ai-usage-sessions')
    expect(b.offset).toBe(0)
    expect(Date.parse(b.to as string) - Date.parse(b.from as string)).toBe(7 * 24 * 3600 * 1000)
    expect(saved()).toMatchObject({ selectedDateRange: 'last7days', violationOptions: { page: 1 } })
  })

  it('restores sanitised state: stored computed sort keys are dropped (never sent)', async () => {
    localStorage.setItem('page_data_AIUsageMonitor', JSON.stringify({ tab: 0, usageSessionOptions: { page: 1, itemsPerPage: 20, sortBy: ['user', 'duration', 'risk_level'], sortDesc: [true, true, true] } }))
    await mountPage()
    expect(last('api/ai-usage-sessions')).toMatchObject({ limit: 20, sortBy: ['risk_level'], sortDesc: [true] })
  })
})

describe('sessions tab', () => {
  it('only real columns are sortable', async () => {
    await mountPage()
    const sortable = $$('[data-test^="ai-sessions-sort-"]').map((b) => b.dataset.test!.replace('ai-sessions-sort-', ''))
    expect(sortable).toEqual(['first_detected', 'ai_service_name', 'service_type', 'interaction_count', 'risk_level'])
    await click('[data-test="ai-sessions-sort-interaction_count"]')
    expect(last('api/ai-usage-sessions')).toMatchObject({ sortBy: ['interaction_count'] })
  })

  it('filters send the real enum values and reset the page (one fetch each); service names come from the registry', async () => {
    localStorage.setItem('page_data_AIUsageMonitor', JSON.stringify({ usageSessionOptions: { page: 2, itemsPerPage: 10, sortBy: [], sortDesc: [] } }))
    await mountPage()
    const opts = [...($('[data-test="ai-sessions-filter-service"]') as HTMLSelectElement).options].map((o) => o.value)
    expect(opts).toEqual(['', 'ChatGPT', 'Claude'])
    const types = [...($('[data-test="ai-sessions-filter-type"]') as HTMLSelectElement).options].map((o) => o.value)
    expect(types).toEqual(['', 'web', 'application', 'extension', 'api', 'unknown'])
    const n = calls('api/ai-usage-sessions').length
    await select('[data-test="ai-sessions-filter-type"]', 'extension')
    expect(calls('api/ai-usage-sessions')).toHaveLength(n + 1)
    expect(last('api/ai-usage-sessions')).toMatchObject({ offset: 0, service_type: 'extension' })
    await select('[data-test="ai-sessions-filter-service"]', 'Claude')
    await select('[data-test="ai-sessions-filter-risk"]', 'critical')
    const b = last('api/ai-usage-sessions')
    expect(b).toMatchObject({ ai_service: 'Claude', service_type: 'extension', risk_level: 'critical' })
    await select('[data-test="ai-sessions-filter-risk"]', '')
    expect(last('api/ai-usage-sessions')).not.toHaveProperty('risk_level')
    expect(saved().sessionFilters).toEqual({ ai_service: 'Claude', service_type: 'extension', risk_level: '' })
  })

  it('an empty registry leaves the AI Service filter disabled with only "All"', async () => {
    names = []
    await mountPage()
    const el = $('[data-test="ai-sessions-filter-service"]') as HTMLSelectElement
    expect(el.disabled).toBe(true)
    expect(el.options).toHaveLength(1)
    expect($$('[data-test="ai-sessions-row"]')).toHaveLength(1)
  })

  it('cells: tone badges, duration, session link button → SessionView without opening the dialog', async () => {
    await mountPage()
    expect($('[data-test="ai-sessions-risk"]')?.dataset.value).toBe('high')
    expect($('[data-test="ai-sessions-type"]')?.textContent?.trim()).toBe('Web')
    expect($('[data-test="ai-sessions-row"]')?.textContent).toContain('1h 2m 3s')
    const link = $('[data-test="ai-session-link"]')!
    expect(link.textContent?.trim()).toBe('abcdef12…')
    await click('[data-test="ai-session-link"]')
    expect(h.push).toHaveBeenCalledWith({ name: 'SessionView', params: { id: 'abcdef1234567890' } })
    expect($('[data-test="ai-session-details"]')).toBeNull()
  })

  it('row click opens the details dialog (no navigation); Esc closes it', async () => {
    await mountPage()
    await click('[data-test="ai-sessions-row"]')
    expect(h.push).not.toHaveBeenCalled()
    const d = $('[data-test="ai-session-details"]')!
    expect(d.textContent).toContain('pasted source code')
    expect(d.textContent).toContain('dev-1')
    expect($('[data-test="ai-session-details-confidence-label"]')?.textContent).toBe('87%')
    const a = $('[data-test="ai-session-details-url"]') as HTMLAnchorElement
    expect(a.getAttribute('rel')).toBe('noopener noreferrer')
    expect(a.getAttribute('target')).toBe('_blank')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    ;(document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await settle()
    expect($('[data-test="ai-session-details"]')).toBeNull()
  })

  it('a non-http service URL is shown as text, never a link', async () => {
    h.post.mockImplementation(async (url: string, body: Record<string, unknown>) =>
      url === 'api/ai-usage-sessions' ? { status: 1, count: 1, sessions: [{ ...SESSION_ROW, service_url: 'javascript:alert(1)' }] } : reply(url, body))
    await mountPage()
    await click('[data-test="ai-sessions-view"]')
    expect($('[data-test="ai-session-details-url"]')).toBeNull()
    expect($('[data-test="ai-session-details-url-text"]')?.textContent).toBe('javascript:alert(1)')
  })

  it('export (row and dialog) saves JSON with exported_by = the admin e-mail', async () => {
    await mountPage()
    await click('[data-test="ai-sessions-export"]')
    expect(saveBlob).toHaveBeenCalledTimes(1)
    const [blob, name] = saveBlob.mock.calls[0]!
    expect(name).toMatch(/^ai-session-abcdef1234567890-\d{4}-\d\d-\d\d-\d\d-\d\d-\d\d\.json$/)
    const json = JSON.parse(await (blob as Blob).text())
    expect(json.metadata.exported_by).toBe('admin@nubo0.com')
    expect(json.session_info.ai_service_name).toBe('ChatGPT')
    expect(toastSuccess).toHaveBeenCalled()
    expect($('[data-test="ai-session-details"]')).toBeNull()
    await click('[data-test="ai-sessions-row"]')
    await click('[data-test="ai-session-details-export"]')
    expect(saveBlob).toHaveBeenCalledTimes(2)
  })

  it('a server error shows the plugin {error} text with Retry in the tab only (no toast); a 404 → the plugin EmptyState', async () => {
    h.post.mockImplementation(async (url: string, body: Record<string, unknown>) => {
      if (url === 'api/ai-usage-sessions') throw httpError(500, { error: 'table missing' })
      return reply(url, body)
    })
    await mountPage()
    expect($('[data-test="ai-sessions-error"]')?.textContent).toContain('table missing')
    expect(toastError).not.toHaveBeenCalled()
    h.post.mockImplementation(async (url: string, body: Record<string, unknown>) => {
      if (url === 'api/ai-usage-sessions') throw httpError(404)
      return reply(url, body)
    })
    await click('[data-test="ai-sessions-error-retry"]')
    expect($('[data-test="ai-sessions-gate-inactive"]')).not.toBeNull()
  })
})

describe('findings errors (M1)', () => {
  it('a failed load (new filter or Refresh) shows no stale rows and total 0', async () => {
    await mountPage()
    expect($$('[data-test="ai-sessions-row"]').length).toBeGreaterThan(0)
    h.post.mockImplementation(async (url: string, body: Record<string, unknown>) => {
      if (url === 'api/ai-usage-sessions') throw httpError(500, { error: 'boom' })
      return reply(url, body)
    })
    await select('[data-test="ai-sessions-filter-risk"]', 'high')
    expect($('[data-test="ai-sessions-error"]')?.textContent).toContain('boom')
    expect($$('[data-test="ai-sessions-row"]')).toHaveLength(0)
    await select('[data-test="ai-sessions-filter-risk"]', '')
    h.post.mockImplementation(async (url: string, body: Record<string, unknown>) => reply(url, body))
    await click('[data-test="ai-sessions-refresh"]')
    expect($$('[data-test="ai-sessions-row"]').length).toBeGreaterThan(0)
    h.post.mockImplementation(async (url: string, body: Record<string, unknown>) => {
      if (url === 'api/ai-usage-sessions') throw httpError(500, { error: 'boom' })
      return reply(url, body)
    })
    await click('[data-test="ai-sessions-refresh"]')
    expect($('[data-test="ai-sessions-error"]')?.textContent).toContain('boom')
    expect($$('[data-test="ai-sessions-row"]')).toHaveLength(0)
    expect(JSON.stringify(usePageContextStore().snapshot(h.route as never, { org: { mainDomain: 'nubo0.com', orgName: 'Org' }, admin: { siteAdmin: true, perms: [] }, routes: [] }).page.sections)).toContain('"total":0')
  })
})

describe('findings tabs (B9 bodies)', () => {
  it('violations: enum filter values, no is_authorized, columns sortable per the whitelist', async () => {
    await mountPage()
    await click('[data-test="ai-tab-violations"]')
    const types = [...($('[data-test="ai-violations-filter-type"]') as HTMLSelectElement).options].map((o) => o.value)
    expect(types).toEqual(['', 'shadow_ai', 'unauthorized_service', 'data_exposure', 'policy_breach'])
    expect($('[data-test="ai-violations-filter-auth"]')).toBeNull()
    await select('[data-test="ai-violations-filter-type"]', 'unauthorized_service')
    await select('[data-test="ai-violations-filter-service"]', 'ChatGPT')
    const b = last('api/ai-policy-violations')
    expect(b).toMatchObject({ violation_type: 'unauthorized_service', service_name: 'ChatGPT', offset: 0 })
    expect(b).not.toHaveProperty('is_authorized')
    expect(b).not.toHaveProperty('search')
    expect($$('[data-test^="ai-violations-sort-"]').map((x) => x.dataset.test)).toEqual([
      'ai-violations-sort-detected_at', 'ai-violations-sort-violation_type', 'ai-violations-sort-service_name', 'ai-violations-sort-risk_level',
    ])
    expect($('[data-test="ai-violations-auth"]')?.textContent?.trim()).toBe('Unauthorized')
    expect($('[data-test="ai-violations-evidence"]')?.textContent).toContain('2')
  })

  it('violation details dialog: evidence list and View Full Session', async () => {
    await mountPage()
    await click('[data-test="ai-tab-violations"]')
    await click('[data-test="ai-violations-row"]')
    expect($('[data-test="ai-violation-details-evidence"]')?.textContent).toContain('typed a secret')
    await click('[data-test="ai-violation-details-view-session"]')
    expect(h.push).toHaveBeenCalledWith({ name: 'SessionView', params: { id: 's-2' } })
  })

  it('prompts: no contains_sensitive_data until chosen, then the strings true/false; compliance offers all 4', async () => {
    await mountPage()
    await click('[data-test="ai-tab-prompts"]')
    expect(last('api/ai-prompt-analysis')).not.toHaveProperty('contains_sensitive_data')
    const comp = [...($('[data-test="ai-prompts-filter-compliance"]') as HTMLSelectElement).options].map((o) => o.value)
    expect(comp).toEqual(['', 'compliant', 'violation', 'needs_review', 'unknown'])
    await select('[data-test="ai-prompts-filter-sensitive"]', 'true')
    expect(last('api/ai-prompt-analysis').contains_sensitive_data).toBe('true')
    await select('[data-test="ai-prompts-filter-sensitive"]', 'false')
    expect(last('api/ai-prompt-analysis').contains_sensitive_data).toBe('false')
    await select('[data-test="ai-prompts-filter-compliance"]', 'violation')
    await select('[data-test="ai-prompts-filter-type"]', 'code_generation')
    expect(last('api/ai-prompt-analysis')).toMatchObject({ policy_compliance: 'violation', prompt_type: 'code_generation' })
    expect($('[data-test="ai-prompts-sensitive"]')?.textContent?.trim()).toBe('Sensitive')
    expect($('[data-test="ai-prompts-compliance"]')?.dataset.value).toBe('needs_review')
    expect($('[data-test="ai-session-link-none"]')).not.toBeNull()
  })

  it('prompt details: no View Full Session without a session; reasoning shown', async () => {
    await mountPage()
    await click('[data-test="ai-tab-prompts"]')
    await click('[data-test="ai-prompts-view"]')
    expect($('[data-test="ai-prompt-details-reasoning"]')?.textContent).toContain('Report contains revenue')
    expect($('[data-test="ai-prompt-details-view-session"]')).toBeNull()
  })

  it('exposures: confidence slider 0–100 → 0–1 bounds; meter cells; enum filters', async () => {
    await mountPage()
    await click('[data-test="ai-tab-exposures"]')
    const first = last('api/ai-sensitive-exposures')
    expect(first).not.toHaveProperty('min_confidence')
    expect(first).not.toHaveProperty('max_confidence')
    ;(w!.findComponent(RangeSlider as never) as unknown as AnyW).vm.$emit('update:modelValue', [40, 90])
    await settle()
    expect(last('api/ai-sensitive-exposures')).toMatchObject({ min_confidence: 0.4, max_confidence: 0.9, offset: 0 })
    await select('[data-test="ai-exposures-filter-type"]', 'api_keys')
    await select('[data-test="ai-exposures-filter-method"]', 'copy_paste')
    expect(last('api/ai-sensitive-exposures')).toMatchObject({ data_type: 'api_keys', exposure_method: 'copy_paste' })
    expect($('[data-test="ai-exposures-confidence-label"]')?.textContent).toBe('65%')
    expect($('[data-test="ai-exposures-type"]')?.dataset.value).toBe('api_keys')
    expect(saved().exposureFilters.confidence).toEqual([40, 90])
    await click('[data-test="ai-exposures-row"]')
    expect($('[data-test="ai-exposure-details-hash"]')?.textContent).toContain('abc123')
  })

  it('each tab shows its empty state', async () => {
    h.post.mockImplementation(async (url: string) =>
      url === 'api/ai-service-registry' ? { status: 1, count: 0, services: [] } : { status: 1, count: 0, sessions: [], violations: [], analyses: [], exposures: [] })
    await mountPage()
    expect($('[data-test="ai-sessions-empty"]')?.textContent).toContain('No AI usage sessions found')
    await click('[data-test="ai-tab-exposures"]')
    expect($('[data-test="ai-exposures-empty"]')?.textContent).toContain('No sensitive exposures found')
  })
})

describe('page context', () => {
  const extras = { org: { mainDomain: 'nubo0.com', orgName: 'Org' }, admin: { siteAdmin: true, perms: [] }, routes: [] }
  it('page section + the current tab section with filters, total and a non-sensitive sample', async () => {
    await mountPage()
    await click('[data-test="ai-tab-prompts"]')
    await select('[data-test="ai-prompts-filter-sensitive"]', 'true')
    const snap = usePageContextStore().snapshot(h.route, extras)
    const s = snap.page.sections as Record<string, Record<string, unknown>>
    expect(s.page).toMatchObject({ tab: 'prompts', summary: { currentTab: 'prompts' } })
    expect(s.sessions).toBeUndefined()
    expect(s.prompts).toMatchObject({ tab: 'prompts', filters: { contains_sensitive_data: 'true' }, items: { kind: 'prompts', total: 1 } })
    expect((s.prompts!.dateRange as Record<string, unknown>).preset).toBe('last24hours')
    const row = (s.prompts!.items as { sample: Record<string, unknown>[] }).sample[0]!
    expect(row).toMatchObject({ service: 'Claude', userEmail: '', risk: 'medium', type: 'analysis', detected: PROMPT.detected_at })
    expect(JSON.stringify(s.prompts)).not.toContain('Summarise the Q3 report')
    expect(JSON.stringify(s.prompts)).not.toContain('revenue')
  })
})
