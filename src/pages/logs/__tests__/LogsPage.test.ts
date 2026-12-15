import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { AxiosError, AxiosHeaders } from 'axios'

const queryEvents = vi.fn()
vi.mock('@/api/events', () => ({ queryEvents: (...a: unknown[]) => queryEvents(...a) }))
const querySyslog = vi.fn()
const getLogFilters = vi.fn()
const listLogFiles = vi.fn()
vi.mock('@/api/logs', () => ({
  querySyslog: (...a: unknown[]) => querySyslog(...a),
  getLogFilters: (...a: unknown[]) => getLogFilters(...a),
  listLogFiles: (...a: unknown[]) => listLogFiles(...a),
  downloadLogFile: (p: string) => getBlob(`api/logs/files/${encodeURIComponent(p)}`),
  SYSLOG_TIMEOUT_MS: 60000,
}))
const getVersions = vi.fn()
vi.mock('@/api/versions', () => ({ getVersions: (...a: unknown[]) => getVersions(...a) }))
const getBlob = vi.fn()
vi.mock('@/api/client', () => ({ api: { getBlob: (...a: unknown[]) => getBlob(...a) } }))
const route = { name: 'Logs', fullPath: '/Logs', path: '/Logs', params: {} }
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => ({ push: vi.fn() }) }))
const toastError = vi.fn()
const toastSuccess = vi.fn()
vi.mock('vue-sonner', () => ({
  toast: Object.assign(vi.fn(), { error: (...a: unknown[]) => toastError(...a), success: (...a: unknown[]) => toastSuccess(...a) }),
}))

import LogsPage from '@/pages/logs/LogsPage.vue'
import MultiSelect from '@/components/app/MultiSelect.vue'
import DateRangeSelect from '@/components/app/DateRangeSelect.vue'
import i18n from '@/i18n'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import { usePageContextStore } from '@/stores/pageContext'
import { contextSections, expectNoPii } from '@/pages/__tests__/pageContextTestUtils'

const EV = {
  eventtype: 3, eventTypeStr: 'Login', category: 'AUTHENTICATION', categoryStr: 'Authentication',
  email: 'subj@nubo0.com', actor: 'actor@nubo0.com', extrainfo: 'logged in from 1.2.3.4', time: '2026-12-13T10:20:30.000Z', level: 'warn',
}
const TYPES = [
  { eventtype: 46, eventTypeStr: 'Login failed', category: 'SECURITY_INCIDENTS', categoryStr: 'Security Incidents' },
  { eventtype: 3, eventTypeStr: 'Login', category: 'AUTHENTICATION', categoryStr: 'Authentication' },
  { eventtype: 1, eventTypeStr: 'Create player', category: 'USER_MANAGEMENT', categoryStr: 'User Management' },
]

function httpError(status: number) {
  const e = new AxiosError('Request failed', 'ERR_BAD_REQUEST')
  e.response = { status, data: '', statusText: '', headers: {}, config: { headers: new AxiosHeaders() } }
  return e
}

let w: VueWrapper | undefined
async function mountPage(site = false) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.mainDomain = 'nubo0.com'
  s.email = 'admin@nubo0.com'
  s.permissions = site ? { '@/': 'rw' } : { '/': 'rw' }
  w = mount(LogsPage, {
    attachTo: document.body,
    global: { plugins: [pinia, i18n, [VueQueryPlugin, { queryClient: new QueryClient({ defaultOptions: { queries: { retry: false } } }) }]] },
  })
  await settle()
  return w
}
async function settle() {
  for (let i = 0; i < 4; i++) {
    await flushPromises()
    if (vi.isFakeTimers()) vi.advanceTimersByTime(1)
  }
}
const $ = (sel: string) => document.body.querySelector(sel) as HTMLElement | null
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)] as HTMLElement[]
const click = async (sel: string, init?: MouseEventInit) => {
  $(sel)!.dispatchEvent(new MouseEvent('click', { bubbles: true, ...init }))
  await settle()
}
type AnyW = VueWrapper<any> // eslint-disable-line @typescript-eslint/no-explicit-any
const multis = (p: VueWrapper) => p.findAllComponents(MultiSelect as never) as unknown as AnyW[]
const rangeSel = (p: VueWrapper) => p.findComponent(DateRangeSelect as never) as unknown as AnyW
const saved = () => JSON.parse(localStorage.getItem('page_data_Logs') ?? '{}')
const lastBody = (m: ReturnType<typeof vi.fn>) => m.mock.calls.at(-1)![0]

