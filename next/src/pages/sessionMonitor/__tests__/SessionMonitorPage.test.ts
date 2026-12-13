import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { AxiosError, AxiosHeaders } from 'axios'

const h = vi.hoisted(() => ({
  push: vi.fn(),
  route: { name: 'SessionMonitor', fullPath: '/SessionMonitor', path: '/SessionMonitor', params: {} },
}))
vi.mock('vue-router', () => ({ useRoute: () => h.route, useRouter: () => ({ push: h.push, replace: h.push }) }))

const api = vi.hoisted(() => ({
  listSessions: vi.fn(),
  listKeys: vi.fn(),
  createKey: vi.fn(),
  deleteKey: vi.fn(),
  listAlerts: vi.fn(),
  createAlert: vi.fn(),
  updateAlert: vi.fn(),
  deleteAlert: vi.fn(),
  getSettings: vi.fn(),
  saveSettings: vi.fn(),
  resetSettings: vi.fn(),
}))
vi.mock('@/api/sessionMonitor', async (orig) => {
  const real = await orig<typeof import('@/api/sessionMonitor')>()
  return { ...real, ...api }
})
const listProfiles = vi.fn()
vi.mock('@/api/profiles', () => ({ listProfiles: (...a: unknown[]) => listProfiles(...a) }))
const toastError = vi.fn()
const toastSuccess = vi.fn()
vi.mock('vue-sonner', () => ({
  toast: Object.assign(vi.fn(), { error: (...a: unknown[]) => toastError(...a), success: (...a: unknown[]) => toastSuccess(...a) }),
}))

import SessionMonitorPage from '@/pages/sessionMonitor/SessionMonitorPage.vue'
import DateRangeSelect from '@/components/app/DateRangeSelect.vue'
import PickProfilesDialog from '@/components/app/PickProfilesDialog.vue'
import { confirmState, settleConfirm } from '@/composables/useConfirm'
import i18n from '@/i18n'
import { useSessionStore } from '@/stores/session'
import { usePageContextStore } from '@/stores/pageContext'
import { useUiStore } from '@/stores/ui'

const ROW = {
  id: 'sess-1', sessionTitle: 'Opened payroll', email: 'bob@nubo0.com', deviceId: 'd1', deviceTitle: 'Pixel',
  status: 'completed', createdAt: '2026-12-13T10:00:00.000Z', updatedAt: '2026-12-13T11:02:03.000Z',
  security_threat_severity: 'high', it_issues_severity: null,
  start_time: '2026-12-13T10:00:00.000Z', end_time: '2026-12-13T11:02:03.000Z',
}
const KEY = 'abcdef12-3456-7890-abcd-ef1234567890'
const ALERT = {
  id: 7, title: 'Mine', condition_prompt: 'when high', notify_method: 'email', notify_users: 'a@nubo0.com', notify_entities: '',
  notify_text: 'body', notify_subject: 'subj', maindomain: 'nubo0.com', create_user: 'admin@nubo0.com',
  createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-01T10:00:00Z',
}

function httpError(status: number, data: unknown = {}) {
  const e = new AxiosError('Request failed', 'ERR_BAD_REQUEST')
  e.response = { status, data, statusText: '', headers: {}, config: { headers: new AxiosHeaders() } }
  return e
}

