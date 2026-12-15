/* eslint-disable vue/one-component-per-file, vue/require-default-prop -- test stubs for the chart and range control */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { AxiosError, AxiosHeaders } from 'axios'
import { addMonths, format } from 'date-fns'

const h = vi.hoisted(() => ({
  getReport: vi.fn(),
  push: vi.fn(),
  downloadCsv: vi.fn(),
  route: { params: {} as Record<string, string> },
}))
vi.mock('@/api/reports', () => ({ getReport: (...a: unknown[]) => h.getReport(...a) }))
vi.mock('vue-router', async () => {
  const { reactive } = await import('vue')
  h.route = reactive(h.route)
  return { useRoute: () => h.route, useRouter: () => ({ push: h.push, replace: h.push }) }
})
vi.mock('@/lib/csv', async (orig) => ({ ...(await orig<typeof import('@/lib/csv')>()), downloadCsv: h.downloadCsv }))
// jsdom has no SVG layout: the chart is a stub exposing its props.
vi.mock('@/components/app/BarChart.vue', async () => {
  const { defineComponent, h: hh } = await import('vue')
  return {
    default: defineComponent({
      props: { labels: Array, values: Array, seriesLabel: String, dataTest: String },
      setup: (p) => () => hh('div', { 'data-test': p.dataTest, 'data-chart': JSON.stringify({ labels: p.labels, values: p.values, seriesLabel: p.seriesLabel }) }),
    }),
  }
})
// The kit's range control is tested by the kit; here a stub that the tests drive through its v-model.
vi.mock('@/components/app/DateRangeSelect.vue', async () => {
  const { defineComponent, h: hh } = await import('vue')
  return {
    default: defineComponent({
      name: 'DateRangeSelect',
      props: { modelValue: Object, presets: Array, dataTest: String },
      emits: ['update:modelValue'],
      setup: (p) => () => hh('div', { 'data-test': `${p.dataTest}-preset`, 'data-value': JSON.stringify(p.modelValue) }),
    }),
  }
})

import ReportPage from '@/pages/reports/ReportPage.vue'
import ReportsPage from '@/pages/reports/ReportsPage.vue'
import i18n from '@/i18n'
import { reportsPresets } from '@/lib/dateRanges'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'

enableAutoUnmount(afterEach)
const iso = (d: Date) => format(d, 'yyyy-MM-dd')
const ok = (headers: string[], values: unknown[][]) => ({ status: '1', headers, values, headersSize: headers.length })

function setup(params: Record<string, string>, enterprise = true) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.edition = enterprise ? 'enterprise' : 'standard'
  s.productName = 'Nubo'
  h.route.params = params
  return pinia
}
async function mountPage(comp: object, params: Record<string, string>, enterprise = true) {
  const pinia = setup(params, enterprise)
  const w = mount(comp, {
    attachTo: document.body,
    global: { plugins: [pinia, i18n, [VueQueryPlugin, { queryClient: new QueryClient({ defaultOptions: { queries: { retry: false } } }) }]] },
  })
  await flushPromises()
  return w
}
const cells = (w: VueWrapper) => w.findAll('[data-test="report-table-row"]').map((r) => r.findAll('td').map((c) => c.text()))
const headerTexts = (w: VueWrapper) => w.findAll('th').map((c) => c.text())
const typeSearch = async (w: VueWrapper, v: string) => {
  vi.useFakeTimers()
  await w.find('[data-test="report-search"]').setValue(v)
  vi.advanceTimersByTime(1000)
  vi.useRealTimers()
  await flushPromises()
}
const range = (w: VueWrapper) => w.findComponent({ name: 'DateRangeSelect' })
const httpError = (status: number, data: unknown = 'x') =>
  new AxiosError('Request failed', 'ERR', undefined, undefined, { status, data, statusText: '', headers: {}, config: { headers: new AxiosHeaders() } })

const SESSIONS = ['Email', 'Device ID', 'Device Name', 'Start Time', 'End Time', 'Platform', 'Gateway', 'Session Duration', 'Active Seconds']
const sessionRow = (email: string, dur: number) => [email, 'd1', 'Pixel', '2026-12-01T10:00:00.000Z', '2026-12-01T11:00:00.000Z', '1', 'gw', dur, 50]

