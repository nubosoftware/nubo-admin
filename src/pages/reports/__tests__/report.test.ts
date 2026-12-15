import { describe, expect, it } from 'vitest'
import reportsEn from '@/locales/pages/reports.en.json'
import reportsIw from '@/locales/pages/reports.iw.json'
import { REPORTS } from '../catalogue'
import {
  CAPPED_REPORTS,
  ROW_CAP,
  buildRows,
  colKey,
  defaultState,
  filterRows,
  formatCell,
  formatDuration,
  fromLegacy,
  sanitizeState,
  sortRows,
  toLegacy,
} from '../report'

describe('report helpers', () => {
  it('column key = header with spaces → _', () => {
    expect(colKey('Session Duration')).toBe('Session_Duration')
    expect(colKey('Email')).toBe('Email')
  })

  it('builds rows from headers/values; daily reports (6, 7) sorted by date ascending (§6.8-7)', () => {
    const headers = ['Date', 'Sessions', 'Active Seconds']
    const values = [['2026-12-03', 3, 30], ['2026-12-01', 1, 10], ['2026-12-02', 2, 20]]
    expect(buildRows('6', headers, values).map((r) => r.Date)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03'])
    expect(buildRows('7', headers, values).map((r) => r.Date)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03'])
    // other reports keep the server order
    expect(buildRows('5', headers, values).map((r) => r.Date)).toEqual(['2026-12-03', '2026-12-01', '2026-12-02'])
  })

  it('Session Duration is H:MM:SS (§6.8-8)', () => {
    expect(formatDuration(0)).toBe('0:00:00')
    expect(formatDuration(65)).toBe('0:01:05')
    expect(formatDuration(3725)).toBe('1:02:05')
    expect(formatDuration(90061)).toBe('25:01:01')
    expect(formatDuration('125')).toBe('0:02:05')
    expect(formatDuration(null)).toBe('')
    expect(formatDuration('x')).toBe('x')
  })

  it('formats time columns as a localized date-time, others raw', () => {
    const iso = '2026-12-01T10:30:00.000Z'
    for (const k of ['Insert_Time', 'Start_Time', 'End_Time', 'Event_Time']) {
      const s = formatCell(k, iso)
      expect(s).not.toBe(iso)
      expect(s).toMatch(/2026/)
    }
    expect(formatCell('Session_Duration', 61)).toBe('0:01:01')
    expect(formatCell('Email', 'a@b.c')).toBe('a@b.c')
    expect(formatCell('Count', 5)).toBe(5)
    expect(formatCell('Email', null)).toBe('')
  })

  it('search matches raw or displayed values in any column, case-insensitive', () => {
    const rows = buildRows('5', ['Email', 'Session Duration'], [['Alice@x.com', 3725], ['bob@x.com', 10]])
    expect(filterRows(rows, ['Email', 'Session_Duration'], 'alice').map((r) => r.Email)).toEqual(['Alice@x.com'])
    expect(filterRows(rows, ['Email', 'Session_Duration'], '1:02:05').map((r) => r.Email)).toEqual(['Alice@x.com'])
    expect(filterRows(rows, ['Email', 'Session_Duration'], '  ')).toHaveLength(2)
  })

  it('multi-sort: numbers numeric, strings natural, stable, desc', () => {
    const rows = buildRows('1', ['A', 'B'], [['x', 10], ['y', 9], ['x', 2], ['y', 100]])
    expect(sortRows(rows, [{ id: 'B', desc: false }]).map((r) => r.B)).toEqual([2, 9, 10, 100])
    expect(sortRows(rows, [{ id: 'A', desc: true }, { id: 'B', desc: false }]).map((r) => `${r.A}${r.B}`))
      .toEqual(['y9', 'y100', 'x2', 'x10'])
    // unknown sort ids are ignored
    expect(sortRows(rows, [{ id: 'Nope', desc: false }]).map((r) => r.B)).toEqual([10, 9, 2, 100])
  })

  it('capped reports are 5–8 at 10 000 rows (§6.8-3)', () => {
    expect([...CAPPED_REPORTS].sort()).toEqual(['5', '6', '7', '8'])
    expect(ROW_CAP).toBe(10000)
  })

  it('range ids stay compatible with the old stored values', () => {
    expect(fromLegacy('last_month')).toBe('lastMonth')
    expect(fromLegacy('this_day')).toBe('today')
    expect(fromLegacy('custom')).toBe('custom')
    expect(fromLegacy('junk')).toBe('lastMonth')
    expect(toLegacy('last7')).toBe('last_7_days')
  })

  it('sanitises stored state', () => {
    expect(sanitizeState({ options: 'x', search: 5, selectedDateRange: 'bad', fromDate: 'no', toDate: 1 } as never))
      .toEqual(defaultState())
    expect(sanitizeState({
      options: { sortBy: ['Email', 3, 'Date'], sortDesc: [true], itemsPerPage: 25, page: 4 },
      search: 'a',
      selectedDateRange: 'custom',
      fromDate: '2026-01-01',
      toDate: '2026-02-01',
    } as never)).toEqual({
      options: { sortBy: ['Email', 'Date'], sortDesc: [true, false], itemsPerPage: 25 },
      search: 'a',
      selectedDateRange: 'custom',
      fromDate: '2026-01-01',
      toDate: '2026-02-01',
    })
    // a stored custom range with from > to, or unparseable dates, resets to the default range
    const reset = { selectedDateRange: 'last_month', fromDate: '', toDate: '' }
    expect(sanitizeState({ ...defaultState(), selectedDateRange: 'custom', fromDate: '2026-03-10', toDate: '2026-03-01' })).toMatchObject(reset)
    expect(sanitizeState({ ...defaultState(), selectedDateRange: 'custom', fromDate: '2026-02-31', toDate: '2026-03-01' })).toMatchObject(reset)
    expect(sanitizeState({ ...defaultState(), selectedDateRange: 'custom', fromDate: '', toDate: '2026-03-01' })).toMatchObject(reset)
    expect(sanitizeState({ ...defaultState(), selectedDateRange: 'custom', fromDate: '2026-03-01', toDate: '2026-03-01' }))
      .toMatchObject({ selectedDateRange: 'custom', fromDate: '2026-03-01', toDate: '2026-03-01' })
    expect(sanitizeState({ ...defaultState(), options: { sortBy: [], sortDesc: [], itemsPerPage: 7 } }).options.itemsPerPage).toBe(10)
  })
})

describe('reports locale', () => {
  const en = reportsEn as Record<string, string>
  const iw = reportsIw as Record<string, string>
  it('page strings exist in en and iw (Hebrew)', () => {
    for (const k of ['Download CSV', 'Report', 'Time Period', 'Could not load the report', 'Retry']) {
      expect(en[k]).toBe(k)
      expect(iw[k]).toMatch(/[\u0590-\u05FF]/)
    }
  })
  it('report labels are Hebrew in iw', () => {
    for (const r of REPORTS) expect(iw[r.labelKey]).toMatch(/[\u0590-\u05FF]/)
  })
})