let w: VueWrapper | undefined
async function mountPage({ write = true, plugin = true } = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.mainDomain = 'nubo0.com'
  s.email = 'admin@nubo0.com'
  s.permissions = write ? { '@/': 'rw' } : { '@/': 'r', '/': 'r' }
  s.activePlugins = plugin ? ['session-monitor'] : []
  w = mount(SessionMonitorPage, {
    attachTo: document.body,
    global: { plugins: [pinia, i18n, [VueQueryPlugin, { queryClient: new QueryClient({ defaultOptions: { queries: { retry: false } } }) }]] },
  })
  await settle()
  return w
}
async function settle() {
  for (let i = 0; i < 5; i++) {
    await flushPromises()
    if (vi.isFakeTimers()) vi.advanceTimersByTime(1)
  }
}
const $ = (t: string) => document.body.querySelector(`[data-test="${t}"]`) as HTMLElement | null
const $$ = (t: string) => [...document.body.querySelectorAll(`[data-test="${t}"]`)] as HTMLElement[]
const click = async (t: string) => {
  $(t)!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await settle()
}
const type = async (t: string, v: string) => {
  const el = $(t) as HTMLInputElement
  el.value = v
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
  await settle()
}
const saved = () => JSON.parse(localStorage.getItem('page_data_SessionMonitorList') ?? '{}')
const last = (m: ReturnType<typeof vi.fn>) => m.mock.calls.at(-1)![0]
const snapshot = () =>
  usePageContextStore().snapshot(h.route as never, { org: { mainDomain: 'nubo0.com', orgName: 'Org' }, admin: { siteAdmin: true, perms: [] }, routes: [] })
async function confirmYes() {
  await settle()
  expect(confirmState.open).toBe(true)
  settleConfirm(true)
  await settle()
}

beforeEach(() => {
  localStorage.clear()
  document.body.innerHTML = ''
  for (const m of [...Object.values(api), listProfiles, toastError, toastSuccess, h.push]) m.mockReset()
  api.listSessions.mockResolvedValue({ status: 1, count: 23, sessions: [ROW] })
  api.listKeys.mockResolvedValue({ status: 1, auth_keys: [{ id: 'k1', auth_key: KEY, maindomain: 'nubo0.com', createdAt: '2026-12-01T10:00:00Z', updatedAt: '' }] })
  api.createKey.mockResolvedValue({ status: 1 })
  api.deleteKey.mockResolvedValue({ status: 1 })
  api.listAlerts.mockResolvedValue({ status: 1, count: 1, notifications: [ALERT] })
  api.createAlert.mockResolvedValue({ status: 1 })
  api.updateAlert.mockResolvedValue({ status: 1 })
  api.deleteAlert.mockResolvedValue({ status: 1 })
  api.getSettings.mockResolvedValue({
    securityAnalystCustomInstructions: 'be strict', frameAnalyzerCustomInstructions: null, filterSecrets: 1, filterPIIs: 0,
    updatedAt: '2026-12-10T10:00:00Z',
  })
  api.saveSettings.mockResolvedValue({ updatedAt: '2026-12-13T09:00:00Z' })
  api.resetSettings.mockResolvedValue({ success: true })
  listProfiles.mockResolvedValue({ status: 1, profiles: [], totalItems: 0 })
})
afterEach(() => {
  settleConfirm(false)
  w?.unmount()
  w = undefined
  vi.useRealTimers()
})

describe('gate and tabs', () => {
  it('plugin not active → EmptyState, no API call', async () => {
    await mountPage({ plugin: false })
    expect($('session-monitor-gate-inactive')!.textContent).toContain('Session monitoring is not enabled on this server')
    expect(api.listSessions).not.toHaveBeenCalled()
    expect($('sm-tab-list')).toBeNull()
  })
  it('a plugin 404 on load → the same EmptyState, no error toast', async () => {
    api.listSessions.mockRejectedValue(httpError(404, 'Not found'))
    await mountPage()
    expect($('session-monitor-gate-inactive')).not.toBeNull()
    expect($('sm-sessions-error')).toBeNull()
    expect(toastError).not.toHaveBeenCalled()
  })
  it('breadcrumbs, four tabs, stored tab restored and saved as the old index', async () => {
    localStorage.setItem('page_data_SessionMonitorList', JSON.stringify({ tab: 2 }))
    await mountPage()
    expect(useUiStore().breadcrumbs).toEqual([{ title: useSessionStore().productName, to: '/' }, { title: 'Session Monitor', to: '/SessionMonitor' }])
    expect($$('sm-tab-list').length + $$('sm-tab-keys').length + $$('sm-tab-alerts').length + $$('sm-tab-settings').length).toBe(4)
    expect($('sm-alerts')).not.toBeNull()
    expect(api.listSessions).not.toHaveBeenCalled()
    await click('sm-tab-settings')
    expect(saved().tab).toBe(3)
    expect(api.getSettings).toHaveBeenCalledTimes(1)
  })
  it('an unknown stored tab falls back to the list', async () => {
    localStorage.setItem('page_data_SessionMonitorList', JSON.stringify({ tab: 'x' }))
    await mountPage()
    expect($('sm-list-tab')).not.toBeNull()
  })
})

