import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { AxiosError, AxiosHeaders } from 'axios'
import { defineComponent, h as hh } from 'vue'

const h = vi.hoisted(() => ({
  getSession: vi.fn(),
  getScreenshot: vi.fn(),
  route: { name: 'SessionView', path: '/SessionView/s1', fullPath: '/SessionView/s1', params: { id: 's1' } as Record<string, string> },
}))
vi.mock('@/api/sessionMonitor', () => ({
  getSession: (...a: unknown[]) => h.getSession(...a),
  getScreenshot: (...a: unknown[]) => h.getScreenshot(...a),
}))
vi.mock('vue-router', async () => {
  const { reactive } = await import('vue')
  h.route = reactive(h.route)
  return { useRoute: () => h.route, useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }
})

import SessionViewPage from '../SessionViewPage.vue'
import i18n from '@/i18n'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import { usePageContextStore } from '@/stores/pageContext'

enableAutoUnmount(afterEach)

const RouterLink = defineComponent({
  props: { to: { type: String, required: true } },
  setup: (p, { slots, attrs }) => () => hh('a', { ...attrs, href: p.to }, slots.default?.()),
})

const BASE = new Date(2026, 0, 1, 10, 0, 0).getTime()
const analysis = {
  sessionTitle: 'Mail review',
  sessionSummary: 'The user read mail.',
  overallAssessment: 'Low risk overall.',
  potentialSecurityThreats: [
    { severity: 'low', description: 'Low one' },
    {
      severity: 'CRITICAL',
      description: 'Exfiltration',
      justification: 'Copied files',
      supportingActions: ['Opened share'],
      mitreAttackPatterns: [
        { techniqueId: 'T1048.003', techniqueName: 'Exfil over HTTP', tacticNames: ['Exfiltration', 'Collection'] },
        { techniqueId: 'javascript:alert(1)', techniqueName: 'Bad id', tacticNames: ['Exfiltration'] },
      ],
    },
    { description: 'No severity' },
  ],
  potentialItIssues: [{ severity: 'Medium', description: 'Slow app' }],
}

function detail(extra: Record<string, unknown> = {}) {
  return {
    id: 's1',
    sessionTitle: 'Mail review',
    email: 'a+b@x.com',
    deviceId: 'dev-1',
    deviceTitle: 'Pixel 9',
    status: 'completed',
    createdAt: '2026-01-01T09:00:00',
    updatedAt: '2026-01-01T11:00:00',
    start_time: '2026-01-01T10:00:00',
    end_time: '2026-01-01T11:02:03',
    security_threat_severity: 'critical',
    it_issues_severity: 'medium',
    metadata: JSON.stringify({ analysis }),
    actions: [
      {
        id: 'a1',
        session_id: 's1',
        timestamp: '',
        action_type: 'track',
        action_data: JSON.stringify([
          { type: 'screenshot', timestamp: BASE + 5000, data_key: 's1/b.png' },
          { type: 'click', timestamp: BASE + 500 },
          { type: 'screenshot_full', timestamp: BASE, data_key: 's1/a.png' },
        ]),
      },
    ],
    processing_results: [
      {
        session_id: 's1',
        story: JSON.stringify({
          actions: [
            { action: 'Logged in', timestamp: BASE - 10_000 },
            { action: 'Unlocked', timestamp: BASE - 1000, intent: 'Start work' },
            { action: 'Opened mail', timestamp: BASE + 4000 },
          ],
        }),
      },
    ],
    ...extra,
  }
}

const httpErr = (status: number, data: unknown) =>
  new AxiosError('fail', 'ERR_BAD_RESPONSE', undefined, undefined, {
    status,
    statusText: '',
    data,
    headers: {},
    config: { headers: new AxiosHeaders() },
  })

