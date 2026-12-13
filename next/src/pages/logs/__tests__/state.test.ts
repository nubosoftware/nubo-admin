import { describe, expect, it } from 'vitest'
import { sanitizeOpts } from '@/lib/tableQuery'
import {
  CATEGORY_ICONS,
  SYSLOG_ALL,
  defaultPageData,
  eventsQuery,
  exportFileName,
  exportPayload,
  levelLabelKey,
  levelTone,
  sanitizePageData,
  syslogLevel,
  tabOf,
  type LogsPageData,
} from '../state'

const NOW = new Date(2026, 11, 13, 12, 0, 0)

describe('tabs', () => {
  it('a site-only saved tab falls back to Events without @/ r (ruling §7.8-1)', () => {
    expect(tabOf(1, false)).toBe('events')
    expect(tabOf(3, false)).toBe('events')
    expect(tabOf(3, true)).toBe('versions')
    expect(tabOf({}, true)).toBe('events')
    expect(tabOf(9, true)).toBe('events')
  })
})

describe('sanitizePageData', () => {
  const base = defaultPageData(NOW)
  it('drops a site tab for a domain admin, keeps it for a site admin', () => {
    expect(sanitizePageData({ ...base, tab: 2 }, false, NOW).tab).toBe(0)
    expect(sanitizePageData({ ...base, tab: 2 }, true, NOW).tab).toBe(2)
  })
  it('keeps only one events sort column on a sortable column, and valid sizes', () => {
    const v = sanitizePageData({ ...base, eventsOptions: { page: 3, itemsPerPage: 50, sortBy: ['actor', 'time'], sortDesc: [false, true] } }, false, NOW)
    expect(v.eventsOptions).toEqual({ page: 3, itemsPerPage: 50, sortBy: ['actor'], sortDesc: [false] })
    const w = sanitizePageData({ ...base, eventsOptions: { page: 2, itemsPerPage: 7, sortBy: ['extrainfo'], sortDesc: [true] } }, false, NOW)
    expect(w.eventsOptions).toEqual({ page: 1, itemsPerPage: 10, sortBy: [], sortDesc: [] })
  })
  it('restores the old syslog "All" (-1) as the 10000 page size', () => {
    const v = sanitizePageData({ ...base, options: { page: 1, itemsPerPage: -1, sortBy: ['Time'], sortDesc: [true] } }, true, NOW)
    expect(v.options).toEqual({ page: 1, itemsPerPage: SYSLOG_ALL, sortBy: ['Time'], sortDesc: [true] })
  })
  it('cleans legacy values (old level 1000, [] comboboxes, null dates, unknown preset)', () => {
    const v = sanitizePageData(
      {
        ...base,
        logLevel: 1000 as unknown as LogsPageData['logLevel'],
        comp: null as unknown as string,
        eventsFromDate: null as unknown as string,
        eventsSelectedDateRange: 'bogus',
        eventsFilters: { eventTypes: [3, 'x'], levels: ['info', 'zzz'], userEmails: ['a@b.c', 4], categories: ['AUTHENTICATION'] } as unknown as LogsPageData['eventsFilters'],
      },
      true,
      NOW,
    )
    expect(v.logLevel).toBe('')
    expect(v.comp).toBe('')
    expect(v.eventsFromDate).toBe('2026-12-06')
    expect(v.eventsToDate).toBe('2026-12-13')
    expect(v.eventsSelectedDateRange).toBe('last24hours')
    expect(v.eventsFilters).toEqual({ eventTypes: [3], levels: ['info'], userEmails: ['a@b.c'], categories: ['AUTHENTICATION'] })
    expect(sanitizePageData({ ...base, logLevel: '4' }, true, NOW).logLevel).toBe('4')
  })
  it('defaults: Last 24 hours, custom today−7 … today, time desc, 10/page, versions by name', () => {
    expect(base.eventsSelectedDateRange).toBe('last24hours')
    expect([base.eventsFromDate, base.eventsToDate]).toEqual(['2026-12-06', '2026-12-13'])
    expect(base.eventsOptions).toEqual({ page: 1, itemsPerPage: 10, sortBy: ['time'], sortDesc: [true] })
    expect(base.versionsOptions.sortBy).toEqual(['componentName'])
  })
  it('sanitizeOpts copes with garbage', () => {
    expect(sanitizeOpts(null, [10], 10)).toEqual({ page: 1, itemsPerPage: 10, sortBy: [], sortDesc: [] })
  })
})