describe('session list', () => {
  it('loads once: Last 24 hours ending now, 10 per page, Time desc (shown in the header); renders the row', async () => {
    const before = Date.now()
    await mountPage()
    expect(api.listSessions).toHaveBeenCalledTimes(1)
    const q = last(api.listSessions)
    expect(q).toMatchObject({ offset: 0, limit: 10, sortBy: ['start_time'], sortDesc: [true], search: '' })
    expect($('sm-sessions-sort-start_time')!.querySelector('svg')).not.toBeNull()
    expect($('sm-sessions-sort-email')!.querySelector('svg')).toBeNull()
    expect(Date.parse(q.to)).toBeGreaterThanOrEqual(before)
    expect(Date.parse(q.to) - Date.parse(q.from)).toBe(24 * 3600 * 1000)
    const row = $('sm-sessions-row')!
    expect(row.textContent).toContain('bob@nubo0.com')
    expect(row.textContent).toContain('Pixel')
    expect(row.textContent).toContain('Opened payroll')
    expect($('sm-sessions-duration')!.textContent).toBe('1h 2m 3s')
    expect($('sm-sessions-status')!.textContent).toContain('Completed')
    expect($('sm-sessions-security')!.textContent).toContain('High')
    expect($('sm-sessions-it')).toBeNull()
    expect($('sm-range-caption')!.textContent).toContain('Sessions still in progress appear when they end')
  })
  it('only real columns are sortable (no Duration sort); a sort is sent and saved', async () => {
    await mountPage()
    expect($('sm-sessions-sort-duration')).toBeNull()
    for (const c of ['start_time', 'email', 'sessionTitle', 'deviceTitle', 'status', 'security_threat_severity', 'it_issues_severity']) {
      expect($(`sm-sessions-sort-${c}`), c).not.toBeNull()
    }
    await click('sm-sessions-sort-email')
    expect(last(api.listSessions)).toMatchObject({ sortBy: ['email'] })
    expect(saved().options.sortBy).toEqual(['email'])
    await click('sm-sessions-sort-start_time')
    expect(last(api.listSessions)).toMatchObject({ sortBy: ['start_time'] })
  })
  it('search is debounced and returns to page 1', async () => {
    localStorage.setItem('page_data_SessionMonitorList', JSON.stringify({ options: { page: 2, itemsPerPage: 10, sortBy: [], sortDesc: [] } }))
    vi.useFakeTimers()
    await mountPage()
    expect(last(api.listSessions).offset).toBe(10)
    await type('sm-search', 'p')
    await type('sm-search', 'pix')
    // settle() itself advances a few ms
    vi.advanceTimersByTime(250)
    await settle()
    expect(api.listSessions).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(60)
    await settle()
    expect(api.listSessions).toHaveBeenCalledTimes(2)
    expect(last(api.listSessions)).toMatchObject({ search: 'pix', offset: 0 })
    expect(saved().search).toBe('pix')
  })
  it('a range change uses monitorPresets, is saved and returns to page 1', async () => {
    localStorage.setItem('page_data_SessionMonitorList', JSON.stringify({ options: { page: 3, itemsPerPage: 10, sortBy: [], sortDesc: [] } }))
    const page = await mountPage()
    const sel = page.findComponent(DateRangeSelect as never) as unknown as VueWrapper<any> // eslint-disable-line @typescript-eslint/no-explicit-any
    expect((sel.props('presets') as { id: string }[]).map((p) => p.id)).toContain('lastYear')
    sel.vm.$emit('update:modelValue', { preset: 'lastYear', from: '2025-01-01', to: '2025-12-31' })
    await settle()
    const q = last(api.listSessions)
    expect(q.offset).toBe(0)
    expect(new Date(q.from).getFullYear()).toBe(new Date().getFullYear() - 1)
    expect(saved().selectedDateRange).toBe('lastYear')
  })
  it('errors are visible with the plugin text; Retry and Refresh refetch', async () => {
    api.listSessions.mockRejectedValueOnce(httpError(500, { error: 'Unknown column duration' }))
    await mountPage()
    expect($('sm-sessions-error')!.textContent).toContain('Unknown column duration')
    expect($('sm-sessions-empty')!.textContent?.trim()).toBe('')
    await click('sm-sessions-retry')
    expect($('sm-sessions-error')).toBeNull()
    expect(api.listSessions).toHaveBeenCalledTimes(2)
    await click('sm-refresh')
    expect(api.listSessions).toHaveBeenCalledTimes(3)
  })
  it('row click opens SessionView by name', async () => {
    await mountPage()
    await click('sm-sessions-row')
    expect(h.push).toHaveBeenCalledWith({ name: 'SessionView', params: { id: 'sess-1' } })
  })
  it('context: list view with dateRange, searchTerm, counts and the page sample', async () => {
    await mountPage()
    const snap = snapshot()
    const list = snap.page.sections.sessionList as Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(list.view).toBe('list')
    expect(list.searchTerm).toBe('')
    expect(Date.parse(list.dateRange.to) - Date.parse(list.dateRange.from)).toBe(24 * 3600 * 1000)
    expect(list.summary).toEqual({ sessionCount: 1, totalSessions: 23 })
    expect(list.items.sample[0]).toEqual({
      id: 'sess-1', email: 'bob@nubo0.com', start_time: ROW.start_time, deviceTitle: 'Pixel', status: 'completed',
      sessionTitle: 'Opened payroll', security_threat_severity: 'high', it_issues_severity: null,
    })
    expect(Object.keys(snap.page.sections)).toEqual(['sessionList'])
  })
})

