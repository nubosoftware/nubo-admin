import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import MockAdapter from 'axios-mock-adapter'
import { http } from '@/api/client'
import * as sm from '@/api/sessionMonitor'
import * as ai from '@/api/aiUsage'
import * as chat from '@/api/chatbot'
import { useSessionStore } from '@/stores/session'

let mock: MockAdapter
interface Seen { method?: string; url?: string; data?: unknown }
let seen: Seen

beforeEach(() => {
  setActivePinia(createPinia())
  mock = new MockAdapter(http)
  seen = {}
  mock.onAny().reply((cfg) => {
    seen = { method: cfg.method, url: cfg.url, data: cfg.data ? JSON.parse(cfg.data) : undefined }
    return [200, { status: 1 }]
  })
})

const F = '2026-12-12T10:00:00.000Z'
const T = '2026-12-13T10:00:00.000Z'
const alert: sm.AlertForm = {
  title: 'Security Alert', condition_prompt: 'when high', notify_method: 'email', notify_users: 'a@x.com, b@x.com',
  notify_entities: '', notify_text: 'Body {sessionUrl}', notify_subject: 'ALERT: {sessionTitle}',
}
const settings = { securityAnalystCustomInstructions: 'sa', frameAnalyzerCustomInstructions: '', filterSecrets: true, filterPIIs: false }
const svc: ai.AiServiceForm = {
  name: ' My GPT ', description: 'd', category: 'conversational_ai', riskLevel: 'high', accessMethod: 'web', allowed: false,
  status: 'active', domains: ['openai.com', ' chat.openai.com ', ''], urlPatterns: ['*://chat.openai.com/*'],
  applicationNames: [], windowTitlePatterns: ['*ChatGPT*'],
}
const svcBody = {
  name: 'My GPT', description: 'd', category: 'conversational_ai', riskLevel: 'high', accessMethod: 'web', allowed: false,
  status: 'active', domains: ['openai.com', 'chat.openai.com'], urlPatterns: ['*://chat.openai.com/*'],
  applicationNames: [], windowTitlePatterns: ['*ChatGPT*'],
}
const page = { offset: 20, limit: 10 }