let w: VueWrapper
let queryClient: QueryClient
async function mountPage(opts: { plugins?: string[]; reply?: () => Promise<unknown>; perms?: Record<string, string> } = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.productName = 'Nubo'
  s.permissions = opts.perms ?? { '@/': 'rw' }
  s.mainDomain = 'nubo0.com'
  s.activePlugins = opts.plugins ?? ['session-monitor']
  h.getSession.mockImplementation(opts.reply ?? (async () => detail()))
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  w = mount(SessionViewPage, {
    attachTo: document.body,
    global: {
      plugins: [pinia, i18n, [VueQueryPlugin, { queryClient }]],
      stubs: { RouterLink },
    },
  })
  await flushPromises()
  return w
}
const q = (s: string) => w.find(`[data-test="${s}"]`)
const all = (s: string) => w.findAll(`[data-test="${s}"]`)
const crumbs = () => useUiStore().breadcrumbs.map((b) => b.title)
const snapshot = () =>
  usePageContextStore().snapshot(h.route, { org: { mainDomain: 'nubo0.com', orgName: 'Nubo' }, admin: { siteAdmin: true, perms: [] }, routes: [] })

beforeEach(() => {
  h.getSession.mockReset()
  h.getScreenshot.mockReset()
  h.getScreenshot.mockImplementation(async () => new Blob(['x'], { type: 'image/png' }))
  let n = 0
  URL.createObjectURL = vi.fn(() => `blob:u${++n}`)
  URL.revokeObjectURL = vi.fn()
  h.route.params = { id: 's1' }
  h.route.fullPath = '/SessionView/s1'
  h.route.path = '/SessionView/s1'
})

describe('SessionViewPage: gate, loading, errors', () => {
  it('without the plugin: the plugin EmptyState and no request', async () => {
    await mountPage({ plugins: [] })
    expect(q('sv-gate-inactive').exists()).toBe(true)
    expect(h.getSession).not.toHaveBeenCalled()
  })

  it('a non-site-admin: no request, no title, generic breadcrumb, no context', async () => {
    await mountPage({ perms: { '/': 'rw' } })
    expect(q('sv-gate-forbidden').exists()).toBe(true)
    expect(h.getSession).not.toHaveBeenCalled()
    expect(w.find('h1').text()).toBe('Session')
    expect(q('sv-refresh').exists()).toBe(false)
    expect(crumbs()).toEqual(['Nubo', 'Session Monitor', 'Session'])
    expect(snapshot().page.sections.session).toBeUndefined()
  })

  it('the query key includes the org (mainDomain)', async () => {
    await mountPage()
    const keys = queryClient.getQueryCache().getAll().map((x) => x.queryKey)
    expect(keys).toContainEqual(expect.arrayContaining(['nubo0.com', 's1']))
  })

  it('breadcrumb "Session" while loading, then the analysis title', async () => {
    let resolve!: (v: unknown) => void
    await mountPage({ reply: () => new Promise((r) => (resolve = r)) })
    expect(h.getSession).toHaveBeenCalledWith('s1')
    expect(crumbs()).toEqual(['Nubo', 'Session Monitor', 'Session'])
    expect(q('sv-loading-page').exists()).toBe(true)
    resolve(detail())
    await flushPromises()
    expect(crumbs()).toEqual(['Nubo', 'Session Monitor', 'Mail review'])
    expect(w.find('h1').text()).toBe('Mail review')
    expect(useUiStore().breadcrumbs[1]!.to).toBe('/SessionMonitor')
  })

  it('title falls back to "<email> - <start>" without an analysis title', async () => {
    await mountPage({ reply: async () => detail({ metadata: null }) })
    expect(w.find('h1').text()).toBe('a+b@x.com - 2026-01-01 10:00:00')
  })

  it('404 → "Session not found"; 401 → another organization; 403 → message + Retry (never the plugin gate)', async () => {
    await mountPage({ reply: async () => Promise.reject(httpErr(404, { error: 'Session not found' })) })
    expect(q('sv-not-found').text()).toContain('Session not found')
    w.unmount()

    await mountPage({ reply: async () => Promise.reject(httpErr(403, { error: 'Forbidden' })) })
    expect(q('sv-gate-forbidden').exists()).toBe(false)
    expect(q('sv-error').text()).toContain('Forbidden')
    expect(q('sv-retry').exists()).toBe(true)
    w.unmount()

    await mountPage({ reply: async () => Promise.reject(httpErr(401, { error: 'Unauthorized. Session not found for domain x' })) })
    expect(q('sv-other-org').text()).toContain('This session belongs to another organization')
    expect(w.text()).not.toContain('domain x')
  })

  it('other errors show the message and Retry, which loads again', async () => {
    let fail = true
    await mountPage({ reply: async () => (fail ? Promise.reject(httpErr(500, { error: 'S3 down' })) : detail()) })
    expect(q('sv-error').text()).toContain('Could not load the session')
    expect(q('sv-error').text()).toContain('S3 down')
    fail = false
    await q('sv-retry').trigger('click')
    await flushPromises()
    expect(h.getSession).toHaveBeenCalledTimes(2)
    expect(q('sv-layout').exists()).toBe(true)
  })
})