describe('auth keys (ruling B4)', () => {
  it('masked, reveal toggles, Copy copies the full key', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await mountPage()
    await click('sm-tab-keys')
    expect($('sm-keys-key')!.textContent).toBe('abcdef12…')
    expect(document.body.textContent).not.toContain(KEY)
    await click('sm-keys-reveal')
    expect($('sm-keys-key')!.textContent).toBe(KEY)
    await click('sm-keys-reveal')
    expect($('sm-keys-key')!.textContent).toBe('abcdef12…')
    await click('sm-keys-copy')
    expect(writeText).toHaveBeenCalledWith(KEY)
    expect(toastSuccess).toHaveBeenCalledWith('Auth key copied to clipboard', { duration: 2000 })
  })
  it('add creates and reloads; delete confirms with the masked key and deletes the full key', async () => {
    await mountPage()
    await click('sm-tab-keys')
    await click('sm-keys-add')
    expect(api.createKey).toHaveBeenCalledTimes(1)
    expect(api.listKeys).toHaveBeenCalledTimes(2)
    expect(toastSuccess).toHaveBeenCalledWith('Auth key created successfully', { duration: 2000 })
    $('sm-keys-delete')!.click()
    await settle()
    expect(confirmState.options.description).toContain('abcdef12…')
    expect(confirmState.options.description).not.toContain(KEY)
    await confirmYes()
    expect(api.deleteKey).toHaveBeenCalledWith(KEY)
    expect(toastSuccess).toHaveBeenCalledWith('Auth key deleted successfully', { duration: 2000 })
  })
  it('delete failure shows the plugin error', async () => {
    api.deleteKey.mockRejectedValue(httpError(404, { error: 'Auth key not found' }))
    await mountPage()
    await click('sm-tab-keys')
    $('sm-keys-delete')!.click()
    await confirmYes()
    expect(toastError).toHaveBeenCalledWith('Auth key not found', { duration: 2000 })
  })
  it('without @/ rw: the permission EmptyState, no request (same gate as the menu)', async () => {
    await mountPage({ write: false })
    expect($('session-monitor-gate-forbidden')).not.toBeNull()
    expect($('sm-tab-keys')).toBeNull()
    expect(api.listSessions).not.toHaveBeenCalled()
    expect(api.listKeys).not.toHaveBeenCalled()
  })
  it('without @/ rw, whichever tab was saved: no tab request at all', async () => {
    for (const tab of [0, 1, 2, 3]) {
      localStorage.setItem('page_data_SessionMonitorList', JSON.stringify({ tab }))
      await mountPage({ write: false })
      expect($('session-monitor-gate-forbidden')).not.toBeNull()
      w!.unmount()
      w = undefined
    }
    for (const m of [api.listSessions, api.listKeys, api.listAlerts, api.getSettings, listProfiles]) expect(m).not.toHaveBeenCalled()
  })
  it('keys never in the chat context', async () => {
    await mountPage()
    await click('sm-tab-keys')
    const snap = snapshot()
    expect(snap.page.sections).toEqual({ authKeys: { view: 'keys', tab: 'keys', summary: { keyCount: 1 } } })
    expect(JSON.stringify(snap)).not.toContain('abcdef12')
  })
})

