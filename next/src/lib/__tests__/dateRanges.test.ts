import { describe, expect, it } from 'vitest'
import { format } from 'date-fns'
import {
  DATE_PRESETS,
  logsPresets,
  monitorPresets,
  presetRange,
  recordingsPresets,
  reportsPresets,
  resolveRange,
  type RangePreset,
} from '@/lib/dateRanges'

const now = new Date(2026, 11, 10, 15, 30, 0, 0) // 10 Dec 2026 15:30 local
const day = (d: Date | undefined) => (d ? format(d, 'yyyy-MM-dd') : undefined)
const stamp = (d: Date | undefined) => (d ? format(d, 'yyyy-MM-dd HH:mm:ss.SSS') : undefined)
const bounds = (presets: RangePreset[], preset: string, from?: string, to?: string, at = now) => resolveRange({ preset, from, to }, presets, at)

describe('recordingsPresets (default) = the M2 list', () => {
  it('same ids and labels as DATE_PRESETS', () => {
    expect(recordingsPresets.map((p) => [p.id, p.labelKey])).toEqual(DATE_PRESETS.map((p) => [p.id, p.label]))
  })
})

describe('reportsPresets (old Reports.vue 499-507)', () => {
  it.each([
    ['today', '2026-12-10', '2026-12-10'],
    ['last7', '2026-12-03', '2026-12-10'],
    ['thisMonth', '2026-12-01', '2026-12-10'],
    ['lastMonth', '2026-11-10', '2026-12-10'],
    ['thisYear', '2026-01-01', '2026-12-10'],
    ['last12', '2025-12-10', '2026-12-10'],
  ])('%s', (p, from, to) => {
    const r = bounds(reportsPresets, p)
    expect([day(r?.from), day(r?.to)]).toEqual([from, to])
  })
  it('labels in order', () => {
    expect(reportsPresets.map((p) => p.labelKey)).toEqual(['Today', 'Last 7 days', 'This month', 'Last month', 'This year', 'Last 12 months', 'Custom'])
  })
  it('custom = the typed dates', () => {
    const r = bounds(reportsPresets, 'custom', '2026-01-02', '2026-01-05')
    expect([day(r?.from), day(r?.to)]).toEqual(['2026-01-02', '2026-01-05'])
  })
})

describe('logsPresets (old Logs.vue 883-893, 1218-1293)', () => {
  it.each([
    ['last15min', '2026-12-10 15:15:00.000', '2026-12-10 15:30:00.000'],
    ['last1hour', '2026-12-10 14:30:00.000', '2026-12-10 15:30:00.000'],
    ['last4hours', '2026-12-10 11:30:00.000', '2026-12-10 15:30:00.000'],
    ['last24hours', '2026-12-09 15:30:00.000', '2026-12-10 15:30:00.000'],
    ['last7days', '2026-12-03 15:30:00.000', '2026-12-10 15:30:00.000'],
    ['last30days', '2026-11-10 15:30:00.000', '2026-12-10 15:30:00.000'],
    ['thisMonth', '2026-12-01 00:00:00.000', '2026-12-10 15:30:00.000'],
    ['lastMonth', '2026-11-01 00:00:00.000', '2026-11-30 23:59:59.999'],
  ])('%s', (p, from, to) => {
    const r = bounds(logsPresets, p)
    expect([stamp(r?.from), stamp(r?.to)]).toEqual([from, to])
  })
  it('labels in order', () => {
    expect(logsPresets.map((p) => p.labelKey)).toEqual([
      'Last 15 minutes', 'Last hour', 'Last 4 hours', 'Last 24 hours', 'Last 7 days', 'Last 30 days', 'This month', 'Last month', 'Custom',
    ])
  })
  it('custom = start of the first day to end of the last day', () => {
    const r = bounds(logsPresets, 'custom', '2026-01-02', '2026-01-05')
    expect([stamp(r?.from), stamp(r?.to)]).toEqual(['2026-01-02 00:00:00.000', '2026-01-05 23:59:59.999'])
  })
})

describe('resolveRange', () => {
  it('recomputes presets from now, ignoring stored bounds (no staleness after midnight)', () => {
    const later = new Date(2026, 11, 11, 0, 5)
    const r = bounds(reportsPresets, 'today', '2026-12-10', '2026-12-10', later)
    expect([day(r?.from), day(r?.to)]).toEqual(['2026-12-11', '2026-12-11'])
  })
  it('custom with from > to, a missing or a bad bound is null', () => {
    expect(bounds(reportsPresets, 'custom', '2026-01-05', '2026-01-02')).toBeNull()
    expect(bounds(logsPresets, 'custom', '2026-01-05', undefined)).toBeNull()
    expect(bounds(logsPresets, 'custom', 'garbage', '2026-01-05')).toBeNull()
  })
  it('an unknown preset id is null', () => expect(bounds(logsPresets, 'nope')).toBeNull())
})