describe('SessionViewPage: content', () => {
  it('player gets the frames sorted by time; images fetched by data key', async () => {
    await mountPage()
    expect(q('sv-player').exists()).toBe(true)
    expect(q('sv-counter').text()).toBe('Frame 1 of 2')
    expect(h.getScreenshot).toHaveBeenCalledWith('s1/a.png', expect.any(AbortSignal))
    expect(q('sv-image').attributes('src')).toMatch(/^blob:/)
  })

  it('a session without screenshots (0.3.19 normalized events) says so; the analysis still works', async () => {
    await mountPage({
      reply: async () =>
        detail({
          actions: [{ id: 'n', session_id: 's1', timestamp: '', action_type: 'normalized_event', action_data: '{"event":"login"}' }],
        }),
    })
    expect(q('sv-player').exists()).toBe(false)
    expect(q('sv-no-frames').text()).toContain('No screenshots recorded for this session')
    expect(q('sv-summary').text()).toContain('The user read mail.')
    // no frame time: every processing result, newest first, nothing highlighted
    expect(all('sv-processing-item').map((i) => i.text().split('\n')[0])).toEqual([
      expect.stringContaining('Opened mail'),
      expect.stringContaining('Unlocked'),
      expect.stringContaining('Logged in'),
    ])
    expect(w.findAll('[data-active="true"]')).toHaveLength(0)
    expect(snapshot().page.sections.playback).toBeUndefined()
  })

  it('facts: encoded profile link, device, status badge, start and duration', async () => {
    await mountPage()
    expect(q('sv-user-link').attributes('href')).toBe('/Profile/a%2Bb%40x.com')
    expect(q('sv-user-link').text()).toBe('a+b@x.com')
    expect(q('sv-device').text()).toBe('Pixel 9')
    expect(q('sv-status').attributes('data-value')).toBe('completed')
    expect(q('sv-duration').text()).toBe('1h 2m 3s')
    expect(q('sv-start').text()).not.toBe('—')
  })

  it('threats: highest first, header badge = highest, MITRE chips link only valid ids (noopener), tactics, Unknown', async () => {
    await mountPage()
    expect(q('sv-threats').attributes('open')).toBeUndefined()
    expect(q('sv-summary').attributes('open')).toBeDefined()
    expect(q('sv-threats-top').attributes('data-value')).toBe('critical')
    const items = all('sv-threat-item')
    expect(items.map((i) => i.find('p').text())).toEqual(['Exfiltration', 'Low one', 'No severity'])
    expect(all('sv-threat-severity').map((b) => b.attributes('data-value') ?? null)).toEqual(['critical', 'low', null])
    expect(all('sv-threat-severity')[2]!.text()).toBe('Unknown')
    const link = q('sv-threat-mitre')
    expect(link.attributes('href')).toBe('https://attack.mitre.org/techniques/T1048/003/')
    expect(link.attributes('target')).toBe('_blank')
    expect(link.attributes('rel')).toContain('noopener')
    expect(all('sv-threat-mitre')).toHaveLength(1)
    expect(q('sv-threat-mitre-plain').element.tagName).toBe('SPAN')
    expect(q('sv-threat-tactics').text()).toContain('Exfiltration, Collection')
    expect(q('sv-issues-top').attributes('data-value')).toBe('medium')
    expect(q('sv-assessment').text()).toContain('Low risk overall.')
  })

  it('no analysis: "No analysis yet", or "still being processed" for an ongoing session', async () => {
    await mountPage({ reply: async () => detail({ metadata: '{bad' }) })
    expect(q('sv-no-analysis').text()).toContain('No analysis yet')
    w.unmount()
    await mountPage({ reply: async () => detail({ metadata: null, status: 'processing', end_time: null }) })
    expect(q('sv-no-analysis').text()).toContain('This session is still being processed')
    expect(q('sv-duration').text()).toBe('In progress')
  })

  it('processing results follow the current frame, ±2 s highlighted, without scrolling the page', async () => {
    const intoView = vi.fn()
    Element.prototype.scrollIntoView = intoView
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
    await mountPage()
    const texts = () => all('sv-processing-item').map((i) => i.text())
    expect(texts()).toHaveLength(2)
    expect(texts()[0]).toContain('Unlocked')
    expect(texts()[0]).toContain('Start work')
    expect(all('sv-processing-item')[0]!.attributes('data-active')).toBe('true')
    expect(all('sv-processing-item')[1]!.attributes('data-active')).toBe('false')
    await q('sv-next').trigger('click')
    await flushPromises()
    expect(texts()).toHaveLength(3)
    expect(texts()[0]).toContain('Opened mail')
    expect(w.findAll('[data-active="true"]')).toHaveLength(1)
    expect(intoView).not.toHaveBeenCalled()
    expect(scrollTo).not.toHaveBeenCalled()
    scrollTo.mockRestore()
  })

  it('Refresh only for active/processing sessions; it reloads', async () => {
    await mountPage()
    expect(q('sv-refresh').exists()).toBe(false)
    w.unmount()
    h.getSession.mockClear()
    await mountPage({ reply: async () => detail({ status: 'active', end_time: null }) })
    expect(h.getSession).toHaveBeenCalledTimes(1)
    await q('sv-refresh').trigger('click')
    await flushPromises()
    expect(h.getSession).toHaveBeenCalledTimes(2)
  })
})