beforeEach(() => {
  localStorage.clear()
  document.body.innerHTML = ''
  for (const m of [queryEvents, querySyslog, getLogFilters, listLogFiles, getVersions, getBlob, toastError, toastSuccess]) m.mockReset()
  queryEvents.mockResolvedValue({ status: 1, events: [EV], total: 30, eventTypes: TYPES })
  querySyslog.mockResolvedValue({ status: 1, logs: [{ ID: 1, Time: '2026-12-13T10:00:00Z', LogLevel: 4, ServerName: 'srv1', ComponentType: 'gateway', Message: 'hello' }], count: 1 })
  getLogFilters.mockResolvedValue({ status: 1, ComponentType: [{ ComponentType: 'gateway' }, { ComponentType: '' }], ServerName: [{ ServerName: 'srv1' }] })
  listLogFiles.mockResolvedValue({ status: 1, files: [
    { path: 'b/second.log', size: 2048, sizeStr: '2 KB', lastModified: '2026-12-12T10:00:00Z' },
    { path: 'a/first.log', size: 10, sizeStr: '10 B', lastModified: '2026-12-13T10:00:00Z' },
  ] })
  getVersions.mockResolvedValue({ status: 1, results: [
    { componentName: 'mysql', componentIndex: 1, version: '8.0' },
    { componentName: 'gateway', componentIndex: 2, version: '3.1', buildTime: '2026-12-01T10:00:00Z' },
    { componentName: 'management', componentIndex: 1, version: '4.0' },
  ] })
  URL.createObjectURL = vi.fn(() => 'blob:x')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => {
  w?.unmount()
  w = undefined
  vi.useRealTimers()
})

describe('tabs and permissions (rulings §7.8-1/2)', () => {
  it('breadcrumbs follow a product name change', async () => {
    await mountPage(false)
    useSessionStore().productName = 'Acme'
    await settle()
    expect(useUiStore().breadcrumbs).toEqual([{ title: 'Acme', to: '/' }, { title: 'Logs', to: '/Logs' }])
  })
  it('a domain admin sees only Events and no site-only call is made, even with a stored site tab', async () => {
    localStorage.setItem('page_data_Logs', JSON.stringify({ tab: 1, search: 'boom' }))
    await mountPage(false)
    expect($$('[role="tab"]').map((b) => b.dataset.test)).toEqual(['logs-tab-events'])
    expect($('[data-test="logs-events-tab"]')).not.toBeNull()
    expect($('[data-test="logs-syslog-tab"]')).toBeNull()
    expect(getLogFilters).not.toHaveBeenCalled()
    expect(querySyslog).not.toHaveBeenCalled()
    expect(listLogFiles).not.toHaveBeenCalled()
    expect(getVersions).not.toHaveBeenCalled()
    await click('[data-test="logs-events-next"]')
    expect(saved().tab).toBe(0)
  })

  it('a site admin sees four tabs; getFilters runs only when Syslog first opens', async () => {
    await mountPage(true)
    expect($$('[role="tab"]').map((b) => b.dataset.test)).toEqual(['logs-tab-events', 'logs-tab-syslog', 'logs-tab-files', 'logs-tab-versions'])
    expect(getLogFilters).not.toHaveBeenCalled()
    await click('[data-test="logs-tab-syslog"]')
    expect(getLogFilters).toHaveBeenCalledTimes(1)
    expect(querySyslog).toHaveBeenCalledTimes(1)
    await click('[data-test="logs-tab-events"]')
    await click('[data-test="logs-tab-syslog"]')
    expect(getLogFilters).toHaveBeenCalledTimes(1)
    expect(saved().tab).toBe(1)
  })

  it('restores a site tab for a site admin', async () => {
    localStorage.setItem('page_data_Logs', JSON.stringify({ tab: 3 }))
    await mountPage(true)
    expect($('[data-test="logs-versions-tab"]')).not.toBeNull()
    expect(queryEvents).not.toHaveBeenCalled()
  })

  it('403 on Events → permission EmptyState', async () => {
    queryEvents.mockRejectedValue(httpError(403))
    await mountPage(false)
    expect($('[data-test="logs-events-gate-forbidden"]')).not.toBeNull()
    expect(toastError).not.toHaveBeenCalled()
  })

  it('a 404 on Events is an error toast, not the enterprise-module state', async () => {
    queryEvents.mockRejectedValue(httpError(404))
    await mountPage(false)
    expect($('[data-test="logs-events-gate-missing"]')).toBeNull()
    expect(toastError).toHaveBeenCalledWith('Error loading events: Request failed', { duration: 2000 })
  })
})

describe('Events', () => {
  it('loads once: 10/page, time DESC, last 24 hours as ISO, and renders the row', async () => {
    const before = Date.now()
    await mountPage()
    expect(queryEvents).toHaveBeenCalledTimes(1)
    const q = lastBody(queryEvents)
    expect(q).toMatchObject({ offset: 0, limit: 10, sortBy: 'time', sortDirection: 'DESC', eventtype: [], level: [], category: [], email: [], text: '' })
    const s = Date.parse(q.s)
    const e = Date.parse(q.e)
    expect(e).toBeGreaterThanOrEqual(before)
    expect(e - s).toBe(24 * 3600 * 1000)
    const row = $('[data-test="logs-events-row"]')!
    expect(row.textContent).toContain('Login')
    expect(row.textContent).toContain('actor@nubo0.com')
    expect(row.textContent).toContain('subj@nubo0.com')
    expect($('[data-test="logs-events-category-chip"]')!.textContent).toContain('Authentication')
    expect($('[data-test="logs-events-level-badge"]')!.dataset.level).toBe('warn')
    expect($('[data-test="logs-events-level-badge"]')!.textContent).toContain('Warning')
    expect($('[data-test="logs-events-time"]')!.getAttribute('title')).toContain('2026')
    expect($('[data-test="logs-events-info"]')!.getAttribute('title')).toBe('logged in from 1.2.3.4')
  })

  it('type options come from the first reply, sorted; categories from the reply', async () => {
    const page = await mountPage()
    const [type, , cat] = multis(page)
    expect((type!.props('options') as { label: string }[]).map((o) => o.label)).toEqual(['Create player', 'Login', 'Login failed'])
    expect((cat!.props('options') as { value: string }[]).map((o) => o.value)).toEqual(['AUTHENTICATION', 'SECURITY_INCIDENTS', 'USER_MANAGEMENT'])
  })

  it('category options come from the reply `categories` when present (all categories, sorted by label)', async () => {
    queryEvents.mockResolvedValue({
      status: 1, events: [EV], total: 30, eventTypes: TYPES,
      categories: [
        { category: 'USER_MANAGEMENT', categoryStr: 'User Management' },
        { category: 'SYSTEM', categoryStr: 'System' },
        { category: 'AUTHENTICATION', categoryStr: 'Authentication' },
        { category: 'DEVICE', categoryStr: '' },
      ],
    })
    const page = await mountPage()
    const cat = multis(page)[2]!
    expect(cat.props('options')).toEqual([
      { value: 'AUTHENTICATION', label: 'Authentication' },
      { value: 'DEVICE', label: 'DEVICE' },
      { value: 'SYSTEM', label: 'System' },
      { value: 'USER_MANAGEMENT', label: 'User Management' },
    ])
  })

  it('a filter change goes back to page 1 with exactly one fetch (rulings §7.8-3/4)', async () => {
    const page = await mountPage()
    await click('[data-test="logs-events-next"]')
    expect(lastBody(queryEvents).offset).toBe(10)
    const n = queryEvents.mock.calls.length
    multis(page)[1]!.vm.$emit('update:modelValue', ['err'])
    await settle()
    expect(queryEvents.mock.calls.length).toBe(n + 1)
    expect(lastBody(queryEvents)).toMatchObject({ offset: 0, level: ['err'] })
    expect(saved().eventsFilters.levels).toEqual(['err'])
  })

  it('Subject filter sends email[]; category and type too', async () => {
    const page = await mountPage()
    const [type, , cat, subj] = multis(page)
    expect(subj!.props('freeText')).toBe(true)
    subj!.vm.$emit('update:modelValue', ['u@nubo0.com'])
    await settle()
    type!.vm.$emit('update:modelValue', [46])
    await settle()
    cat!.vm.$emit('update:modelValue', ['SECURITY_INCIDENTS'])
    await settle()
    expect(lastBody(queryEvents)).toMatchObject({ email: ['u@nubo0.com'], eventtype: [46], category: ['SECURITY_INCIDENTS'] })
  })

  it('the events pager has first/last page buttons (GAP-B24)', async () => {
    await mountPage()
    expect($('[data-test="logs-events-first"]')).not.toBeNull()
    await click('[data-test="logs-events-last"]')
    expect(lastBody(queryEvents).offset).toBeGreaterThan(0)
    await click('[data-test="logs-events-first"]')
    expect(lastBody(queryEvents).offset).toBe(0)
  })

  it('an invalid custom range shows no "No events found" text (GAP-B25)', async () => {
    const page = await mountPage()
    rangeSel(page).vm.$emit('update:modelValue', { preset: 'custom', from: '2026-12-05', to: '2026-12-01' })
    await settle()
    expect($('[data-test="logs-events-row"]')).toBeNull()
    expect(document.body.textContent).not.toContain('No events found for the selected criteria')
  })

  it('range change → page 1, new bounds; a custom range sends start … end of day', async () => {
    const page = await mountPage()
    await click('[data-test="logs-events-next"]')
    rangeSel(page).vm.$emit('update:modelValue', { preset: 'custom', from: '2026-12-01', to: '2026-12-03' })
    await settle()
    const q = lastBody(queryEvents)
    expect(q.offset).toBe(0)
    expect(q.s).toBe(new Date(2026, 11, 1).toISOString())
    expect(q.e).toBe(new Date(2026, 11, 3, 23, 59, 59, 999).toISOString())
    expect(saved()).toMatchObject({ eventsSelectedDateRange: 'custom', eventsFromDate: '2026-12-01', eventsToDate: '2026-12-03' })
    // A preset keeps the custom days for the next custom pick.
    rangeSel(page).vm.$emit('update:modelValue', { preset: 'last7days', from: '2026-12-06', to: '2026-12-13' })
    await settle()
    expect(saved()).toMatchObject({ eventsSelectedDateRange: 'last7days', eventsFromDate: '2026-12-01' })
    const p = lastBody(queryEvents)
    expect(Date.parse(p.e) - Date.parse(p.s)).toBe(7 * 24 * 3600 * 1000)
  })

  it('search is debounced 500 ms, needs 2+ chars or empty, and resets the page', async () => {
    vi.useFakeTimers()
    await mountPage()
    await click('[data-test="logs-events-next"]')
    const n = queryEvents.mock.calls.length
    const input = $('[data-test="logs-events-search"]') as HTMLInputElement
    input.value = 'a'
    input.dispatchEvent(new Event('input'))
    await flushPromises()
    vi.advanceTimersByTime(600)
    await settle()
    expect(queryEvents.mock.calls.length).toBe(n)
    input.value = 'ab'
    input.dispatchEvent(new Event('input'))
    await flushPromises()
    vi.advanceTimersByTime(499)
    await flushPromises()
    expect(queryEvents.mock.calls.length).toBe(n)
    vi.advanceTimersByTime(1)
    await settle()
    expect(queryEvents.mock.calls.length).toBe(n + 1)
    expect(lastBody(queryEvents)).toMatchObject({ text: 'ab', offset: 0 })
  })

  it('single-column sort: a shift-click replaces the sort (ruling §7.8-6)', async () => {
    await mountPage()
    await click('[data-test="logs-events-sort-actor"]')
    expect(lastBody(queryEvents)).toMatchObject({ sortBy: 'actor' })
    await click('[data-test="logs-events-sort-level"]', { shiftKey: true })
    expect(lastBody(queryEvents)).toMatchObject({ sortBy: 'level' })
    expect(saved().eventsOptions.sortBy).toEqual(['level'])
    expect($('[data-test="logs-events-sort-eventTypeStr"]')).toBeNull()
    expect($('[data-test="logs-events-sort-extrainfo"]')).toBeNull()
  })

  it('Refresh refetches', async () => {
    await mountPage()
    await click('[data-test="logs-events-refresh"]')
    expect(queryEvents).toHaveBeenCalledTimes(2)
  })

  it('non-1 status → toast with the status', async () => {
    queryEvents.mockResolvedValue({ status: 0 })
    await mountPage()
    expect(toastError).toHaveBeenCalledWith('Failed to load events (status: 0)', { duration: 2000 })
  })

  it('details dialog shows actor, category and "Event type ID" (ruling §7.8-11)', async () => {
    await mountPage()
    await click('[data-test="logs-events-view"]')
    expect($('[data-test="logs-event-details"]')).not.toBeNull()
    expect($('[data-test="logs-event-details-actor"]')!.textContent).toContain('actor@nubo0.com')
    expect($('[data-test="logs-event-details-subject"]')!.textContent).toContain('subj@nubo0.com')
    expect($('[data-test="logs-event-details-category"]')!.textContent).toContain('Authentication')
    expect($('[data-test="logs-event-details-typeid"]')!.textContent).toContain('3')
    expect($('[data-test="logs-event-details"]')!.textContent).toContain('Event type ID')
    expect($('[data-test="logs-event-details-info"]')!.textContent).toContain('logged in from')
  })

  it('export saves JSON with actor, category and exported_by = admin email (ruling §7.8-12)', async () => {
    let blob: Blob | undefined
    URL.createObjectURL = vi.fn((b: Blob) => { blob = b; return 'blob:x' }) as typeof URL.createObjectURL
    let name = ''
    const orig = HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) { name = this.download }
    try {
      await mountPage()
      await click('[data-test="logs-events-export"]')
    } finally {
      HTMLAnchorElement.prototype.click = orig
    }
    const data = JSON.parse(await blob!.text())
    expect(data.event_info).toMatchObject({ actor: 'actor@nubo0.com', category: 'AUTHENTICATION', categoryStr: 'Authentication', email: 'subj@nubo0.com' })
    expect(data.metadata.exported_by).toBe('admin@nubo0.com')
    expect(name).toMatch(/^event-3-2026-12-13-\d\d-20-30\.json$/)
    // Revoked a second after the click (kit saveBlob), not right away.
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalled(), { timeout: 2000 })
    expect(toastSuccess).toHaveBeenCalledWith('Event data exported successfully', { duration: 2000 })
  })
})