describe('alerts (ruling B5)', () => {
  it('lists alerts; Method badge; context = count', async () => {
    await mountPage()
    await click('sm-tab-alerts')
    expect($('sm-alerts-table-row')!.textContent).toContain('Mine')
    expect($('sm-alerts-method')!.textContent).toContain('E-mail')
    expect((snapshot().page.sections.alerts as { summary: unknown }).summary).toEqual({ alertCount: 1 })
  })
  it('new alert: default template keeps {var} tokens; SMS hides the subject; validation; create sends the form', async () => {
    await mountPage()
    await click('sm-tab-alerts')
    await click('sm-alerts-new')
    expect(($('sm-alert-title') as HTMLInputElement).value).toBe('Security Alert')
    expect(($('sm-alert-subject') as HTMLInputElement).value).toBe('SECURITY ALERT: {sessionTitle}')
    expect(($('sm-alert-text') as HTMLTextAreaElement).value).toContain('{sessionUrl}')
    expect($('sm-alert-subject-hint')!.textContent).toContain('{sessionId}, {sessionTitle}, {email}, {deviceTitle}')
    expect($('sm-alert-subject-hint')!.textContent).not.toContain('{sessionUrl}')
    expect($('sm-alert-text-hint')!.textContent).toContain('{overallAssessment}')
    // no recipient → error, nothing sent
    await click('sm-alert-save')
    expect($('sm-alert-recipients-error')).not.toBeNull()
    expect(api.createAlert).not.toHaveBeenCalled()
    await type('sm-alert-users', 'ok@nubo0.com, bad')
    await click('sm-alert-save')
    expect($('sm-alert-users-error')!.textContent).toContain('bad')
    await type('sm-alert-users', 'ok@nubo0.com')
    const sel = $('sm-alert-method') as HTMLSelectElement
    sel.value = 'sms'
    sel.dispatchEvent(new Event('change', { bubbles: true }))
    await settle()
    expect($('sm-alert-subject')).toBeNull()
    expect($('sm-alert-sms-hint')).not.toBeNull()
    await click('sm-alert-save')
    expect(api.createAlert).toHaveBeenCalledTimes(1)
    expect(last(api.createAlert)).toMatchObject({ title: 'Security Alert', notify_method: 'sms', notify_users: 'ok@nubo0.com' })
    expect(toastSuccess).toHaveBeenCalledWith('Alert created successfully', { duration: 2000 })
    expect(api.listAlerts).toHaveBeenCalledTimes(2)
    expect($('sm-alert-dialog')).toBeNull()
  })
  it('Browse profiles merges picked e-mails', async () => {
    const page = await mountPage()
    await click('sm-tab-alerts')
    await click('sm-alerts-edit')
    await click('sm-alert-browse')
    const pick = page.findComponent(PickProfilesDialog as never) as unknown as VueWrapper<any> // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(pick.props('open')).toBe(true)
    pick.vm.$emit('confirm', ['a@nubo0.com', 'new@nubo0.com'])
    await settle()
    expect(($('sm-alert-users') as HTMLInputElement).value).toBe('a@nubo0.com, new@nubo0.com')
  })
  it('edit PUTs by id; a server error is toasted', async () => {
    api.updateAlert.mockRejectedValueOnce(httpError(400, { error: 'Invalid notify_method' }))
    await mountPage()
    await click('sm-tab-alerts')
    await click('sm-alerts-edit')
    expect(($('sm-alert-title') as HTMLInputElement).value).toBe('Mine')
    await type('sm-alert-title', 'Renamed')
    await click('sm-alert-save')
    expect(toastError).toHaveBeenCalledWith('Invalid notify_method', { duration: 2000 })
    await click('sm-alert-save')
    expect(api.updateAlert).toHaveBeenLastCalledWith(7, expect.objectContaining({ title: 'Renamed', notify_subject: 'subj' }))
    expect(toastSuccess).toHaveBeenCalledWith('Alert updated successfully', { duration: 2000 })
  })
  it('delete confirms, then "Deleted"', async () => {
    await mountPage()
    await click('sm-tab-alerts')
    $('sm-alerts-delete')!.click()
    await confirmYes()
    expect(api.deleteAlert).toHaveBeenCalledWith(7)
    expect(toastSuccess).toHaveBeenCalledWith('Deleted', { duration: 2000 })
  })
})