describe('presetRange (what DateRangeSelect emits)', () => {
  it('preset -> its days as yyyy-MM-dd', () => {
    expect(presetRange('last1hour', logsPresets, now)).toEqual({ preset: 'last1hour', from: '2026-12-10', to: '2026-12-10' })
    expect(presetRange('lastMonth', logsPresets, now)).toEqual({ preset: 'lastMonth', from: '2026-11-01', to: '2026-11-30' })
  })
  it('custom keeps the given bounds, else today', () => {
    expect(presetRange('custom', logsPresets, now, { from: '2026-01-02', to: '2026-01-03' })).toEqual({ preset: 'custom', from: '2026-01-02', to: '2026-01-03' })
    expect(presetRange('custom', recordingsPresets, now)).toEqual({ preset: 'custom', from: '2026-12-10', to: '2026-12-10' })
  })
})

describe('day-precision lists return whole days (review fix)', () => {
  it.each(['today', 'last7', 'thisMonth', 'lastMonth', 'thisYear', 'last12'])('recordings %s: start of the first day .. end of the last day', (p) => {
    const r = bounds(recordingsPresets, p)
    expect(stamp(r?.from)).toMatch(/ 00:00:00\.000$/)
    expect(stamp(r?.to)).toBe('2026-12-10 23:59:59.999')
  })
  it('recordings custom = whole typed days', () => {
    const r = bounds(reportsPresets, 'custom', '2026-01-02', '2026-01-05')
    expect([stamp(r?.from), stamp(r?.to)]).toEqual(['2026-01-02 00:00:00.000', '2026-01-05 23:59:59.999'])
  })
  it('the emitted model is unchanged (yyyy-MM-dd)', () => {
    expect(presetRange('last7', recordingsPresets, now)).toEqual({ preset: 'last7', from: '2026-12-03', to: '2026-12-10' })
    expect(presetRange('custom', recordingsPresets, now)).toEqual({ preset: 'custom', from: '2026-12-10', to: '2026-12-10' })
  })
  it('logs custom defaults to today-7d .. today when no dates are kept', () => {
    expect(presetRange('custom', logsPresets, now, { from: undefined, to: undefined })).toEqual({ preset: 'custom', from: '2026-12-03', to: '2026-12-10' })
  })
})

describe('monitorPresets (old SessionMonitor / AIUsage, inv §1.3, §3A)', () => {
  it('= logsPresets + This year + Last year, Custom last', () => {
    expect(monitorPresets.map((p) => p.id)).toEqual([
      'last15min', 'last1hour', 'last4hours', 'last24hours', 'last7days', 'last30days', 'thisMonth', 'lastMonth',
      'thisYear', 'lastYear', 'custom',
    ])
    expect(monitorPresets.map((p) => p.labelKey).slice(-3)).toEqual(['This year', 'Last year', 'Custom'])
  })
  it.each([
    ['thisYear', '2026-01-01 00:00:00.000', '2026-12-10 15:30:00.000'],
    ['lastYear', '2025-01-01 00:00:00.000', '2025-12-31 23:59:59.999'],
    ['lastMonth', '2026-11-01 00:00:00.000', '2026-11-30 23:59:59.999'],
    ['last24hours', '2026-12-09 15:30:00.000', '2026-12-10 15:30:00.000'],
  ])('%s', (p, from, to) => {
    const r = bounds(monitorPresets, p)
    expect([stamp(r?.from), stamp(r?.to)]).toEqual([from, to])
  })
  it('lastYear in January is the previous calendar year', () => {
    const r = bounds(monitorPresets, 'lastYear', undefined, undefined, new Date(2027, 0, 1, 0, 5))
    expect([stamp(r?.from), stamp(r?.to)]).toEqual(['2026-01-01 00:00:00.000', '2026-12-31 23:59:59.999'])
  })
  it('custom defaults to today-7d .. today', () => {
    expect(presetRange('custom', monitorPresets, now)).toEqual({ preset: 'custom', from: '2026-12-03', to: '2026-12-10' })
    expect(presetRange('lastYear', monitorPresets, now)).toEqual({ preset: 'lastYear', from: '2025-01-01', to: '2025-12-31' })
  })
  it('does not change logsPresets', () => {
    expect(logsPresets.map((p) => p.id)).not.toContain('thisYear')
  })
})