describe('Events errors and paging (review fixes)', () => {
  it('a reply for a replaced key never toasts', async () => {
    let rejectFirst: (e: unknown) => void = () => {}
    queryEvents.mockImplementationOnce(() => new Promise((_, rej) => { rejectFirst = rej }))
    const page = await mountPage()
    multis(page)[1]!.vm.$emit('update:modelValue', ['err'])
    await settle()
    rejectFirst(httpError(500))
    await settle()
    expect(toastError).not.toHaveBeenCalled()
    expect($('[data-test="logs-events-error"]')).toBeNull()
  })

  it('a failure shows an in-tab error line with Retry instead of "No events found"', async () => {
    queryEvents.mockRejectedValueOnce(httpError(500))
    await mountPage()
    expect(toastError).toHaveBeenCalledTimes(1)
    expect($('[data-test="logs-events-error"]')!.textContent).toContain('Error loading events')
    expect(document.body.textContent).not.toContain('No events found for the selected criteria')
    await click('[data-test="logs-events-retry"]')
    expect(queryEvents).toHaveBeenCalledTimes(2)
    expect($('[data-test="logs-events-error"]')).toBeNull()
    expect($('[data-test="logs-events-row"]')).not.toBeNull()
  })

  it('a non-1 status also shows the error line', async () => {
    queryEvents.mockResolvedValueOnce({ status: 0 })
    await mountPage()
    expect($('[data-test="logs-events-error"]')!.textContent).toContain('Failed to load events (status: 0)')
  })

  it('a restored page past the last page is clamped once the total arrives', async () => {
    localStorage.setItem('page_data_Logs', JSON.stringify({ eventsOptions: { page: 5, itemsPerPage: 10, sortBy: ['time'], sortDesc: [true] } }))
    await mountPage()
    expect(queryEvents.mock.calls[0]![0].offset).toBe(40)
    expect(lastBody(queryEvents).offset).toBe(20)
    expect(saved().eventsOptions.page).toBe(3)
  })
})

