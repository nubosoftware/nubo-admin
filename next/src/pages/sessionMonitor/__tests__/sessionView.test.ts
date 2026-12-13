import { describe, expect, it } from 'vitest'
import {
  durationParts,
  extractFrames,
  extractProcessing,
  formatFrameTime,
  highestSeverity,
  mitreUrl,
  parseAnalysis,
  sessionTitle,
  sortBySeverity,
  toMs,
  uniqueTactics,
  visibleProcessing,
} from '../sessionView'

const action = (events: unknown[], extra: Record<string, unknown> = {}) => ({
  id: 'a',
  session_id: 's',
  timestamp: '2026-01-01T00:00:00Z',
  action_type: 'track',
  action_data: JSON.stringify(events),
  ...extra,
})

describe('toMs', () => {
  it('reads ms numbers, numeric strings and ISO strings; anything else is NaN', () => {
    expect(toMs(1700000000000)).toBe(1700000000000)
    expect(toMs('1700000000000')).toBe(1700000000000)
    expect(toMs('2026-01-01T00:00:00Z')).toBe(Date.UTC(2026, 0, 1))
    expect(toMs('nope')).toBeNaN()
    expect(toMs(null)).toBeNaN()
    expect(toMs(undefined)).toBeNaN()
  })
})

describe('extractFrames', () => {
  it('takes screenshot_full and screenshot events with a data_key from every action, sorted by timestamp', () => {
    const frames = extractFrames([
      action([
        { type: 'screenshot', timestamp: '2026-01-01T00:00:05Z', data_key: 's/b.png' },
        { type: 'click', timestamp: '2026-01-01T00:00:01Z' },
      ]),
      action([
        { type: 'screenshot_full', timestamp: '2026-01-01T00:00:01Z', data_key: 's/a.png' },
        { type: 'screenshot', timestamp: '2026-01-01T00:00:09Z' },
      ]),
    ])
    expect(frames.map((f) => f.dataKey)).toEqual(['s/a.png', 's/b.png'])
    expect(frames[0]!.ts).toBe(Date.UTC(2026, 0, 1, 0, 0, 1))
  })

  it('ignores broken action_data and normalized_event actions (0.3.19 sessions may have zero frames)', () => {
    expect(
      extractFrames([
        action([]),
        { ...action([]), action_data: '{not json' },
        { ...action([]), action_data: null as unknown as string },
        action([], { action_type: 'normalized_event', action_data: JSON.stringify({ event: 'x' }) }),
      ]),
    ).toEqual([])
    expect(extractFrames(undefined)).toEqual([])
  })

  it('puts frames without a valid timestamp last, keeping their order', () => {
    const frames = extractFrames([
      action([
        { type: 'screenshot', timestamp: 'bad', data_key: 'k/x' },
        { type: 'screenshot', timestamp: 2000, data_key: 'k/b' },
        { type: 'screenshot', timestamp: 1000, data_key: 'k/a' },
      ]),
    ])
    expect(frames.map((f) => f.dataKey)).toEqual(['k/a', 'k/b', 'k/x'])
  })
})

describe('processing results', () => {
  const results = [
    { session_id: 's', story: JSON.stringify({ actions: [{ action: 'Opened mail', timestamp: 3000, intent: 'Read' }, { action: 'Login', timestamp: 1000 }] }) },
    { session_id: 's', story: 'broken' },
    { session_id: 's', story: JSON.stringify({ actions: [{ action: 'Typed', timestamp: 6000 }] }) },
  ]

  it('flattens every story, sorted ascending', () => {
    const items = extractProcessing(results)
    expect(items.map((i) => i.action)).toEqual(['Login', 'Opened mail', 'Typed'])
    expect(items[1]!.intent).toBe('Read')
    expect(extractProcessing(undefined)).toEqual([])
  })

  it('visible = at or before the current frame, newest first; within ±2 s is active', () => {
    const items = extractProcessing(results)
    const v = visibleProcessing(items, 5000)
    expect(v.map((x) => x.item.action)).toEqual(['Opened mail', 'Login'])
    expect(v.map((x) => x.active)).toEqual([true, false])
    expect(visibleProcessing(items, 999)).toEqual([])
  })

  it('with no frame time (no screenshots) shows everything newest first, nothing active', () => {
    const v = visibleProcessing(extractProcessing(results), null)
    expect(v.map((x) => x.item.action)).toEqual(['Typed', 'Opened mail', 'Login'])
    expect(v.every((x) => !x.active)).toBe(true)
  })
})

