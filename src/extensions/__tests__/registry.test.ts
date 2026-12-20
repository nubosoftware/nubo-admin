import { afterEach, describe, expect, it, vi } from 'vitest'
import { appTabSource, getExtensions, profileFieldSource, registerExtension, resetExtensions } from '@/extensions/registry'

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

const comp = { render: () => null }
const tab = (value: string) => ({ value, labelKey: value, component: comp, appliesTo: async () => true })

describe('apps.source registry', () => {
  it('registers sources and ignores a second one with the same id', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    registerExtension('apps.source', [{ id: 's', lookup: async () => ({}) }], 'p1')
    registerExtension('apps.source', [{ id: 's', lookup: async () => ({}) }, { id: 't', lookup: async () => ({}) }], 'p2')
    expect(getExtensions('apps.source').map((s) => s.id)).toEqual(['s', 't'])
    expect(warn).toHaveBeenCalledTimes(1)
  })
})

describe('app.tabs registry', () => {
  it('accepts valid tabs and remembers their source', () => {
    registerExtension('app.tabs', [tab('builder')], 'appbuilder')
    expect(getExtensions('app.tabs').map((t) => t.value)).toEqual(['builder'])
    expect(appTabSource('builder')).toBe('appbuilder')
    expect(appTabSource('zz')).toBeUndefined()
  })
  it('rejects a core tab value', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    registerExtension('app.tabs', [tab('groups'), tab('details'), tab('profiles')], 'p')
    expect(getExtensions('app.tabs')).toEqual([])
    expect(warn).toHaveBeenCalledTimes(3)
  })
  it('rejects a duplicate tab', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    registerExtension('app.tabs', [tab('x')], 'p1')
    registerExtension('app.tabs', [tab('x')], 'p2')
    expect(getExtensions('app.tabs')).toHaveLength(1)
    expect(appTabSource('x')).toBe('p1')
    expect(warn).toHaveBeenCalled()
  })
  it('reset clears the new points', () => {
    registerExtension('apps.source', [{ id: 's', lookup: async () => ({}) }], 'p')
    registerExtension('app.tabs', [tab('x')], 'p')
    resetExtensions()
    expect(getExtensions('apps.source')).toEqual([])
    expect(getExtensions('app.tabs')).toEqual([])
    expect(appTabSource('x')).toBeUndefined()
  })
})