describe('Syslog', () => {
  async function openSyslog() {
    await mountPage(true)
    await click('[data-test="logs-tab-syslog"]')
  }

  it('request: last 5 days in unix seconds, level 1000, aligned sort arrays; caption', async () => {
    const now = Date.now() / 1000
    await openSyslog()
    const q = lastBody(querySyslog)
    expect(q).toMatchObject({ offset: 0, limit: 10, sortBy: [], sortDesc: [], search: '', level: 1000 })
    expect(Math.abs(q.s - (now - 5 * 86400))).toBeLessThan(5)
    expect(q).not.toHaveProperty('comp')
    expect($('[data-test="logs-syslog-caption"]')!.textContent).toContain('Last 5 days')
    expect($('[data-test="logs-syslog-level-badge"]')!.textContent).toContain('Warning')
  })

  it('multi-sort sends arrays', async () => {
    await openSyslog()
    await click('[data-test="logs-syslog-sort-Time"]')
    await click('[data-test="logs-syslog-sort-ServerName"]', { shiftKey: true })
    const q = lastBody(querySyslog)
    expect(q.sortBy).toEqual(['Time', 'ServerName'])
    expect(q.sortDesc).toHaveLength(2)
  })

  it('toolbar filters: level / component / server, options from getFilters, page → 1', async () => {
    await openSyslog()
    const comp = $('[data-test="logs-syslog-comp"]') as HTMLSelectElement
    expect([...comp.options].map((o) => o.value)).toEqual(['', 'gateway'])
    const level = $('[data-test="logs-syslog-level"]') as HTMLSelectElement
    expect([...level.options].map((o) => o.value)).toEqual(['', '3', '4', '6', '7'])
    level.value = '3'
    level.dispatchEvent(new Event('change'))
    await settle()
    expect(lastBody(querySyslog)).toMatchObject({ level: '3', offset: 0 })
    comp.value = 'gateway'
    comp.dispatchEvent(new Event('change'))
    await settle()
    const server = $('[data-test="logs-syslog-server"]') as HTMLSelectElement
    server.value = 'srv1'
    server.dispatchEvent(new Event('change'))
    await settle()
    expect(lastBody(querySyslog)).toMatchObject({ level: '3', comp: 'gateway', serverName: 'srv1' })
    expect(saved()).toMatchObject({ logLevel: '3', comp: 'gateway', serverName: 'srv1' })
    level.value = ''
    level.dispatchEvent(new Event('change'))
    await settle()
    expect(lastBody(querySyslog).level).toBe(1000)
  })

  it('"All" sends limit 10000', async () => {
    localStorage.setItem('page_data_Logs', JSON.stringify({ tab: 1, options: { page: 1, itemsPerPage: -1, sortBy: [], sortDesc: [] } }))
    await mountPage(true)
    expect(lastBody(querySyslog).limit).toBe(10000)
  })

  it('a restored component / server missing from getFilters still shows as the selected option', async () => {
    localStorage.setItem('page_data_Logs', JSON.stringify({ tab: 1, comp: 'old-comp', serverName: 'old-srv' }))
    await mountPage(true)
    const comp = $('[data-test="logs-syslog-comp"]') as HTMLSelectElement
    expect([...comp.options].map((o) => o.value)).toContain('old-comp')
    expect(comp.value).toBe('old-comp')
    expect(($('[data-test="logs-syslog-server"]') as HTMLSelectElement).value).toBe('old-srv')
    expect(lastBody(querySyslog)).toMatchObject({ comp: 'old-comp', serverName: 'old-srv' })
  })

  it('GAP-B23: search fires at 2+ characters or empty (not at one), resetting the page', async () => {
    vi.useFakeTimers()
    querySyslog.mockResolvedValue({ status: 1, logs: [], count: 40 })
    await openSyslog()
    await click('[data-test="logs-syslog-next"]')
    const n = querySyslog.mock.calls.length
    const input = $('[data-test="logs-syslog-search"]') as HTMLInputElement
    input.value = 'x'
    input.dispatchEvent(new Event('input'))
    await flushPromises()
    vi.advanceTimersByTime(600)
    await settle()
    expect(querySyslog.mock.calls.length).toBe(n)
    input.value = 'xy'
    input.dispatchEvent(new Event('input'))
    await flushPromises()
    vi.advanceTimersByTime(300)
    await settle()
    expect(lastBody(querySyslog)).toMatchObject({ search: 'xy', offset: 0 })
    input.value = ''
    input.dispatchEvent(new Event('input'))
    await flushPromises()
    vi.advanceTimersByTime(300)
    await settle()
    expect(lastBody(querySyslog)).toMatchObject({ search: '', offset: 0 })
  })

  it('a restored page past the last page is clamped', async () => {
    localStorage.setItem('page_data_Logs', JSON.stringify({ tab: 1, options: { page: 4, itemsPerPage: 10, sortBy: [], sortDesc: [] } }))
    await mountPage(true)
    expect(lastBody(querySyslog).offset).toBe(0)
    expect(saved().options.page).toBe(1)
  })

  it('a timeout shows "The log server did not answer" (ruling §7.8-5/16)', async () => {
    querySyslog.mockRejectedValue(new AxiosError('timeout of 60000ms exceeded', 'ECONNABORTED'))
    await openSyslog()
    expect($('[data-test="logs-syslog-error"]')!.textContent).toContain('The log server did not answer')
  })

  it('non-1 status and other errors are shown; success clears them', async () => {
    querySyslog.mockResolvedValueOnce({ status: 0 })
    await openSyslog()
    expect($('[data-test="logs-syslog-error"]')!.textContent).toContain('Failed to load logs (status: 0)')
    querySyslog.mockRejectedValueOnce(httpError(500))
    const level = $('[data-test="logs-syslog-level"]') as HTMLSelectElement
    level.value = '4'
    level.dispatchEvent(new Event('change'))
    await settle()
    expect($('[data-test="logs-syslog-error"]')!.textContent).toContain('Error loading logs')
    level.value = '6'
    level.dispatchEvent(new Event('change'))
    await settle()
    expect($('[data-test="logs-syslog-error"]')).toBeNull()
  })
})

