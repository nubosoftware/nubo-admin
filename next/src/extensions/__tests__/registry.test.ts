import { afterEach, describe, expect, it, vi } from 'vitest'
import { getExtensions, profileFieldSource, registerExtension, resetExtensions } from '@/extensions/registry'

afterEach(() => {
  resetExtensions()
  vi.restoreAllMocks()
})

describe('profile.fields registry', () => {
  it('keeps registration order', () => {
    registerExtension('profile.fields', [{ key: 'a', labelKey: 'A', type: 'text' }], 'p1')
    registerExtension('profile.fields', [{ key: 'b', labelKey: 'B', type: 'email' }], 'p2')
    expect(getExtensions('profile.fields').map((f) => f.key)).toEqual(['a', 'b'])
  })
  it('ignores a duplicate key with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    registerExtension('profile.fields', [{ key: 'a', labelKey: 'A', type: 'text' }], 'p1')
    registerExtension('profile.fields', [{ key: 'a', labelKey: 'Other', type: 'text' }], 'p2')
    expect(getExtensions('profile.fields')).toHaveLength(1)
    expect(getExtensions('profile.fields')[0]!.labelKey).toBe('A')
    expect(warn).toHaveBeenCalled()
  })
  it('rejects core keys', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const core = ['firstname', 'lastname', 'officePhone', 'mobilePhone', 'manager', 'country', 'email', 'userName', 'isActive']
    registerExtension('profile.fields', core.map((key) => ({ key, labelKey: key, type: 'text' as const })), 'p')
    expect(getExtensions('profile.fields')).toEqual([])
    expect(warn).toHaveBeenCalledTimes(core.length)
  })
  it('remembers which source registered each field (for the label namespace)', () => {
    registerExtension('profile.fields', [{ key: 'a', labelKey: 'A', type: 'text' }], 'p1')
    registerExtension('profile.fields', [{ key: 'a', labelKey: 'A2', type: 'text' }, { key: 'b', labelKey: 'B', type: 'text' }], 'p2')
    expect(profileFieldSource('a')).toBe('p1')
    expect(profileFieldSource('b')).toBe('p2')
    expect(profileFieldSource('zz')).toBeUndefined()
    resetExtensions()
    expect(profileFieldSource('a')).toBeUndefined()
  })
})