type Case = [string, () => Promise<unknown>, Seen]
const cases: Case[] = [
  // Session list (inv §1.2)
  ['listSessions defaults', () => sm.listSessions({ offset: 0, limit: 10 }), { method: 'post', url: 'api/memsy-session', data: { offset: 0, limit: 10, sortBy: ['start_time'], sortDesc: [true] } }],
  ['listSessions full', () => sm.listSessions({ offset: 10, limit: 10, sortBy: ['start_time', 'email'], sortDesc: [true, false], search: ' bob ', from: F, to: new Date(T) }), { method: 'post', url: 'api/memsy-session', data: { offset: 10, limit: 10, sortBy: ['start_time', 'email'], sortDesc: [true, false], search: 'bob', from: F, to: T } }],
  ['listSessions drops computed/unknown sort keys with their direction', () => sm.listSessions({ offset: 0, limit: 10, sortBy: ['duration', 'deviceTitle', 'user'], sortDesc: [true, true, false] }), { method: 'post', url: 'api/memsy-session', data: { offset: 0, limit: 10, sortBy: ['deviceTitle'], sortDesc: [true] } }],
  ['listSessions severities/status/summary keys', () => sm.listSessions({ offset: 0, limit: 10, sortBy: ['security_threat_severity', 'it_issues_severity', 'status', 'sessionTitle'], sortDesc: [false, true] }), { method: 'post', url: 'api/memsy-session', data: { offset: 0, limit: 10, sortBy: ['security_threat_severity', 'it_issues_severity', 'status', 'sessionTitle'], sortDesc: [false, true, false, false] } }],
  ['listSessions caps the limit at 100, blank search omitted', () => sm.listSessions({ offset: 0, limit: 10000, search: '  ' }), { method: 'post', url: 'api/memsy-session', data: { offset: 0, limit: 100, sortBy: ['start_time'], sortDesc: [true] } }],
  ['getSession encodes the id', () => sm.getSession('a/b c'), { method: 'get', url: 'api/memsy-session/a%2Fb%20c' }],
  // Keys
  ['listKeys', () => sm.listKeys(), { method: 'get', url: 'api/monitor-keys' }],
  ['createKey', () => sm.createKey(), { method: 'post', url: 'api/monitor-keys', data: {} }],
  ['deleteKey encodes the key', () => sm.deleteKey('k/1#2'), { method: 'delete', url: 'api/monitor-keys/k%2F1%232' }],
  // Alerts
  ['listAlerts', () => sm.listAlerts(), { method: 'get', url: 'api/memsy-notification' }],
  ['createAlert email', () => sm.createAlert(alert), { method: 'post', url: 'api/memsy-notification', data: alert }],
  ['createAlert sms sends the title as the subject', () => sm.createAlert({ ...alert, notify_method: 'sms', notify_subject: '' }), { method: 'post', url: 'api/memsy-notification', data: { ...alert, notify_method: 'sms', notify_subject: 'Security Alert' } }],
  ['updateAlert only the editable fields', () => sm.updateAlert(7, { ...alert, id: 7, maindomain: 'x', create_user: 'u', createdAt: 'c', updatedAt: 'u' } as sm.AlertForm), { method: 'put', url: 'api/memsy-notification/7', data: alert }],
  ['deleteAlert', () => sm.deleteAlert(7), { method: 'delete', url: 'api/memsy-notification/7' }],
  // Settings
  ['getSettings', () => sm.getSettings(), { method: 'get', url: 'api/monitor-settings' }],
  ['saveSettings the four fields', () => sm.saveSettings({ ...settings, updatedAt: 'x', domain: 'd' } as sm.MonitorSettingsForm), { method: 'put', url: 'api/monitor-settings', data: settings }],
  ['resetSettings', () => sm.resetSettings(), { method: 'delete', url: 'api/monitor-settings' }],
  // AI usage A1–A4
  ['A1 listAiSessions minimal', () => ai.listAiSessions(page), { method: 'post', url: 'api/ai-usage-sessions', data: { ...page, sortBy: [], sortDesc: [] } }],
  ['A1 listAiSessions filters + range', () => ai.listAiSessions({ ...page, from: F, to: T, sortBy: ['first_detected', 'user', 'duration'], sortDesc: [true, false, true], ai_service: ' gpt ', service_type: 'web', risk_level: 'high' }), { method: 'post', url: 'api/ai-usage-sessions', data: { ...page, from: F, to: T, sortBy: ['first_detected'], sortDesc: [true], ai_service: 'gpt', service_type: 'web', risk_level: 'high' } }],
  ['A1 unset filters omitted (null / empty)', () => ai.listAiSessions({ ...page, ai_service: '', service_type: null, risk_level: undefined }), { method: 'post', url: 'api/ai-usage-sessions', data: { ...page, sortBy: [], sortDesc: [] } }],
  ['A2 listAiViolations', () => ai.listAiViolations({ ...page, to: T, sortBy: ['risk_level', 'evidence'], sortDesc: [true, true], violation_type: 'shadow_ai', service_name: 'Claude', risk_level: 'critical' }), { method: 'post', url: 'api/ai-policy-violations', data: { ...page, to: T, sortBy: ['risk_level'], sortDesc: [true], violation_type: 'shadow_ai', service_name: 'Claude', risk_level: 'critical' } }],
  ['A3 listAiPrompts sensitive true as a string', () => ai.listAiPrompts({ ...page, contains_sensitive_data: true, policy_compliance: 'needs_review', prompt_type: 'data_query' }), { method: 'post', url: 'api/ai-prompt-analysis', data: { ...page, sortBy: [], sortDesc: [], contains_sensitive_data: 'true', policy_compliance: 'needs_review', prompt_type: 'data_query' } }],
  ['A3 listAiPrompts sensitive false as a string', () => ai.listAiPrompts({ ...page, contains_sensitive_data: false }), { method: 'post', url: 'api/ai-prompt-analysis', data: { ...page, sortBy: [], sortDesc: [], contains_sensitive_data: 'false' } }],
  ['A3 listAiPrompts sensitive unset is omitted', () => ai.listAiPrompts({ ...page, contains_sensitive_data: null, sortBy: ['contains_sensitive_data', 'user'], sortDesc: [true, true] }), { method: 'post', url: 'api/ai-prompt-analysis', data: { ...page, sortBy: ['contains_sensitive_data'], sortDesc: [true] } }],
  ['A4 listAiExposures', () => ai.listAiExposures({ ...page, data_type: 'api_keys', exposure_method: 'copy_paste', ai_service: 'x', min_confidence: 0.6, max_confidence: 0.9, sortBy: ['confidence'], sortDesc: [true] }), { method: 'post', url: 'api/ai-sensitive-exposures', data: { ...page, sortBy: ['confidence'], sortDesc: [true], data_type: 'api_keys', exposure_method: 'copy_paste', ai_service: 'x', min_confidence: 0.6, max_confidence: 0.9 } }],
  ['A4 percent bounds are scaled to 0–1', () => ai.listAiExposures({ ...page, min_confidence: 60, max_confidence: 90 }), { method: 'post', url: 'api/ai-sensitive-exposures', data: { ...page, sortBy: [], sortDesc: [], min_confidence: 0.6, max_confidence: 0.9 } }],
  ['A4 max 100 (percent) and min 0 are not sent', () => ai.listAiExposures({ ...page, min_confidence: 0, max_confidence: 100 }), { method: 'post', url: 'api/ai-sensitive-exposures', data: { ...page, sortBy: [], sortDesc: [] } }],
  ['A4 negative min is not sent; max 0 is sent as 0.001 (the server ignores a falsy bound)', () => ai.listAiExposures({ ...page, min_confidence: -1, max_confidence: 0 }), { method: 'post', url: 'api/ai-sensitive-exposures', data: { ...page, sortBy: [], sortDesc: [], max_confidence: 0.001 } }],
  ['A4 a narrowed max is sent, a negative max is read as 0', () => ai.listAiExposures({ ...page, max_confidence: -5 }), { method: 'post', url: 'api/ai-sensitive-exposures', data: { ...page, sortBy: [], sortDesc: [], max_confidence: 0.001 } }],
  ['A4 min 0 with a narrowed max sends only the max', () => ai.listAiExposures({ ...page, min_confidence: 0, max_confidence: 0.5 }), { method: 'post', url: 'api/ai-sensitive-exposures', data: { ...page, sortBy: [], sortDesc: [], max_confidence: 0.5 } }],
  ['A4 full confidence range is not sent', () => ai.listAiExposures({ ...page, min_confidence: 0, max_confidence: 1 }), { method: 'post', url: 'api/ai-sensitive-exposures', data: { ...page, sortBy: [], sortDesc: [] } }],
  // A5/A6 registry
  ['A5 listAiServices no filters', () => ai.listAiServices({ offset: 0, limit: 10 }), { method: 'post', url: 'api/ai-service-registry', data: { offset: 0, limit: 10, sortBy: ['name'], sortDesc: [false] } }],
  ['A5 listAiServices filters, booleans as strings', () => ai.listAiServices({ offset: 0, limit: 500, category: 'code_assistant', risk_level: 'low', access_method: 'extension', status: 'learning', allowed: true, is_built_in: false }), { method: 'post', url: 'api/ai-service-registry', data: { offset: 0, limit: 100, sortBy: ['name'], sortDesc: [false], category: 'code_assistant', risk_level: 'low', access_method: 'extension', status: 'learning', allowed: 'true', is_built_in: 'false' } }],
  ['A6 listAiServiceNames', () => ai.listAiServiceNames(), { method: 'post', url: 'api/ai-service-registry', data: { offset: 0, limit: 100 } }],
  // A7–A9
  ['A7 createAiService arrays, editable fields only', () => ai.createAiService({ ...svc, id: 3, isBuiltIn: true } as ai.AiServiceForm), { method: 'post', url: 'api/ai-service-registry/create', data: svcBody }],
  ['A8 updateAiService', () => ai.updateAiService(3, svc), { method: 'put', url: 'api/ai-service-registry/3', data: svcBody }],
  ['A9 deleteAiService', () => ai.deleteAiService(3), { method: 'delete', url: 'api/ai-service-registry/3' }],
  // A10/A11
  ['A10 getAiSettings', () => ai.getAiSettings(), { method: 'get', url: 'api/ai-monitor-settings' }],
  ['A11 saveAiSettings the three fields', () => ai.saveAiSettings({ aiMonitoringEnabled: false, dynamicServiceLearning: true, aiAnalysisCustomInstructions: 'x', domain: 'd', status: 1 } as ai.AiMonitorSettingsForm), { method: 'put', url: 'api/ai-monitor-settings', data: { aiMonitoringEnabled: false, dynamicServiceLearning: true, aiAnalysisCustomInstructions: 'x' } }],
  // Chat history (inv §4.2)
  ['listHistory', () => chat.listHistory(), { method: 'get', url: 'api/chatbot/history' }],
  ['getChat encodes', () => chat.getChat('c 1/2'), { method: 'get', url: 'api/chatbot/history/c%201%2F2' }],
  ['deleteChat encodes', () => chat.deleteChat('c 1/2'), { method: 'delete', url: 'api/chatbot/history/c%201%2F2' }],
]