describe('Files', () => {
  it('lists files (size shows sizeStr, sorts by bytes)', async () => {
    await mountPage(true)
    await click('[data-test="logs-tab-files"]')
    expect($$('[data-test="logs-files-row"]').map((r) => r.textContent)).toEqual([
      expect.stringContaining('b/second.log'),
      expect.stringContaining('a/first.log'),
    ])
    expect($('[data-test="logs-files-row"]')!.textContent).toContain('2 KB')
    // first click: ascending (old admin parity), smallest first
    await click('[data-test="logs-files-sort-size"]')
    const order = $$('[data-test="logs-files-row"]').map((r) => r.textContent)
    expect(order[0]).toContain('a/first.log')
    await click('[data-test="logs-files-sort-size"]')
    expect($('[data-test="logs-files-row"]')!.textContent).toContain('b/second.log')
    expect(saved().fileOptions.sortBy).toEqual(['size'])
  })

  it('download icon and row click fetch the blob; a JSON error reply is a toast (ruling §7.8-17)', async () => {
    getBlob.mockResolvedValue({ blob: new Blob(['data']), headers: { 'content-type': 'application/octet-stream' } })
    await mountPage(true)
    await click('[data-test="logs-tab-files"]')
    await click('[data-test="logs-files-download"]')
    expect(getBlob).toHaveBeenCalledTimes(1)
    expect(getBlob).toHaveBeenCalledWith('api/logs/files/b%2Fsecond.log')
    expect(URL.createObjectURL).toHaveBeenCalled()
    await vi.waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalled(), { timeout: 2000 }) // revoked 1 s after the click (kit)
    getBlob.mockResolvedValue({ blob: new Blob([JSON.stringify({ status: 0, message: 'File not found' })], { type: 'application/json' }), headers: { 'content-type': 'application/json' } })
    await click('[data-test="logs-files-row"]')
    expect(getBlob).toHaveBeenCalledTimes(2)
    expect(toastError).toHaveBeenCalledWith('Download failed: File not found', { duration: 2000 })
    getBlob.mockRejectedValue(httpError(500))
    await click('[data-test="logs-files-download"]')
    expect(toastError).toHaveBeenLastCalledWith('Download failed', { duration: 2000 })
    // HTTP error whose JSON blob body the client parsed: the server message, not axios's English text.
    const withBody = httpError(404)
    withBody.response!.data = { status: 0, message: 'Log file not found' }
    getBlob.mockRejectedValue(withBody)
    await click('[data-test="logs-files-download"]')
    expect(toastError).toHaveBeenLastCalledWith('Download failed: Log file not found', { duration: 2000 })
  })

  it('status 2 → warning; other status → error; cleared when a later load succeeds (rulings §7.8-18/19/20)', async () => {
    listLogFiles.mockResolvedValueOnce({ status: 2 })
    await mountPage(true)
    await click('[data-test="logs-tab-files"]')
    expect($('[data-test="logs-files-warning"]')!.textContent).toContain('Logs download is disabled')
    listLogFiles.mockResolvedValueOnce({ status: 0, message: 'Broken' })
    await click('[data-test="logs-tab-events"]')
    await click('[data-test="logs-tab-files"]')
    expect($('[data-test="logs-files-error"]')!.textContent).toContain('Broken')
    // Versions are independent of the Files error.
    await click('[data-test="logs-tab-versions"]')
    expect($$('[data-test="logs-versions-row"]')).toHaveLength(3)
    await click('[data-test="logs-tab-files"]')
    expect($('[data-test="logs-files-error"]')).toBeNull()
    expect($$('[data-test="logs-files-row"]')).toHaveLength(2)
    expect(listLogFiles).toHaveBeenCalledTimes(3)
  })
})

