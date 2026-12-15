import { describe, expect, it } from 'vitest'
import { createAppI18n } from '@/i18n'
import en from '@/locales/pages/plugins.en.json'
import iw from '@/locales/pages/plugins.iw.json'

const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
const SAME_IN_IW = new Set<string>([])

describe('plugins area locale files', () => {
  it('en and iw have the same keys, the same {placeholders}, and real Hebrew', () => {
    expect(Object.keys(iw).sort()).toEqual(Object.keys(en).sort())
    for (const [k, v] of Object.entries(en)) {
      const h = (iw as Record<string, string>)[k]!
      expect(vars(h), k).toEqual(vars(v))
      if (!SAME_IN_IW.has(k)) expect(h, k).toMatch(/[֐-׿]/)
    }
  })

  it('every key renders through the app i18n (no message-compiler surprises)', () => {
    const t = createAppI18n({}).global.t as (k: string, p?: Record<string, unknown>) => string
    for (const [k, v] of Object.entries(en)) {
      const params = Object.fromEntries(vars(v).map((n) => [n, `<${n}>`]))
      expect(t(k, params), k).toBe(v.replace(/\{(\w+)\}/g, '<$1>'))
    }
  })
})
