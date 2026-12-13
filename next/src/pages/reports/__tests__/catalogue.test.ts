import { describe, expect, it } from 'vitest'
import { REPORTS, REPORT_HEADER_KEYS, findReport, headerKey, headerLabel } from '../catalogue'
import reportsEn from '@/locales/pages/reports.en.json'
import reportsIw from '@/locales/pages/reports.iw.json'

const en = reportsEn as Record<string, string>
const iw = reportsIw as Record<string, string>

describe('reports catalogue (inv §6.2)', () => {
  it.each([
    ['8', 'Blocked/Disabled Logins', true, false],
    ['3', 'Active users', false, false],
    ['1', 'App list by user', false, false],
    ['2', 'Number of users per platform', false, false],
    ['4', 'App usage by user', false, false],
    ['5', 'Session Report', true, false],
    ['6', 'Daily Active Sessions', true, true],
    ['7', 'Daily Active Users', true, true],
  ])('report %s = %s, range %s, chart %s', (code, label, hasDateRange, hasChart) => {
    const r = findReport(code)!
    expect(r).toMatchObject({ code, labelKey: label, hasDateRange, hasChart })
    expect(r.icon).toBeTruthy()
    expect(en[label]).toBe(label)
    expect(iw[label]).toBeTruthy()
  })
  it('has exactly the 8 server reports, codes unique', () => {
    expect(REPORTS.map((r) => r.code).sort()).toEqual(['1', '2', '3', '4', '5', '6', '7', '8'])
  })
  it('unknown code → undefined', () => {
    expect(findReport('9')).toBeUndefined()
    expect(findReport('')).toBeUndefined()
  })
})

describe('report column headers', () => {
  const t = (k: string) => (k in en ? en[k] : k)
  it('every known server header has a locale key in en and iw whose English text is the header', () => {
    for (const [header, key] of Object.entries(REPORT_HEADER_KEYS)) {
      expect(headerKey(header)).toBe(key)
      expect(en[key]).toBe(header)
      expect(iw[key]).toBeTruthy()
    }
  })
  it('covers every header the server sends (generateReports.js)', () => {
    const server = ['Event Time', 'Email', 'Title', 'Description', 'Device Name', 'IMEI', 'Insert Time', 'Package Name',
      'App Name', 'Version Name', 'Version Code', 'Platform', 'Connected Users', 'User', 'Day', 'Count', 'Seconds',
      'Device ID', 'Start Time', 'End Time', 'Gateway', 'Session Duration', 'Active Seconds', 'Date', 'Sessions', 'Users']
    for (const h of server) expect(headerKey(h)).toBeDefined()
  })
  it('falls back to the raw server text', () => {
    expect(headerKey('New Column')).toBeUndefined()
    expect(headerKey('constructor')).toBeUndefined()
    expect(headerLabel('New Column', t)).toBe('New Column')
    expect(headerLabel('Session Duration', () => 'משך')).toBe('משך')
    expect(headerLabel('Session Duration', (k) => k)).toBe('Session Duration')
  })
})