describe('analysis', () => {
  it('parses metadata JSON (string or object) and returns null for anything else', () => {
    const a = { sessionTitle: 'T', sessionSummary: 'S' }
    expect(parseAnalysis(JSON.stringify({ analysis: a }))?.sessionTitle).toBe('T')
    expect(parseAnalysis({ analysis: a } as unknown as string)?.sessionSummary).toBe('S')
    expect(parseAnalysis('{bad')).toBeNull()
    expect(parseAnalysis(null)).toBeNull()
    expect(parseAnalysis(JSON.stringify({ other: 1 }))).toBeNull()
  })

  it('sorts by severity case-insensitively, missing last; highest severity of a list', () => {
    const list = [{ severity: 'low' }, { severity: 'CRITICAL' }, {}, { severity: 'Medium' }, { severity: 'high' }]
    expect(sortBySeverity(list).map((x) => x.severity)).toEqual(['CRITICAL', 'high', 'Medium', 'low', undefined])
    expect(highestSeverity(list)).toBe('critical')
    expect(highestSeverity([{}, { severity: 'weird' }])).toBeNull()
    expect(highestSeverity([])).toBeNull()
  })

  it('MITRE links only for valid technique ids', () => {
    expect(mitreUrl('T1059')).toBe('https://attack.mitre.org/techniques/T1059/')
    expect(mitreUrl(' T1059.001 ')).toBe('https://attack.mitre.org/techniques/T1059/001/')
    expect(mitreUrl('T1059.1')).toBeNull()
    expect(mitreUrl('javascript:alert(1)')).toBeNull()
    expect(mitreUrl('T1059/../x')).toBeNull()
    expect(mitreUrl(undefined)).toBeNull()
  })

  it('unique tactics across the techniques', () => {
    expect(
      uniqueTactics({
        mitreAttackPatterns: [
          { techniqueId: 'T1', tacticNames: ['Execution', 'Persistence'] },
          { techniqueId: 'T2', tacticNames: ['Execution'] },
          { techniqueId: 'T3' },
        ],
      }),
    ).toEqual(['Execution', 'Persistence'])
    expect(uniqueTactics({})).toEqual([])
  })
})

describe('facts', () => {
  it('duration parts from start/end; null when either is missing or invalid', () => {
    expect(durationParts('2026-01-01T00:00:00Z', '2026-01-01T01:02:03Z')).toEqual({ h: 1, m: 2, s: 3 })
    expect(durationParts('2026-01-01T00:00:00Z', null)).toBeNull()
    expect(durationParts('x', '2026-01-01T00:00:00Z')).toBeNull()
  })

  it('title = analysis.sessionTitle, else "<email> - <start>"', () => {
    const d = { email: 'a@b.c', start_time: '2026-03-04T05:06:07', createdAt: '2026-01-01T00:00:00' }
    expect(sessionTitle(d, { sessionTitle: 'Mail review' })).toBe('Mail review')
    expect(sessionTitle(d, null)).toBe('a@b.c - 2026-03-04 05:06:07')
    expect(sessionTitle({ email: null, start_time: null, createdAt: '2026-01-01T00:00:00' }, { sessionTitle: '  ' })).toBe('2026-01-01 00:00:00')
  })

  it('frame time as yyyy-MM-dd HH:mm:ss', () => {
    expect(formatFrameTime(new Date(2026, 0, 2, 3, 4, 5).getTime())).toBe('2026-01-02 03:04:05')
    expect(formatFrameTime(NaN)).toBe('')
  })
})
