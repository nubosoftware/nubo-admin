import { describe, expect, it } from 'vitest'
import { AxiosError, AxiosHeaders } from 'axios'
import {
  DEFAULT_RANGE,
  bool,
  defaultPageData,
  durationSeconds,
  formatDuration,
  isGateError,
  maskKey,
  mergeEmails,
  sanitizePageData,
  sessionSort,
  sessionsQuery,
  settingsForm,
  SUBJECT_VARS,
  TEXT_VARS,
  tabOf,
  validateAlert,
  type MonitorPageData,
} from '../state'
import type { AlertForm } from '@/api/sessionMonitor'

const tt = (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k)
const NOW = new Date('2026-12-13T12:00:00.000Z')

describe('page state (page_data_SessionMonitorList)', () => {
  it('defaults: tab 0, Last 24 hours, 10 rows, Time desc, custom days today-7 .. today', () => {
    const d = defaultPageData(new Date(2026, 11, 13, 12))
    expect(d).toMatchObject({ tab: 0, search: '', selectedDateRange: 'last24hours', fromDate: '2026-12-06', toDate: '2026-12-13' })
    expect(d.options).toEqual({ page: 1, itemsPerPage: 10, sortBy: ['start_time'], sortDesc: [true] })
  })
  it('sanitises a stored tab, range, sizes and sort keys (Duration and unknown columns dropped)', () => {
    const v = sanitizePageData({
      tab: 7, search: 5, selectedDateRange: 'bogus', fromDate: 'x', toDate: '2026-01-02',
      options: { page: 3, itemsPerPage: 999, sortBy: ['duration', 'email', 'evil'], sortDesc: [true, true, false] },
      alertOptions: { page: 2, itemsPerPage: 25, sortBy: ['title'], sortDesc: [true] },
    } as unknown as MonitorPageData, NOW)
    expect(v.tab).toBe(0)
    expect(v.search).toBe('')
    expect(v.selectedDateRange).toBe(DEFAULT_RANGE)
    expect(v.toDate).toBe('2026-01-02')
    expect(v.fromDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(v.options).toEqual({ page: 1, itemsPerPage: 10, sortBy: ['email'], sortDesc: [true] })
    expect(v.alertOptions).toEqual({ page: 2, itemsPerPage: 25, sortBy: ['title'], sortDesc: [true] })
    expect(sanitizePageData({ ...defaultPageData(NOW), tab: 3, selectedDateRange: 'lastYear' }, NOW)).toMatchObject({ tab: 3, selectedDateRange: 'lastYear' })
    expect(tabOf('2')).toBe('list')
    expect(tabOf(2)).toBe('alerts')
  })
})

describe('sessionSort (never unsorted; Time desc default)', () => {
  const o = (sortBy: string[], sortDesc: boolean[]) => ({ page: 1, itemsPerPage: 10, sortBy, sortDesc })
  it('keeps real columns, drops computed ones', () => {
    expect(sessionSort([{ id: 'duration', desc: true }, { id: 'email', desc: false }], o([], []))).toEqual({ sortBy: ['email'], sortDesc: [false] })
  })
  it('removal cycles Time desc → asc → desc; any other removal → Time desc', () => {
    expect(sessionSort([], o(['start_time'], [true]))).toEqual({ sortBy: ['start_time'], sortDesc: [false] })
    expect(sessionSort([], o(['start_time'], [false]))).toEqual({ sortBy: ['start_time'], sortDesc: [true] })
    expect(sessionSort([], o(['email'], [true]))).toEqual({ sortBy: ['start_time'], sortDesc: [true] })
    expect(sessionSort([{ id: 'duration', desc: false }], o(['email'], [true]))).toEqual({ sortBy: ['start_time'], sortDesc: [true] })
  })
  it('a stored empty sort (old app) restores as Time desc', () => {
    expect(sanitizePageData({ ...defaultPageData(NOW), options: o([], []) }, NOW).options).toMatchObject({ sortBy: ['start_time'], sortDesc: [true] })
  })
})

describe('sessionsQuery', () => {
  it('rolling preset to now, ISO bounds, offset from the page, search trimmed', () => {
    const ps = { ...defaultPageData(NOW), search: ' bob ', options: { page: 3, itemsPerPage: 20, sortBy: ['start_time'], sortDesc: [false] } }
    expect(sessionsQuery(ps, NOW)).toEqual({
      offset: 40, limit: 20, sortBy: ['start_time'], sortDesc: [false], search: 'bob',
      from: '2026-12-12T12:00:00.000Z', to: '2026-12-13T12:00:00.000Z',
    })
  })
  it('never sends a computed column', () => {
    const ps = { ...defaultPageData(NOW), options: { page: 1, itemsPerPage: 10, sortBy: ['duration', 'status'], sortDesc: [true, true] } }
    expect(sessionsQuery(ps, NOW)).toMatchObject({ sortBy: ['status'], sortDesc: [true] })
  })
  it('custom: whole days; reversed → null', () => {
    const ps = { ...defaultPageData(NOW), selectedDateRange: 'custom', fromDate: '2026-12-01', toDate: '2026-12-02' }
    const q = sessionsQuery(ps, NOW)!
    expect(new Date(q.from as string).getHours()).toBe(0)
    expect(new Date(q.to as string).getDate()).toBe(2)
    expect(sessionsQuery({ ...ps, fromDate: '2026-12-05' }, NOW)).toBeNull()
  })
})

describe('formatting', () => {
  it('duration from start/end; not ended → In progress', () => {
    expect(durationSeconds({ start_time: '2026-12-13T10:00:00Z', end_time: '2026-12-13T11:02:03Z' })).toBe(3723)
    expect(formatDuration(3723, tt)).toBe('sm-duration-hms:{"h":1,"m":2,"s":3}')
    expect(formatDuration(62, tt)).toBe('sm-duration-ms:{"m":1,"s":2}')
    expect(formatDuration(5, tt)).toBe('sm-duration-s:{"s":5}')
    expect(durationSeconds({ start_time: '2026-12-13T10:00:00Z', end_time: null })).toBeNull()
    expect(formatDuration(null, tt)).toBe('In progress')
  })
  it('masks keys to the first 8 characters', () => {
    expect(maskKey('0123456789abcdef-uuid')).toBe('01234567…')
    expect(maskKey('short')).toBe('••••••••')
  })
  it('gate errors are plugin 404 and 403 only', () => {
    const e = (status: number) => {
      const x = new AxiosError('x')
      x.response = { status, data: {}, statusText: '', headers: {}, config: { headers: new AxiosHeaders() } }
      return x
    }
    expect(isGateError(e(404))).toBe(true)
    expect(isGateError(e(403))).toBe(true)
    expect(isGateError(e(500))).toBe(false)
    expect(isGateError(new Error('net'))).toBe(false)
  })
})

describe('alerts (ruling B5)', () => {
  const ok: AlertForm = {
    title: 'T', condition_prompt: 'C', notify_method: 'email', notify_users: 'a@nubo0.com', notify_entities: '',
    notify_subject: 'S', notify_text: 'X',
  }
  it('valid form → no errors', () => expect(validateAlert(ok, tt)).toEqual({}))
  it('required fields, subject only for e-mail, recipients required, e-mails validated', () => {
    const e = validateAlert({ ...ok, title: ' ', condition_prompt: '', notify_text: '', notify_subject: '', notify_users: '' }, tt)
    expect(Object.keys(e).sort()).toEqual(['condition_prompt', 'notify_subject', 'notify_text', 'recipients', 'title'])
    expect(validateAlert({ ...ok, notify_method: 'sms', notify_subject: '' }, tt)).toEqual({})
    expect(validateAlert({ ...ok, notify_users: '', notify_entities: 'ops' }, tt)).toEqual({})
    expect(validateAlert({ ...ok, notify_users: 'a@nubo0.com, nope' }, tt)).toEqual({ notify_users: 'Invalid e-mail address: {email}:{"email":"nope"}' })
  })
  it('merges picked e-mails uniquely', () => {
    expect(mergeEmails('a@x.com, b@x.com', ['B@x.com', 'c@x.com'])).toBe('a@x.com, b@x.com, c@x.com')
    expect(mergeEmails('', ['c@x.com'])).toBe('c@x.com')
  })
  it('hints list exactly the variables the server replaces', () => {
    expect(SUBJECT_VARS).toBe('{sessionId}, {sessionTitle}, {email}, {deviceTitle}')
    expect(TEXT_VARS.split(', ')).toHaveLength(9)
    expect(TEXT_VARS).toContain('{sessionUrl}')
  })
})

describe('settings (ruling B6)', () => {
  it('MySQL 0/1 and missing switches (default on)', () => {
    expect(bool(0)).toBe(false)
    expect(bool(1)).toBe(true)
    expect(bool(undefined)).toBe(true)
    expect(bool(false)).toBe(false)
    expect(settingsForm({ securityAnalystCustomInstructions: null, frameAnalyzerCustomInstructions: 'f', filterSecrets: 0, filterPIIs: 1 }))
      .toEqual({ securityAnalystCustomInstructions: '', frameAnalyzerCustomInstructions: 'f', filterSecrets: false, filterPIIs: true })
  })
})