describe('SessionViewPage: chat context', () => {
  it('a detail section that stays during playback, plus a playback section; both gone after leaving', async () => {
    await mountPage()
    let s = snapshot().page.sections as Record<string, Record<string, unknown>>
    expect(s.session).toMatchObject({
      view: 'detail',
      summary: {
        id: 's1',
        email: 'a+b@x.com',
        status: 'completed',
        title: 'Mail review',
        summary: 'The user read mail.',
        assessment: 'Low risk overall.',
        threatCount: 3,
        issueCount: 1,
        screenshotCount: 2,
      },
      items: {
        kind: 'securityThreat',
        total: 3,
        sample: [
          { severity: 'critical', description: 'Exfiltration' },
          { severity: 'low', description: 'Low one' },
          { severity: 'unknown', description: 'No severity' },
        ],
      },
    })
    expect(s.playback).toMatchObject({ view: 'playback', summary: { index: 0, frame: 1, total: 2, playing: false, timestamp: '2026-01-01 10:00:00' } })
    expect((s.playback!.items as { sample: unknown[] }).sample).toEqual([{ action: 'Unlocked', timestamp: '2026-01-01 09:59:59', intent: 'Start work' }])

    await q('sv-next').trigger('click')
    await flushPromises()
    s = snapshot().page.sections as Record<string, Record<string, unknown>>
    expect(s.session!.view).toBe('detail')
    expect(s.playback).toMatchObject({ summary: { index: 1, frame: 2 } })
    expect((s.playback!.items as { sample: { action: string }[] }).sample.map((x) => x.action)).toEqual(['Opened mail'])
    // nothing secret or bulky: no metadata / actions / embedding in the context
    expect(JSON.stringify(s)).not.toContain('action_data')

    w.unmount()
    expect(Object.keys(snapshot().page.sections)).toEqual([])
  })

  it('error and loading views', async () => {
    await mountPage({ reply: async () => Promise.reject(httpErr(404, { error: 'Session not found' })) })
    expect(snapshot().page.sections.session).toMatchObject({ view: 'error', error: 'notFound', summary: { id: 's1' } })
    w.unmount()
    await mountPage({ reply: () => new Promise(() => undefined) })
    expect(snapshot().page.sections.session).toMatchObject({ view: 'loading', summary: { id: 's1' } })
  })
})
