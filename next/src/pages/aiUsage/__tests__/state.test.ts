import { describe, expect, it } from 'vitest'
import {
  activeFilters,
  aiDuration,
  defaultPageData,
  exportFileName,
  exportPayload,
  findingsQuery,
  interactionTone,
  safeHttpUrl,
  sanitizePageData,
  tabOf,
  type AiPageData,
} from '@/pages/aiUsage/state'
import type { AiUsageSession } from '@/api/aiUsage'

const NOW = new Date('2026-12-13T12:00:00.000Z')
const t = (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k)

describe('page state sanitising', () => {
  it('garbage falls back to the defaults', () => {
    const v = sanitizePageData({
      tab: 9, selectedDateRange: 'forever', fromDate: 'x', toDate: 3,
      usageSessionOptions: { page: -1, itemsPerPage: 1000, sortBy: ['user', 'duration', 'risk_level'], sortDesc: [true, true, false] },
      sessionFilters: { ai_service: 7, service_type: 'Text Generation', risk_level: 'HIGH' },
      violationFilters: 'nope', promptFilters: { contains_sensitive_data: 'maybe', policy_compliance: true },
      exposureFilters: { confidence: [80, 20] },
    } as unknown as AiPageData, NOW)
    const d = defaultPageData(NOW)
    expect(v.tab).toBe(0)
    expect(v.selectedDateRange).toBe('last24hours')
    expect(v.fromDate).toBe(d.fromDate)
    expect(v.usageSessionOptions).toEqual({ page: 1, itemsPerPage: 10, sortBy: ['risk_level'], sortDesc: [false] })
    expect(v.sessionFilters).toEqual({ ai_service: '', service_type: '', risk_level: '' })
    expect(v.violationFilters).toEqual(d.violationFilters)
    expect(v.promptFilters.contains_sensitive_data).toBe('')
    expect(v.promptFilters.policy_compliance).toBe('')
    expect(v.exposureFilters.confidence).toEqual([0, 100])
  })
  it('keeps valid values; booleans become tri-state strings; legacy detected_time sort is mapped', () => {
    const v = sanitizePageData({
      ...defaultPageData(NOW), tab: 3, selectedDateRange: 'lastYear',
      sensitiveExposureOptions: { page: 2, itemsPerPage: 20, sortBy: ['detected_time'], sortDesc: [true] },
      promptFilters: { ai_service: ' ChatGPT ', prompt_type: 'research', policy_compliance: 'needs_review', contains_sensitive_data: true },
      exposureFilters: { data_type: 'api_keys', ai_service: '', exposure_method: 'copy_paste', confidence: [40, 90] },
    } as unknown as AiPageData, NOW)
    expect(v.tab).toBe(3)
    expect(v.selectedDateRange).toBe('lastYear')
    expect(v.sensitiveExposureOptions).toEqual({ page: 2, itemsPerPage: 20, sortBy: ['detected_at'], sortDesc: [true] })
    expect(v.promptFilters).toEqual({ ai_service: 'ChatGPT', prompt_type: 'research', policy_compliance: 'needs_review', contains_sensitive_data: 'true' })
    expect(v.exposureFilters.confidence).toEqual([40, 90])
  })
  it('tabOf maps indexes, unknown → sessions', () => {
    expect(tabOf(4)).toBe('registry')
    expect(tabOf('1')).toBe('sessions')
  })
})

describe('findingsQuery (B9 bodies before the API module)', () => {
  it('sessions: offset/limit from the options, range from now, unset filters null', () => {
    const ps = { ...defaultPageData(NOW), usageSessionOptions: { page: 3, itemsPerPage: 20, sortBy: ['first_detected'], sortDesc: [true] } }
    expect(findingsQuery('sessions', ps, NOW)).toEqual({
      offset: 40, limit: 20, sortBy: ['first_detected'], sortDesc: [true],
      from: '2026-12-12T12:00:00.000Z', to: '2026-12-13T12:00:00.000Z',
      ai_service: null, service_type: null, risk_level: null,
    })
  })
  it('prompts: tri-state to boolean/null; exposures: percent ÷ 100', () => {
    const ps = defaultPageData(NOW)
    ps.promptFilters = { ai_service: '', prompt_type: '', policy_compliance: 'violation', contains_sensitive_data: 'false' }
    ps.exposureFilters = { data_type: '', ai_service: 'x', exposure_method: '', confidence: [25, 75] }
    expect(findingsQuery('prompts', ps, NOW)).toMatchObject({ policy_compliance: 'violation', contains_sensitive_data: false })
    expect(findingsQuery('exposures', ps, NOW)).toMatchObject({ ai_service: 'x', min_confidence: 0.25, max_confidence: 0.75 })
  })
  it('a reversed custom range → null (no request)', () => {
    const ps = { ...defaultPageData(NOW), selectedDateRange: 'custom', fromDate: '2026-12-10', toDate: '2026-12-01' }
    expect(findingsQuery('violations', ps, NOW)).toBeNull()
  })
  it('activeFilters drops empty values and the full confidence range', () => {
    expect(activeFilters({ a: '', b: 'x', confidence: [0, 100] })).toEqual({ b: 'x' })
    expect(activeFilters({ confidence: [10, 100] })).toEqual({ confidence: [10, 100] })
  })
})

describe('cell helpers', () => {
  it('durations', () => {
    expect(aiDuration('2026-12-13T10:00:00Z', '2026-12-13T11:02:03Z', t)).toBe('sm-duration-hms:{"h":1,"m":2,"s":3}')
    expect(aiDuration('2026-12-13T10:00:00Z', '2026-12-13T10:02:03Z', t)).toBe('sm-duration-ms:{"m":2,"s":3}')
    expect(aiDuration('2026-12-13T10:00:00Z', '2026-12-13T10:00:00Z', t)).toBe('ai-duration-less-than-second')
    expect(aiDuration(null, 'x', t)).toBe('N/A')
  })
  it('tones, urls; no local percent helper (confidencePct from the API module is the one)', async () => {
    expect(Object.keys(await import('@/pages/aiUsage/state'))).not.toContain('toPercent')
    expect([0, 1, 5, 20, 21].map(interactionTone)).toEqual(['neutral', 'info', 'ok', 'warn', 'bad'])
    expect(safeHttpUrl('https://chat.openai.com/c/1')).toBe('https://chat.openai.com/c/1')
    expect(safeHttpUrl('javascript:alert(1)')).toBeNull()
    expect(safeHttpUrl('chat.openai.com')).toBeNull()
  })
  it('export payload carries the admin e-mail and parsed risk factors', () => {
    const r = {
      id: 'r1', session_id: 'abc/123', ai_service_name: 'ChatGPT', service_type: 'web', service_url: null, detection_method: 'url_pattern',
      detection_confidence: 0.9, first_detected: 'a', last_detected: 'b', interaction_count: 2, risk_level: 'high',
      risk_factors: '["pasted code"]', maindomain: 'nubo0.com', session: { email: 'u@nubo0.com', deviceId: 'd1', deviceTitle: 'Pixel' },
      createdAt: '', updatedAt: '',
    } as AiUsageSession
    const p = exportPayload(r, 'admin@nubo0.com', NOW)
    expect(p.metadata).toEqual({ exported_at: NOW.toISOString(), exported_by: 'admin@nubo0.com' })
    expect(p.risk_factors).toEqual(['pasted code'])
    expect(p.user_info).toEqual({ email: 'u@nubo0.com', device_id: 'd1', device_title: 'Pixel' })
    expect(exportFileName(r, NOW)).toMatch(/^ai-session-abc_123-2026-12-13-\d\d-00-00\.json$/)
  })
})
