import { describe, expect, it } from 'vitest'
import { loadMessages } from '@/i18n'

const files = import.meta.glob('../locales/pages/*.json', { eager: true }) as Record<string, { default: Record<string, string> }>
const areas = ['entra', 'ldap', 'exchange', 'security', 'reports', 'logs']
const titles: Record<string, string> = {
  entra: 'Microsoft Entra ID', ldap: 'LDAP Domains', exchange: 'Exchange Setup', security: 'Security Settings',
  reports: 'Reports', logs: 'Logs',
}

describe('M3 area locale files', () => {
  it.each(areas)('%s has en and iw files with the same keys and the page title', (area) => {
    const en = files[`../locales/pages/${area}.en.json`]?.default
    const iw = files[`../locales/pages/${area}.iw.json`]?.default
    expect(en).toBeDefined()
    expect(iw).toBeDefined()
    expect(Object.keys(iw).sort()).toEqual(Object.keys(en).sort())
    expect(en[titles[area]]).toBe(titles[area])
  })
  it('are merged into the app messages', () => {
    const m = loadMessages({}) as Record<string, Record<string, string>>
    expect(m.en['Saved. Synchronization started in the background.']).toBe('Saved. Synchronization started in the background.')
    expect(m.en['report-col-session-duration']).toBe('Session Duration')
    expect(m.iw['The log server did not answer']).toBeTruthy()
  })
  it('a key shared by several iw files has one value (logs no longer shadows the Hebrew "Download")', () => {
    const seen: Record<string, string> = {}
    const clashes: string[] = []
    for (const [file, mod] of Object.entries(files)) {
      if (!file.endsWith('.iw.json')) continue
      for (const [k, v] of Object.entries(mod.default)) {
        if (k in seen && seen[k] !== v) clashes.push(`${file}: ${k}`)
        seen[k] = v
      }
    }
    expect(clashes).toEqual([])
    expect(files['../locales/pages/logs.iw.json'].default.Download).toBeUndefined()
    expect((loadMessages({}) as Record<string, Record<string, string>>).iw.Download).toBe('הורדה')
  })
  it('kit strings are translated', () => {
    const m = loadMessages({}) as Record<string, Record<string, string>>
    const want: Record<string, string> = {
      'Available in the Enterprise edition': 'זמין במהדורת Enterprise',
      'The enterprise module is not available on this server': 'מודול ה-Enterprise אינו זמין בשרת זה',
      "You don't have permission to view this page": 'אין לך הרשאה לצפות בדף זה',
      'The start date must be on or before the end date': 'תאריך ההתחלה חייב להיות לפני תאריך הסיום או באותו יום',
      'Show password': 'הצג סיסמה',
      'Hide password': 'הסתר סיסמה',
    }
    for (const [k, v] of Object.entries(want)) {
      expect(m.en[k]).toBe(k)
      expect(m.iw[k]).toBe(v)
    }
  })
})