describe('M4 API modules', () => {
  it.each(cases)('%s', async (_n, call, want) => {
    await call()
    for (const k of Object.keys(want) as (keyof Seen)[]) expect(seen[k]).toEqual(want[k])
    if (want.data === undefined) expect(seen.data).toBeUndefined()
  })
})

describe('sessionMonitor', () => {
  it('getScreenshot GETs a blob, encodes each segment and keeps the "/"', async () => {
    let responseType: unknown
    mock.reset()
    mock.onAny().reply((cfg) => {
      seen = { method: cfg.method, url: cfg.url }
      responseType = cfg.responseType
      return [200, new Blob(['png']), { 'content-type': 'image/png' }]
    })
    const b = await sm.getScreenshot('3f2a-1/9 b#c.png')
    expect(await b.text()).toBe('png')
    expect(seen).toEqual({ method: 'get', url: 'api/memsy-screenshot/3f2a-1/9%20b%23c.png' })
    expect(responseType).toBe('blob')
    expect(sm.screenshotUrl('only')).toBe('api/memsy-screenshot/only')
  })
  it('getScreenshot: a JSON error body is readable (blob → {error})', async () => {
    mock.reset()
    mock.onAny().reply(404, new Blob([JSON.stringify({ error: 'Screenshot not found' })]))
    await expect(sm.getScreenshot('a/b.png')).rejects.toMatchObject({ response: { status: 404, data: { error: 'Screenshot not found' } } })
  })
  it('no token in any request URL; the auth header carries it', async () => {
    useSessionStore().adminLoginToken = 'tok123'
    let auth: unknown
    mock.reset()
    mock.onAny().reply((cfg) => {
      seen = { url: cfg.url }
      auth = cfg.headers?.Authorization
      return [200, new Blob(['x'])]
    })
    await sm.getScreenshot('s/f.png')
    expect(seen.url).not.toContain('tok123')
    expect(auth).toBe('OAuth tok123')
  })
  it('whitelistSort dedupes keys that map to the same server key', () => {
    expect(sm.whitelistSort(['start_time', 'createdAt', 'email'], [true, false, true], sm.SESSION_SORT_KEYS)).toEqual({
      sortBy: ['start_time', 'email'], sortDesc: [true, true],
    })
  })
  it('alert variables: the subject gets only four', () => {
    expect(sm.ALERT_SUBJECT_VARS).toEqual(['sessionId', 'sessionTitle', 'email', 'deviceTitle'])
    expect(sm.ALERT_TEXT_VARS).toHaveLength(9)
  })
})