beforeEach(() => {
  h.getReport.mockReset()
  h.push.mockReset()
  h.downloadCsv.mockReset()
  document.body.innerHTML = ''
  localStorage.clear()
})

describe('ReportsPage (list)', () => {
  it('non-enterprise: edition EmptyState', async () => {
    const w = await mountPage(ReportsPage, {}, false)
    expect(w.find('[data-test="reports-gate-edition"]').exists()).toBe(true)
    expect(w.find('[data-test="reports-table"]').exists()).toBe(false)
  })

  it('lists the catalogue sorted by label; row click opens the report; breadcrumbs', async () => {
    const w = await mountPage(ReportsPage, {})
    const labels = w.findAll('[data-test="reports-table-row"]').map((r) => r.text())
    expect(labels).toEqual([...labels].sort((a, b) => a.localeCompare(b)))
    expect(labels).toHaveLength(8)
    expect(w.findAll('[data-test="reports-table-row"] svg')).toHaveLength(8)
    const row = w.findAll('[data-test="reports-table-row"]').find((r) => r.text() === 'Session Report')!
    await row.trigger('click')
    expect(h.push).toHaveBeenCalledWith('/Report/5')
    expect(useUiStore().breadcrumbs).toEqual([{ title: 'Nubo', to: '/' }, { title: 'Reports', to: '/Reports' }])
    expect(h.getReport).not.toHaveBeenCalled()
  })
})