describe('Versions', () => {
  it('sorted by component name with icons; no index for management/mysql; build time localized', async () => {
    await mountPage(true)
    await click('[data-test="logs-tab-versions"]')
    const rows = $$('[data-test="logs-versions-row"]')
    expect(rows.map((r) => r.querySelector('[data-test="logs-versions-name"]')!.textContent!.trim())).toEqual(['gateway', 'management', 'mysql'])
    const cells = (r: HTMLElement) => [...r.querySelectorAll('td')].map((c) => c.textContent!.trim())
    expect(cells(rows[0]!)[1]).toBe('2')
    expect(cells(rows[0]!)[3]).toContain('2026')
    expect(cells(rows[1]!)[1]).toBe('')
    expect(cells(rows[2]!)[1]).toBe('')
    expect(rows[2]!.querySelector('[data-icon="mysql"]')).not.toBeNull()
  })

  it('a failed load is shown in the tab', async () => {
    getVersions.mockResolvedValue({ status: 0 })
    await mountPage(true)
    await click('[data-test="logs-tab-versions"]')
    expect($('[data-test="logs-versions-error"]')).not.toBeNull()
  })
})

describe('Logs chat context', () => {
  it('domain admin: page + events sections only; unregistered on unmount', async () => {
    await mountPage()
    const secs = contextSections(route)
    expect(Object.keys(secs).sort()).toEqual(['events', 'page'])
    expect(secs.page).toEqual({ view: 'logs', tab: 'events', summary: { canViewSyslog: false, canViewFiles: false, canViewVersions: false } })
    expect(secs.events.summary).toEqual({ total: 30, page: 1, itemsPerPage: 10 })
    expect(secs.events.items.sample).toEqual([{
      time: EV.time, type: 'Login', category: 'Authentication', level: 'warn', actor: 'actor@nubo0.com', user: 'subj@nubo0.com', info: 'logged in from [ip]', // IPs in free text are masked centrally (lib/chatContext maskIps)
    }])
    expect(secs.events.filters).toMatchObject({ levels: [], eventTypes: [], categories: [], userEmails: [], search: '' })
    expectNoPii(secs)
    w!.unmount()
    w = undefined
    expect(usePageContextStore().size()).toBe(0)
  })

  it('events sample is capped at 5', async () => {
    queryEvents.mockResolvedValue({ status: 1, events: Array.from({ length: 8 }, () => EV), total: 8, eventTypes: TYPES })
    await mountPage()
    expect(contextSections(route).events.items).toMatchObject({ total: 8 })
    expect(contextSections(route).events.items.sample).toHaveLength(5)
  })

  it('site admin: syslog, files and versions sections only while their tab is rendered', async () => {
    await mountPage(true)
    expect(contextSections(route).page.summary.canViewSyslog).toBe(true)
    await click('[data-test="logs-tab-syslog"]')
    let secs = contextSections(route)
    expect(secs.events).toBeUndefined()
    expect(secs.syslog.items.sample).toEqual([{ time: '2026-12-13T10:00:00Z', level: 'Warning', component: 'gateway', message: 'hello' }])
    expect(secs.syslog.filters).toEqual({ search: '', level: '', component: '', serverName: '' })
    await click('[data-test="logs-tab-files"]')
    secs = contextSections(route)
    expect(secs.syslog).toBeUndefined()
    expect(secs.files.items.sample.map((f: { path: string }) => f.path)).toEqual(['a/first.log', 'b/second.log'])
    expect(secs.files.items.sample[0]).toEqual({ path: 'a/first.log', size: '10 B', lastModified: '2026-12-13T10:00:00Z' })
    await click('[data-test="logs-tab-versions"]')
    secs = contextSections(route)
    expect(secs.files).toBeUndefined()
    expect(secs.versions.items.sample).toContainEqual({ name: 'gateway', index: 2, version: '3.1', buildTime: '2026-12-01T10:00:00Z' })
    expect(secs.versions.items.sample).toContainEqual({ name: 'mysql', index: null, version: '8.0', buildTime: null })
    expectNoPii(secs)
  })
})