describe('aiUsage.unwrapList', () => {
  it.each([
    ['array', ['a', 'b'], ['a', 'b']],
    ['JSON string', '["a","b"]', ['a', 'b']],
    ['double-encoded (old UI → server)', '["[\\"a\\"]"]', ['a']],
    ['double-encoded, several', '["[\\"openai.com\\",\\"chat.openai.com\\"]"]', ['openai.com', 'chat.openai.com']],
    ['triple-encoded', JSON.stringify([JSON.stringify([JSON.stringify(['x', 'y'])])]), ['x', 'y']],
    ['array holding an encoded list', ['["a","b"]', 'c'], ['a', 'b', 'c']],
    ['JSON-string scalar keeps its text', '"a"', ['"a"']],
    ['quoted title stays as written', '"\\"Untitled\\""', ['"\\"Untitled\\""']],
    ['string-encoded list unwraps', JSON.stringify(JSON.stringify(['a', 'b'])), ['a', 'b']],
    ['item parsing to a list of numbers stays', ['[12]'], ['[12]']],
    ['item parsing to a string stays', ['"a"'], ['"a"']],
    ['item parsing to an object stays', ['{"a":1}'], ['{"a":1}']],
    ['object items skipped', [{ a: 1 }, 'b'], ['b']],
    ['top-level object → []', { a: 1 }, []],
    ['number items kept as text', [12, 'b'], ['12', 'b']],
    ['plain string', 'openai.com', ['openai.com']],
    ['pattern that looks like a bracket but is not JSON', '[abc', ['[abc']],
    ['glob pattern kept', ['*://chat.openai.com/*'], ['*://chat.openai.com/*']],
    ['null', null, []],
    ['empty string', '', []],
    ['empty JSON list', '[]', []],
    ['empty-string items dropped', ['', ' a '], ['a']],
  ] as [string, unknown, string[]][])('%s', (_n, input, want) => {
    expect(ai.unwrapList(input)).toEqual(want)
  })
  it('serviceBody repairs a stored double-encoded list into a real array', () => {
    const body = ai.serviceBody({ ...svc, domains: '["[\\"a.com\\"]"]' as unknown as string[] })
    expect(body.domains).toEqual(['a.com'])
  })
})

