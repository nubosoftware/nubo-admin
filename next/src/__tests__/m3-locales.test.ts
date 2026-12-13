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
})
