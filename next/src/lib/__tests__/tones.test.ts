import { describe, expect, it } from 'vitest'
import en from '@/locales/en.json'
import iw from '@/locales/iw.json'
import {
  ENUM_MAPS,
  TONES,
  accessMethodTones,
  complianceTones,
  dataTypeTones,
  enumOptions,
  exposureMethodTones,
  hashTone,
  lookupTone,
  promptTypeTones,
  registryCategoryTones,
  registryStatusTones,
  serviceTypeTones,
  sessionStatusTones,
  severityRank,
  severityTones,
  toneClass,
  violationTypeTones,
} from '@/lib/tones'

const keys = (m: { entries: Record<string, unknown> }) => Object.keys(m.entries)

describe('enum maps hold the plugin model values (memsy 0.3.19 src/model.ts)', () => {
  it.each([
    ['severity', severityTones, ['low', 'medium', 'high', 'critical']],
    ['sessionStatus', sessionStatusTones, ['active', 'processing', 'completed', 'error']],
    ['compliance', complianceTones, ['compliant', 'violation', 'needs_review', 'unknown']],
    ['violationType', violationTypeTones, ['shadow_ai', 'unauthorized_service', 'data_exposure', 'policy_breach']],
    ['exposureMethod', exposureMethodTones, ['prompt', 'file_upload', 'screen_share', 'copy_paste']],
    ['dataType', dataTypeTones, ['credentials', 'api_keys', 'source_code', 'personal_data', 'financial_data', 'health_data', 'proprietary_info', 'other']],
    ['registryCategory', registryCategoryTones, [
      'conversational_ai', 'code_assistant', 'content_generation', 'research_analysis', 'writing_assistant', 'translation',
      'voice_audio', 'api_integration', 'browser_extension', 'desktop_application', 'mobile_application',
      'business_intelligence', 'other',
    ]],
    ['accessMethod', accessMethodTones, ['web', 'desktop', 'mobile', 'api', 'extension']],
    ['registryStatus', registryStatusTones, ['active', 'learning', 'rejected']],
    ['serviceType', serviceTypeTones, ['web', 'application', 'extension', 'api', 'unknown']],
    ['promptType', promptTypeTones, ['code_generation', 'data_query', 'sensitive_request', 'research', 'content_creation', 'analysis', 'translation', 'other']],
  ] as const)('%s', (_n, map, values) => {
    expect(keys(map)).toEqual(values)
  })
  it('every entry has a known tone, an icon and a label key present in en and iw (real Hebrew)', () => {
    const e = en as Record<string, string>
    const h = iw as Record<string, string>
    for (const map of Object.values(ENUM_MAPS)) {
      for (const entry of [...Object.values(map.entries), map.unknown]) {
        expect(TONES).toContain(entry.tone)
        expect(entry.icon).toBeTruthy()
        expect(e[entry.labelKey], entry.labelKey).toBeTruthy()
        expect(h[entry.labelKey], entry.labelKey).toMatch(/[֐-׿]/)
      }
    }
  })
})

describe('lookupTone', () => {
  it('is case-insensitive and trims', () => {
    expect(lookupTone(severityTones, 'HIGH').labelKey).toBe(severityTones.entries.high.labelKey)
    expect(lookupTone(severityTones, ' Critical ').value).toBe('critical')
  })
  it('severity: unknown or missing → neutral "Unknown"', () => {
    for (const v of [undefined, null, '', 'bogus', 3]) {
      const r = lookupTone(severityTones, v)
      expect(r.tone).toBe('neutral')
      expect(r.labelKey).toBe('enum-unknown')
      expect(r.value).toBeNull()
    }
  })
  it('other maps: an unrecognised value is shown raw (neutral), a missing one as Unknown', () => {
    const r = lookupTone(registryCategoryTones, 'quantum_ai')
    expect(r).toMatchObject({ tone: 'neutral', value: null, raw: 'quantum_ai' })
    expect(lookupTone(registryCategoryTones, null).raw).toBeUndefined()
  })
  it('severity tones escalate low → critical', () => {
    expect(['low', 'medium', 'high', 'critical'].map((v) => lookupTone(severityTones, v).tone)).toEqual(['neutral', 'warn', 'alert', 'bad'])
  })
})

describe('severityRank', () => {
  it('orders critical > high > medium > low > unknown, case-insensitive', () => {
    expect(['Low', 'critical', undefined, 'HIGH', 'medium'].sort((a, b) => severityRank(b) - severityRank(a))).toEqual([
      'critical', 'HIGH', 'medium', 'Low', undefined,
    ])
  })
})

describe('enumOptions', () => {
  it('gives value/label pairs in map order with translated labels', () => {
    const t = (k: string) => `T(${k})`
    expect(enumOptions(accessMethodTones, t)[0]).toEqual({ value: 'web', label: 'T(enum-access-web)' })
    expect(enumOptions(accessMethodTones, t)).toHaveLength(5)
  })
})

describe('hashTone / toneClass', () => {
  it('hashTone is stable and spreads names over hue tones', () => {
    expect(hashTone('ChatGPT')).toBe(hashTone('ChatGPT'))
    const set = new Set(['ChatGPT', 'Claude', 'Gemini', 'Copilot', 'DeepSeek', 'Perplexity', 'Grok', 'Bedrock'].map(hashTone))
    expect(set.size).toBeGreaterThan(2)
    expect(TONES).toContain(hashTone(''))
  })
  it('every tone has dot/text/bar classes', () => {
    for (const t of TONES) {
      const c = toneClass(t)
      expect(c.dot).toMatch(/^bg-/)
      expect(c.text).toMatch(/^text-/)
      expect(c.bar).toMatch(/^bg-/)
    }
  })
})

describe('lookupTone: own keys only', () => {
  it.each(['constructor', '__proto__', 'toString', 'hasOwnProperty'])('%s → unknown', (v) => {
    const r = lookupTone(severityTones, v)
    expect(r.value).toBeNull()
    expect(r.labelKey).toBe('enum-unknown')
    expect(lookupTone(registryCategoryTones, v)).toMatchObject({ value: null, raw: v })
  })
})