describe('aiUsage.confidencePct', () => {
  it.each([
    ['0–1 string', '0.85', 85], ['0–1 number', 0.5, 50], ['1', 1, 100], ['0', 0, 0], ['already percent', 85, 85],
    ['percent string', '72.5', 72.5], ['clamped high', 150, 100], ['clamped low', -0.2, 0],
    ['null', null, null], ['undefined', undefined, null], ['empty', '', null], ['NaN', 'abc', null], ['object', {}, null],
  ] as [string, unknown, number | null][])('%s', (_n, v, want) => {
    const r = ai.confidencePct(v)
    if (want === null) expect(r).toBeNull()
    else expect(r).toBeCloseTo(want, 6)
  })
})

describe('chatbot.ChatHttpError', () => {
  it('sessionExpired: 401 always; 403 only with a non-JSON body', () => {
    expect(new chat.ChatHttpError(401, 'x').sessionExpired).toBe(true)
    expect(new chat.ChatHttpError(403, 'x', 'Forbidden').sessionExpired).toBe(true)
    expect(new chat.ChatHttpError(403, 'x', '{"error":"no"}').sessionExpired).toBe(false)
    expect(new chat.ChatHttpError(403, 'x').sessionExpired).toBe(false)
    expect(new chat.ChatHttpError(500, 'x', 'oops').sessionExpired).toBe(false)
  })
})