describe('settings (ruling B6)', () => {
  const sw = (t: string) => $(t)!.getAttribute('data-state')
  it('loads, saves all four fields, shows Last updated; context has booleans only', async () => {
    await mountPage()
    await click('sm-tab-settings')
    expect(($('sm-settings-security') as HTMLTextAreaElement).value).toBe('be strict')
    expect(sw('sm-settings-secrets')).toBe('checked')
    expect(sw('sm-settings-piis')).toBe('unchecked')
    expect($('sm-settings-updated')!.textContent).toContain('2026')
    const ctx = snapshot().page.sections.settings as { summary: Record<string, unknown> }
    expect(ctx.summary).toEqual({ hasSecurityAnalystInstructions: true, hasFrameAnalyzerInstructions: false, redactSensitiveValues: true, redactPersonalData: false })
    expect(JSON.stringify(ctx)).not.toContain('be strict')
    await click('sm-settings-piis')
    await click('sm-settings-save')
    expect(api.saveSettings).toHaveBeenCalledWith({
      securityAnalystCustomInstructions: 'be strict', frameAnalyzerCustomInstructions: '', filterSecrets: true, filterPIIs: true,
    })
    expect(toastSuccess).toHaveBeenCalledWith('Settings saved successfully', { duration: 2000 })
  })
  it('reset confirms, shows both switches on and clears Last updated', async () => {
    await mountPage()
    await click('sm-tab-settings')
    $('sm-settings-reset')!.click()
    await confirmYes()
    expect(api.resetSettings).toHaveBeenCalledTimes(1)
    expect(($('sm-settings-security') as HTMLTextAreaElement).value).toBe('')
    expect(sw('sm-settings-piis')).toBe('checked')
    expect(sw('sm-settings-secrets')).toBe('checked')
    expect($('sm-settings-updated')).toBeNull()
    expect(toastSuccess).toHaveBeenCalledWith('Settings reset to default values', { duration: 2000 })
  })
  it('reset cancelled → nothing sent', async () => {
    await mountPage()
    await click('sm-tab-settings')
    $('sm-settings-reset')!.click()
    await settle()
    settleConfirm(false)
    await settle()
    expect(api.resetSettings).not.toHaveBeenCalled()
  })
  it('a load error is shown with Retry', async () => {
    api.getSettings.mockRejectedValueOnce(httpError(500, { error: 'db down' }))
    await mountPage()
    await click('sm-tab-settings')
    expect($('sm-settings-error')!.textContent).toContain('db down')
    await click('sm-settings-retry')
    expect($('sm-settings-error')).toBeNull()
  })
})
