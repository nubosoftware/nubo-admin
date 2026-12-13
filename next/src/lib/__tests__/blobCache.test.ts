import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createBlobCache } from '@/lib/blobCache'

let n = 0
const created: string[] = []
const revoked: string[] = []
beforeEach(() => {
  n = 0
  created.length = 0
  revoked.length = 0
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
    const u = `blob:test/${++n}`
    created.push(u)
    return u
  })
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation((u: string) => {
    revoked.push(u)
  })
})
afterEach(() => vi.restoreAllMocks())

const blob = () => new Blob(['x'], { type: 'image/jpeg' })

describe('createBlobCache', () => {
  it('set returns an object URL that get returns', () => {
    const c = createBlobCache()
    const u = c.set('a', blob())
    expect(u).toBe('blob:test/1')
    expect(c.get('a')).toBe(u)
    expect(c.has('a')).toBe(true)
    expect(c.get('missing')).toBeUndefined()
    expect(c.size).toBe(1)
  })
  it('defaults to 30 entries and evicts the least recently used, revoking its URL', () => {
    const c = createBlobCache()
    for (let i = 0; i < 30; i++) c.set(`k${i}`, blob())
    expect(revoked).toEqual([])
    c.get('k0') // k0 is now most recent; k1 is the oldest
    c.set('k30', blob())
    expect(c.size).toBe(30)
    expect(c.has('k1')).toBe(false)
    expect(c.has('k0')).toBe(true)
    expect(revoked).toEqual(['blob:test/2'])
  })
  it('respects a custom capacity', () => {
    const c = createBlobCache(2)
    c.set('a', blob())
    c.set('b', blob())
    c.set('c', blob())
    expect(c.has('a')).toBe(false)
    expect(revoked).toEqual(['blob:test/1'])
  })
  it('replacing a key revokes the old URL', () => {
    const c = createBlobCache()
    const u1 = c.set('a', blob())
    const u2 = c.set('a', blob())
    expect(u2).not.toBe(u1)
    expect(revoked).toEqual([u1])
    expect(c.size).toBe(1)
  })
  it('delete revokes one; clear revokes all', () => {
    const c = createBlobCache()
    c.set('a', blob())
    c.set('b', blob())
    c.set('c', blob())
    c.delete('b')
    expect(revoked).toEqual(['blob:test/2'])
    c.delete('nope')
    c.clear()
    expect(revoked.sort()).toEqual(['blob:test/1', 'blob:test/2', 'blob:test/3'])
    expect(c.size).toBe(0)
    expect(c.get('a')).toBeUndefined()
  })
  it('rejects a capacity below 1', () => {
    expect(() => createBlobCache(0)).toThrow()
  })
})
