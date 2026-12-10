import { describe, expect, it } from 'vitest'
import { formatDateTime, formatStorage, gb } from '@/lib/format'

describe('formatStorage', () => {
  it('GB', () => expect(formatStorage({ sizeGB: 1.5, sizeMB: 1536, sizeKB: 1572864 })).toBe('1.50 GB'))
  it('MB', () => expect(formatStorage({ sizeGB: 0.01, sizeMB: 12, sizeKB: 12288 })).toBe('12.00 MB'))
  it('KB', () => expect(formatStorage({ sizeGB: 0, sizeMB: 0, sizeKB: 5 })).toBe('5 KB'))
  it('zero', () => expect(formatStorage({ sizeGB: 0, sizeMB: 0, sizeKB: 0 })).toBe('0 B'))
  it('missing', () => expect(formatStorage({})).toBe('0 B'))
})
describe('gb', () => {
  it('undefined', () => expect(gb(undefined)).toBe('—'))
  it('NaN', () => expect(gb(NaN)).toBe('—'))
  it('1 decimal', () => expect(gb(9339)).toBe('9.3'))
  it('decimal GB', () => expect(gb(1000)).toBe('1.0'))
})
describe('formatDateTime', () => {
  it('empty', () => {
    expect(formatDateTime('')).toBe('')
    expect(formatDateTime(undefined)).toBe('')
  })
  it('formats', () => expect(formatDateTime('2026-03-04T10:20:00')).toMatch(/2026/))
  it('invalid returns input', () => expect(formatDateTime('garbage')).toBe('garbage'))
})
