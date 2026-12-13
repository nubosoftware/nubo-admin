import { describe, expect, it } from 'vitest'
import { createAppI18n, loadMessages } from '@/i18n'
import { ALERT_VAR_TOKENS } from '@/api/sessionMonitor'

const files = import.meta.glob('../locales/pages/*.json', { eager: true }) as Record<string, { default: Record<string, string> }>
const areas = ['sessionMonitor', 'aiUsage', 'chat']
const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
// Values that stay the same in Hebrew (product/protocol names).
const SAME_IN_IW = new Set(['SMS', 'API', 'sm-alert-default-condition', 'ai-access-api'])

describe('M4 area locale files', () => {
  it.each(areas)('%s: en and iw have the same keys, the same {placeholders}, and real Hebrew', (area) => {
    const en = files[`../locales/pages/${area}.en.json`]?.default
    const iw = files[`../locales/pages/${area}.iw.json`]?.default
    expect(en).toBeDefined()
    expect(iw).toBeDefined()
    expect(Object.keys(iw).sort()).toEqual(Object.keys(en).sort())
    for (const k of Object.keys(en)) {
      expect(vars(iw[k]!), k).toEqual(vars(en[k]!))
      if (!SAME_IN_IW.has(k)) expect(iw[k], k).toMatch(/[֐-׿]/)
    }
  })

  it('are merged into the app messages and render (no message-compiler surprises)', () => {
    const i18n = createAppI18n({})
    const t = i18n.global.t as (k: string, p?: Record<string, unknown>) => string
    for (const area of areas) {
      for (const [k, v] of Object.entries(files[`../locales/pages/${area}.en.json`]!.default)) {
        const params = Object.fromEntries(vars(v).map((n) => [n, `<${n}>`]))
        expect(t(k, params), k).toBe(v.replace(/\{(\w+)\}/g, '<$1>'))
      }
    }
    const m = loadMessages({}) as Record<string, Record<string, string>>
    expect(m.iw['Session monitoring']).toBe('ניטור סשנים')
    expect(m.iw['Shows findings up to the end of the range']).toBeTruthy()
    expect(m.iw['Thinking...']).toBe('חושב...')
    expect(m.iw['Delete']).toBe('מחק') // confirm buttons in the M4 pages
  })

  it('the default alert template keeps the literal {var} tokens when rendered with ALERT_VAR_TOKENS', () => {
    const t = createAppI18n({}).global.t as (k: string, p?: Record<string, unknown>) => string
    expect(t('sm-alert-default-subject', ALERT_VAR_TOKENS)).toBe('SECURITY ALERT: {sessionTitle}')
    const text = t('sm-alert-default-text', ALERT_VAR_TOKENS)
    for (const v of ['email', 'deviceTitle', 'sessionId', 'securitySeverity', 'itSeverity', 'sessionSummary', 'overallAssessment', 'sessionUrl']) {
      expect(text).toContain(`{${v}}`)
    }
  })

  it('the plugin gate title interpolates the display name', () => {
    const i18n = createAppI18n({})
    const t = i18n.global.t as (k: string, p?: Record<string, unknown>) => string
    expect(t('{name} is not enabled on this server', { name: t('Session monitoring') })).toBe('Session monitoring is not enabled on this server')
    i18n.global.locale.value = 'iw'
    expect(t('{name} is not enabled on this server', { name: t('Session monitoring') })).toBe('ניטור סשנים אינו מופעל בשרת זה')
  })
})
