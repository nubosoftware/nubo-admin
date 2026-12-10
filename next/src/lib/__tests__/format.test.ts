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

import { bytes, dateTimeSeconds, fromNow, percent } from '@/lib/format'
describe('bytes (printMem)', () => {
  it('units', () => {
    expect(bytes(512)).toBe('512 bytes')
    expect(bytes(2048)).toBe('2.0 kb')
    expect(bytes(5 * 1024 * 1024)).toBe('5.0 mb')
    expect(bytes(3.5 * 1024 ** 3)).toBe('3.5 gb')
  })
  it('NaN/empty -> empty', () => {
    expect(bytes(NaN)).toBe('')
    expect(bytes(undefined)).toBe('')
  })
})
describe('percent', () => {
  it('one decimal', () => expect(percent(12.345)).toBe('12.3%'))
  it('string number', () => expect(percent('7')).toBe('7.0%'))
  it('invalid -> empty', () => expect(percent(undefined)).toBe(''))
})
describe('fromNow', () => {
  it('relative', () => {
    const now = new Date('2026-12-10T12:00:00Z')
    expect(fromNow(new Date('2026-12-10T10:00:00Z'), now)).toBe('about 2 hours ago')
    expect(fromNow('', now)).toBe('')
  })
})
describe('dateTimeSeconds', () => {
  it('has seconds', () => expect(dateTimeSeconds('2026-03-04T10:20:33')).toMatch(/10:20:33/))
  it('empty / invalid', () => {
    expect(dateTimeSeconds(null)).toBe('')
    expect(dateTimeSeconds('x')).toBe('x')
  })
})
