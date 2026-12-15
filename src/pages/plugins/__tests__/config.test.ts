import { describe, expect, it } from 'vitest'
import { SECRET_PLACEHOLDER, type ConfDescription } from '@/api/plugins'
import { fieldKind, fromForm, toForm, validate } from '../config'
import { adminPagesBadge, adminPagesSettled, isActive, pluginStatus } from '../status'

const descs: ConfDescription[] = [
  { key: 'url', name: 'URL', dataType: 'string' },
  { key: 'mode', name: 'Mode', dataType: 'string', enumValues: ['a', 'b', 'c'], defaultValue: 'b' },
  { key: 'token', name: 'Token', dataType: 'string', secretValue: true },
  { key: 'other', name: 'Other secret', dataType: 'string', secretValue: true },
  { key: 'port', name: 'Port', dataType: 'number' },
  { key: 'on', name: 'On', dataType: 'boolean' },
  { key: 'map', name: 'Map', dataType: 'object' },
  { key: 'list', name: 'List', dataType: 'array' },
]

describe('plugin config form', () => {
  it('maps descriptors to field kinds (unknown type = text)', () => {
    expect(descs.map(fieldKind)).toEqual(['text', 'select', 'secret', 'secret', 'number', 'boolean', 'object', 'array'])
    expect(fieldKind({ key: 'x', dataType: 'weird' })).toBe('text')
    expect(fieldKind({ key: 'x', dataType: 'string', enumValues: [] })).toBe('text')
  })

  it('fills the form: secrets empty with a "set" flag, enum default, pretty JSON, booleans', () => {
    const m = toForm(descs, { url: 'http://x', mode: 'zzz', token: SECRET_PLACEHOLDER, other: '', port: 5, on: true, map: { a: 1 } })
    expect(m.values).toEqual({
      url: 'http://x',
      mode: 'b',
      token: '',
      other: '',
      port: '5',
      on: true,
      map: '{\n  "a": 1\n}',
      list: '[]',
    })
    expect(m.secretSet).toEqual({ token: true, other: false })
    expect(toForm([{ key: 'm', dataType: 'string', enumValues: ['x', 'y'] }], {}).values.m).toBe('x')
  })

  it('validates numbers and JSON objects / arrays', () => {
    const values = { ...toForm(descs, {}).values, port: 'abc', map: '[1]', list: '{"a":1}' }
    expect(validate(descs, values)).toEqual({ port: 'Enter a number', map: 'Enter a JSON object', list: 'Enter a JSON array' })
    expect(validate(descs, { ...values, port: '', map: 'nope', list: '[1,2]' })).toEqual({ map: 'Enter a JSON object' })
    expect(validate(descs, { ...values, port: '8', map: '{}', list: '[]' })).toEqual({})
  })

  it('saves numbers as numbers, parsed JSON, untouched secrets as the placeholder, unknown keys kept', () => {
    const loaded = { url: 'u', port: 5, token: SECRET_PLACEHOLDER, other: '', extra: 'keep' }
    const m = toForm(descs, loaded)
    m.values = { ...m.values, port: '8080', map: '{"k":"v"}', list: '[1]', on: true }
    const out = fromForm(descs, loaded, m, new Set())
    expect(out).toEqual({ url: 'u', mode: 'b', token: SECRET_PLACEHOLDER, other: '', port: 8080, on: true, map: { k: 'v' }, list: [1], extra: 'keep' })
    expect(typeof out.port).toBe('number')
  })

  it('sends a changed secret as typed (empty clears it); an empty number stays ""', () => {
    const loaded = { token: SECRET_PLACEHOLDER, other: '' }
    const m = toForm(descs, loaded)
    m.values = { ...m.values, token: '', other: 's3cret', port: ' ' }
    const out = fromForm(descs, loaded, m, new Set(['token', 'other']))
    expect(out.token).toBe('')
    expect(out.other).toBe('s3cret')
    expect(out.port).toBe('')
  })
})

describe('plugin status helpers', () => {
  it('status chip and active flag', () => {
    expect(pluginStatus(2)).toEqual({ tone: 'ok', labelKey: 'Loaded' })
    expect(pluginStatus('1')).toEqual({ tone: 'bad', labelKey: 'Error' })
    expect(pluginStatus(0).labelKey).toBe('Not loaded')
    expect(isActive({ active: 1 })).toBe(true)
    expect(isActive({ active: false })).toBe(false)
  })

  it('admin pages badge (missing / unknown = none)', () => {
    expect(adminPagesBadge(undefined).status).toBe('none')
    expect(adminPagesBadge({ status: 'bogus' as never }).status).toBe('none')
    expect(adminPagesBadge({ status: 'buildFailed', message: 'x' })).toMatchObject({ status: 'buildFailed', tone: 'bad', labelKey: 'Build failed' })
    expect(adminPagesBadge({ status: 'needsMigration' }).labelKey).toBe('Needs migration')
  })

  it('keeps polling while pending / building; any other status is final', () => {
    expect(adminPagesSettled('pending')).toBe(false)
    expect(adminPagesSettled('building')).toBe(false)
    for (const s of ['none', 'ok', 'buildFailed', 'needsMigration'] as const) expect(adminPagesSettled(s)).toBe(true)
    expect(adminPagesBadge({ status: 'pending' })).toMatchObject({ status: 'pending', labelKey: 'Building' })
  })
})