describe('ReportPage', () => {
  it('non-enterprise: edition EmptyState and getReport is never called', async () => {
    const w = await mountPage(ReportPage, { reportCode: '5' }, false)
    expect(w.find('[data-test="report-gate-edition"]').exists()).toBe(true)
    expect(h.getReport).not.toHaveBeenCalled()
  })

  it('§6.8-9 unknown code → "Report not found", no request', async () => {
    const w = await mountPage(ReportPage, { reportCode: '99' })
    expect(w.find('[data-test="report-not-found"]').text()).toContain('Report not found')
    expect(h.getReport).not.toHaveBeenCalled()
    expect(h.push).not.toHaveBeenCalled()
  })

  it('breadcrumbs Reports > label; no-range report sends no range; headers translated; cells raw', async () => {
    h.getReport.mockResolvedValue(ok(['Email', 'Package Name', 'Mystery'], [['a@x.com', 'com.a', 'm']]))
    const w = await mountPage(ReportPage, { reportCode: '1' })
    expect(h.getReport).toHaveBeenCalledTimes(1)
    expect(h.getReport).toHaveBeenCalledWith('1', undefined)
    expect(useUiStore().breadcrumbs).toEqual([
      { title: 'Nubo', to: '/' },
      { title: 'Reports', to: '/Reports' },
      { title: 'App list by user', to: '/Report/1' },
    ])
    expect(w.find('h1').text()).toContain('App list by user')
    expect(w.find('[data-test="report-range-preset"]').exists()).toBe(false)
    expect(headerTexts(w)).toEqual(['Email', 'Package Name', 'Mystery'])
    expect(cells(w)).toEqual([['a@x.com', 'com.a', 'm']])
  })

  it('date-range report: default Last month, from/to resolved at fetch time', async () => {
    h.getReport.mockResolvedValue(ok(SESSIONS, [sessionRow('a@x.com', 3725)]))
    const w = await mountPage(ReportPage, { reportCode: '5' })
    const now = new Date()
    expect(h.getReport).toHaveBeenCalledWith('5', { from: iso(addMonths(now, -1)), to: iso(now) })
    expect(JSON.parse(w.find('[data-test="report-range-preset"]').attributes('data-value')!).preset).toBe('lastMonth')
    expect(range(w).props('presets')).toBe(reportsPresets)
    // §6.8-8 duration H:MM:SS; time columns localized
    const row = cells(w)[0]!
    expect(row[7]).toBe('1:02:05')
    expect(row[3]).not.toBe('2026-12-01T10:00:00.000Z')
    expect(row[3]).toMatch(/2026/)
  })

  it('§6.8-4 staleness: a preset is computed when fetched, not when picked', async () => {
    h.getReport.mockResolvedValue(ok(SESSIONS, []))
    localStorage.setItem('page_data_report_5', JSON.stringify({ selectedDateRange: 'this_day', fromDate: '2020-01-01', toDate: '2020-01-01' }))
    await mountPage(ReportPage, { reportCode: '5' })
    const today = iso(new Date())
    expect(h.getReport).toHaveBeenCalledWith('5', { from: today, to: today })
  })

  it('range change refetches once; query key includes the range', async () => {
    h.getReport.mockResolvedValue(ok(SESSIONS, []))
    const w = await mountPage(ReportPage, { reportCode: '5' })
    h.getReport.mockClear()
    range(w).vm.$emit('update:modelValue', { preset: 'today', from: iso(new Date()), to: iso(new Date()) })
    await flushPromises()
    expect(h.getReport).toHaveBeenCalledTimes(1)
    expect(h.getReport).toHaveBeenCalledWith('5', { from: iso(new Date()), to: iso(new Date()) })
    expect(JSON.parse(localStorage.getItem('page_data_report_5')!).selectedDateRange).toBe('this_day')
  })

  it('§6.8-5 custom range: nothing for from > to, one request once valid', async () => {
    h.getReport.mockResolvedValue(ok(SESSIONS, []))
    const w = await mountPage(ReportPage, { reportCode: '5' })
    h.getReport.mockClear()
    range(w).vm.$emit('update:modelValue', { preset: 'custom', from: '2026-03-10', to: '2026-03-01' })
    await flushPromises()
    expect(h.getReport).not.toHaveBeenCalled()
    range(w).vm.$emit('update:modelValue', { preset: 'custom', from: '2026-03-01', to: '2026-03-05' })
    await flushPromises()
    expect(h.getReport).toHaveBeenCalledTimes(1)
    expect(h.getReport).toHaveBeenCalledWith('5', { from: '2026-03-01', to: '2026-03-05' })
    const saved = JSON.parse(localStorage.getItem('page_data_report_5')!)
    expect(saved).toMatchObject({ selectedDateRange: 'custom', fromDate: '2026-03-01', toDate: '2026-03-05' })
  })

  it('search filters over all columns (raw or displayed), persisted', async () => {
    h.getReport.mockResolvedValue(ok(SESSIONS, [sessionRow('alice@x.com', 3725), sessionRow('bob@x.com', 10)]))
    const w = await mountPage(ReportPage, { reportCode: '5' })
    await typeSearch(w, 'BOB')
    expect(cells(w).map((r) => r[0])).toEqual(['bob@x.com'])
    await typeSearch(w, '1:02:05')
    expect(cells(w).map((r) => r[0])).toEqual(['alice@x.com'])
    expect(JSON.parse(localStorage.getItem('page_data_report_5')!).search).toBe('1:02:05')
  })

  it('client paging (10 per page) and sort, persisted', async () => {
    const values = Array.from({ length: 12 }, (_, i) => [`u${String(i).padStart(2, '0')}@x.com`, i])
    h.getReport.mockResolvedValue(ok(['Platform', 'Connected Users'], values))
    const w = await mountPage(ReportPage, { reportCode: '2' })
    expect(cells(w)).toHaveLength(10)
    await w.find('[data-test="report-table-next"]').trigger('click')
    expect(cells(w)).toHaveLength(2)
    await w.find('[data-test="report-table-sort-Connected_Users"]').trigger('click') // ascending first, as the old table
    expect(cells(w)[0]).toEqual(['u00@x.com', '0'])
    await w.find('[data-test="report-table-sort-Connected_Users"]').trigger('click')
    expect(cells(w)[0]).toEqual(['u11@x.com', '11'])
    expect(JSON.parse(localStorage.getItem('page_data_report_2')!).options).toMatchObject({ sortBy: ['Connected_Users'], sortDesc: [true] })
  })

  it('§6.8-2 CSV: every filtered + sorted row (not the page), formatted as displayed, escaped, <label>.csv', async () => {
    const values = Array.from({ length: 15 }, (_, i) => sessionRow(`u${String(i).padStart(2, '0')}@x.com`, i * 60))
    values.push(sessionRow('=cmd|evil@x.com', 3600))
    values.push(sessionRow('other@y.com', 1))
    h.getReport.mockResolvedValue(ok(SESSIONS, values))
    const w = await mountPage(ReportPage, { reportCode: '5' })
    await typeSearch(w, 'x.com')
    await w.find('[data-test="report-table-sort-Session_Duration"]').trigger('click') // asc
    await w.find('[data-test="report-table-sort-Session_Duration"]').trigger('click') // desc
    expect(cells(w)).toHaveLength(10)
    await w.find('[data-test="report-csv"]').trigger('click')
    expect(h.downloadCsv).toHaveBeenCalledTimes(1)
    const [name, csv] = h.downloadCsv.mock.calls[0] as [string, string]
    expect(name).toBe('Session Report.csv')
    const lines = csv.split('\r\n')
    expect(lines[0]).toBe(SESSIONS.join(','))
    expect(lines).toHaveLength(1 + 16) // header + every filtered row
    expect(lines[1]!.startsWith("'=cmd|evil@x.com,")).toBe(true) // 1:00:00 first, formula guarded
    expect(lines[1]).toContain(',1:00:00,')
    expect(lines[2]).toContain('u14@x.com')
    expect(lines[2]).toContain(',0:14:00,')
    expect(lines.some((l) => l.includes('other@y.com'))).toBe(false)
    expect(lines[1]).not.toContain('2026-12-01T10:00:00.000Z')
  })

  it('§6.8-7 daily report: chart + table by date ascending; series = header 1', async () => {
    h.getReport.mockResolvedValue(ok(['Date', 'Sessions', 'Active Seconds'], [['2026-12-03', 3, 30], ['2026-12-01', 1, 10], ['2026-12-02', 2, 20]]))
    const w = await mountPage(ReportPage, { reportCode: '6' })
    const chart = JSON.parse(w.find('[data-test="report-chart"]').attributes('data-chart')!)
    expect(chart).toEqual({ labels: ['2026-12-01', '2026-12-02', '2026-12-03'], values: [1, 2, 3], seriesLabel: 'Sessions' })
    expect(cells(w).map((r) => r[0])).toEqual(['2026-12-01', '2026-12-02', '2026-12-03'])
  })

  it('no chart for non-chart reports', async () => {
    h.getReport.mockResolvedValue(ok(SESSIONS, []))
    const w = await mountPage(ReportPage, { reportCode: '5' })
    expect(w.find('[data-test="report-chart"]').exists()).toBe(false)
  })

  it('§6.8-3 notice when a capped report returns exactly 10 000 rows', async () => {
    const values = Array.from({ length: 10000 }, (_, i) => ['2026-12-01T10:00:00.000Z', `u${i}`, 't', 'd'])
    h.getReport.mockResolvedValue(ok(['Event Time', 'Email', 'Title', 'Description'], values))
    const w = await mountPage(ReportPage, { reportCode: '8' })
    expect(w.find('[data-test="report-capped"]').text()).toBe('Showing the first 10,000 rows')
  })

  it('no notice under the cap or for uncapped reports', async () => {
    h.getReport.mockResolvedValue(ok(['Email'], Array.from({ length: 9999 }, (_, i) => [`u${i}`])))
    let w = await mountPage(ReportPage, { reportCode: '8' })
    expect(w.find('[data-test="report-capped"]').exists()).toBe(false)
    w.unmount()
    h.getReport.mockResolvedValue(ok(['Email'], Array.from({ length: 10000 }, (_, i) => [`u${i}`])))
    w = await mountPage(ReportPage, { reportCode: '3' })
    expect(w.find('[data-test="report-capped"]').exists()).toBe(false)
  })

  it('§6.8-1 status 0 → error state with the server message and Retry; never /Login', async () => {
    h.getReport.mockResolvedValueOnce({ status: '0', message: 'Invalid reportID' })
    const w = await mountPage(ReportPage, { reportCode: '3' })
    expect(w.find('[data-test="report-error"]').text()).toContain('Invalid reportID')
    expect(w.find('[data-test="report-csv"]').exists()).toBe(false)
    h.getReport.mockResolvedValueOnce(ok(['Email'], [['a@x.com']]))
    await w.find('[data-test="report-retry"]').trigger('click')
    await flushPromises()
    expect(h.getReport).toHaveBeenCalledTimes(2)
    expect(w.find('[data-test="report-error"]').exists()).toBe(false)
    expect(cells(w)).toEqual([['a@x.com']])
    expect(h.push).not.toHaveBeenCalled()
  })

  it('§6.8-1 HTTP 500 shows the server message', async () => {
    h.getReport.mockRejectedValue(httpError(500, { status: 0, message: 'db down' }))
    const w = await mountPage(ReportPage, { reportCode: '3' })
    expect(w.find('[data-test="report-error"]').text()).toContain('db down')
    expect(h.push).not.toHaveBeenCalled()
  })

  it('HTTP 404 (core API) → error state with Retry, not "module missing"', async () => {
    h.getReport.mockRejectedValue(httpError(404, 'Not found'))
    const w = await mountPage(ReportPage, { reportCode: '3' })
    expect(w.find('[data-test="report-error"]').text()).toContain('Not found')
    expect(w.find('[data-test="report-retry"]').exists()).toBe(true)
    expect(w.find('[data-test="report-view-gate-missing"]').exists()).toBe(false)
    expect(w.find('[data-test="report-gate-missing"]').exists()).toBe(false)
  })

  it('a non-string server message (Error object serialised as {}) shows "Error"', async () => {
    h.getReport.mockResolvedValue({ status: '0', message: {} })
    let w = await mountPage(ReportPage, { reportCode: '3' })
    expect(w.find('[data-test="report-error"]').text()).toContain('Error')
    expect(w.find('[data-test="report-error"]').text()).not.toContain('[object Object]')
    w.unmount()
    h.getReport.mockReset()
    h.getReport.mockRejectedValue(httpError(500, { status: 0, message: {} }))
    w = await mountPage(ReportPage, { reportCode: '3' })
    expect(w.find('[data-test="report-error"]').text()).not.toContain('[object Object]')
    expect(w.find('[data-test="report-error"]').text()).toContain('Error')
  })

  it('HTTP 403 → permission EmptyState; never /Login', async () => {
    h.getReport.mockRejectedValue(httpError(403))
    const w = await mountPage(ReportPage, { reportCode: '3' })
    expect(w.find('[data-test="report-view-gate-forbidden"]').exists()).toBe(true)
    expect(w.find('[data-test="report-table"]').exists()).toBe(false)
    expect(h.push).not.toHaveBeenCalled()
  })

  it('Download CSV disabled until the report loaded', async () => {
    let resolve: (v: unknown) => void = () => {}
    h.getReport.mockReturnValue(new Promise((r) => { resolve = r }))
    const w = await mountPage(ReportPage, { reportCode: '3' })
    expect(w.find('[data-test="report-csv"]').attributes('disabled')).toBeDefined()
    resolve(ok(['Email'], [['a@x.com']]))
    await flushPromises()
    expect(w.find('[data-test="report-csv"]').attributes('disabled')).toBeUndefined()
  })

  it('§6.8-15 per-report state: restored, sanitised, reset when the code changes (no carry-over)', async () => {
    localStorage.setItem('page_data_report_5', JSON.stringify({ search: 'bob', options: { sortBy: ['Email', 7], sortDesc: 'x', itemsPerPage: 3 }, selectedDateRange: 'nonsense' }))
    h.getReport.mockResolvedValue(ok(SESSIONS, [sessionRow('alice@x.com', 1), sessionRow('bob@x.com', 2)]))
    const w = await mountPage(ReportPage, { reportCode: '5' })
    expect((w.find('[data-test="report-search"]').element as HTMLInputElement).value).toBe('bob')
    expect(cells(w).map((r) => r[0])).toEqual(['bob@x.com'])
    expect(JSON.parse(w.find('[data-test="report-range-preset"]').attributes('data-value')!).preset).toBe('lastMonth')
    expect(w.find('[data-test="report-table-page-size"]').text()).toBe('10')
    await typeSearch(w, '')
    expect(cells(w).map((r) => r[0])).toEqual(['alice@x.com', 'bob@x.com']) // sorted by Email (the sane part)
    await typeSearch(w, 'bob')

    // another report: its own (empty) state, not report 5's search
    h.getReport.mockResolvedValue(ok(SESSIONS, [sessionRow('alice@x.com', 1), sessionRow('bob@x.com', 2)]))
    h.route.params = { reportCode: '8' }
    await flushPromises()
    expect(h.getReport).toHaveBeenLastCalledWith('8', expect.any(Object))
    expect((w.find('[data-test="report-search"]').element as HTMLInputElement).value).toBe('')
    expect(cells(w)).toHaveLength(2)
    expect(useUiStore().breadcrumbs.at(-1)).toEqual({ title: 'Blocked/Disabled Logins', to: '/Report/8' })
    expect(JSON.parse(localStorage.getItem('page_data_report_5')!).search).toBe('bob')
  })
})