describe('aiUsage.serviceNameTaken', () => {
  it('pages through the registry, case-insensitive, ignoring the edited service', async () => {
    const all = Array.from({ length: 150 }, (_, i) => ({ id: i + 1, name: `svc${i + 1}` }))
    const bodies: unknown[] = []
    mock.reset()
    mock.onPost('api/ai-service-registry').reply((cfg) => {
      const b = JSON.parse(cfg.data) as { offset: number; limit: number }
      bodies.push(b)
      return [200, { status: 1, count: all.length, services: all.slice(b.offset, b.offset + b.limit) }]
    })
    expect(await ai.serviceNameTaken(' SVC140 ')).toBe(true)
    expect(bodies).toEqual([{ offset: 0, limit: 100 }, { offset: 100, limit: 100 }])
    expect(await ai.serviceNameTaken('svc140', 140)).toBe(false)
    expect(await ai.serviceNameTaken('nope')).toBe(false)
    expect(await ai.serviceNameTaken('  ')).toBe(false)
  })
})

describe('chatbot.streamMessage', () => {
  const fetchMock = vi.fn()
  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
    useSessionStore().adminLoginToken = 'tok'
  })
  afterEach(() => vi.unstubAllGlobals())

  it('new chat: POST api/chatbot/chat/new with SSE headers and the body', async () => {
    const res = new Response('data: {}\n\n', { status: 200 })
    fetchMock.mockResolvedValue(res)
    const ac = new AbortController()
    const out = await chat.streamMessage({ message: 'hi', context: { v: 1 }, signal: ac.signal })
    expect(out).toBe(res)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/chatbot/chat/new')
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({ Authorization: 'OAuth tok', Accept: 'text/event-stream', 'Content-Type': 'application/json' })
    expect(JSON.parse(init.body as string)).toEqual({ stream: true, message: 'hi', context: { v: 1 } })
    expect(init.signal).toBe(ac.signal)
  })
  it('existing chat: POST api/chatbot/chat/<id>/message (encoded); a temp- id is a new chat', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(new Response('', { status: 200 })))
    await chat.streamMessage({ chatId: 'c/1', message: 'm', context: {} })
    expect(fetchMock.mock.calls[0][0]).toBe('/api/chatbot/chat/c%2F1/message')
    await chat.streamMessage({ chatId: 'temp-123', message: 'm', context: {} })
    expect(fetchMock.mock.calls[1][0]).toBe('/api/chatbot/chat/new')
  })
  it('no token → no Authorization header', async () => {
    useSessionStore().adminLoginToken = ''
    fetchMock.mockResolvedValue(new Response('', { status: 200 }))
    await chat.streamMessage({ message: 'm', context: {} })
    expect((fetchMock.mock.calls[0][1] as RequestInit).headers).not.toHaveProperty('Authorization')
  })
  it.each([
    ['plugin {error}', 500, JSON.stringify({ status: 0, error: 'Internal server error' }), 'Internal server error', false],
    ['plugin 401', 401, JSON.stringify({ error: 'Unauthorized' }), 'Unauthorized', true],
    ['{message}', 400, JSON.stringify({ message: 'Message is required' }), 'Message is required', false],
    ['core text/plain 403 (no login) → expired', 403, 'Forbidden', '403', true],
    ['plugin JSON 403 → not expired', 403, JSON.stringify({ status: 0, error: 'Access denied' }), 'Access denied', false],
    ['empty body', 502, '', '502', false],
  ] as [string, number, string, string, boolean][])('non-2xx (%s) → ChatHttpError', async (_n, status, body, text, expired) => {
    fetchMock.mockResolvedValue(new Response(body, { status }))
    const err = await chat.streamMessage({ message: 'm', context: {} }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(chat.ChatHttpError)
    expect(err).toMatchObject({ status, sessionExpired: expired })
    expect((err as Error).message).toContain(text)
  })
  it('a network failure rejects as fetch does', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(chat.streamMessage({ message: 'm', context: {} })).rejects.toBeInstanceOf(TypeError)
  })
  it('apiUrl joins the base and the path', () => {
    expect(chat.apiUrl('api/x')).toBe('/api/x')
    expect(chat.chatSendPath()).toBe('api/chatbot/chat/new')
  })
})