describe('eventsQuery', () => {
  const base = defaultPageData(NOW)
  it('ISO bounds computed now, single sort, default time DESC', () => {
    const q = eventsQuery({ ...base, eventsOptions: { page: 1, itemsPerPage: 10, sortBy: [], sortDesc: [] } }, NOW)!
    expect(q.sortBy).toBe('time')
    expect(q.sortDirection).toBe('DESC')
    expect(q.s).toBe(new Date(2026, 11, 12, 12, 0, 0).toISOString())
    expect(q.e).toBe(NOW.toISOString())
  })
  it('offset, sort direction and filters', () => {
    const q = eventsQuery(
      {
        ...base,
        eventsOptions: { page: 3, itemsPerPage: 20, sortBy: ['level'], sortDesc: [false] },
        eventsFilters: { eventTypes: [3], levels: ['err'], userEmails: ['u@x'], categories: ['SECURITY_INCIDENTS'] },
        eventsSearch: 'abc',
      },
      NOW,
    )!
    expect(q).toMatchObject({ offset: 40, limit: 20, sortBy: 'level', sortDirection: 'ASC', eventtype: [3], level: ['err'], email: ['u@x'], category: ['SECURITY_INCIDENTS'], text: 'abc' })
  })
  it('"Last month" is the previous calendar month; custom = start … end of day', () => {
    const lm = eventsQuery({ ...base, eventsSelectedDateRange: 'lastMonth' }, NOW)!
    expect(lm.s).toBe(new Date(2026, 10, 1).toISOString())
    expect(lm.e).toBe(new Date(2026, 10, 30, 23, 59, 59, 999).toISOString())
    const c = eventsQuery({ ...base, eventsSelectedDateRange: 'custom', eventsFromDate: '2026-12-01', eventsToDate: '2026-12-02' }, NOW)!
    expect(c.s).toBe(new Date(2026, 11, 1).toISOString())
    expect(c.e).toBe(new Date(2026, 11, 2, 23, 59, 59, 999).toISOString())
    expect(eventsQuery({ ...base, eventsSelectedDateRange: 'custom', eventsFromDate: '2026-12-05', eventsToDate: '2026-12-02' }, NOW)).toBeNull()
  })
})

describe('levels, categories, export', () => {
  it('level drives tone and label (ruling §7.8-9)', () => {
    expect([levelTone('info'), levelTone('warn'), levelTone('err'), levelTone('x'), levelTone(undefined)]).toEqual(['info', 'warn', 'err', 'unknown', 'unknown'])
    expect([levelLabelKey('info'), levelLabelKey('warn'), levelLabelKey('err'), levelLabelKey('')]).toEqual(['Info', 'Warning', 'Error', 'Unknown'])
  })
  it('has icons for the 13 server categories', () => {
    expect(Object.keys(CATEGORY_ICONS)).toHaveLength(13)
  })
  it('syslog level cells as old', () => {
    expect([2, 3, 4, 5, 6, 7].map((n) => syslogLevel(n).labelKey)).toEqual(['Error', 'Error', 'Warning', 'Information', 'Information', 'Debug'])
  })
  it('export carries actor, category and the admin (ruling §7.8-12)', () => {
    const e = { eventtype: 3, eventTypeStr: 'Login', category: 'AUTHENTICATION', categoryStr: 'Authentication', email: 's@x', actor: 'a@x', extrainfo: 'i', time: '2026-12-13T10:20:30', level: 'info' }
    const p = exportPayload(e, 'admin@nubo0.com', NOW)
    expect(p.event_info).toEqual({ eventtype: 3, eventTypeStr: 'Login', category: 'AUTHENTICATION', categoryStr: 'Authentication', actor: 'a@x', email: 's@x', time: e.time, level: 'info', extrainfo: 'i' })
    expect(p.metadata).toEqual({ exported_at: NOW.toISOString(), exported_by: 'admin@nubo0.com' })
    expect(exportFileName(e)).toBe('event-3-2026-12-13-10-20-30.json')
  })
})
