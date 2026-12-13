import { describe, expect, it } from 'vitest'
import {
  CONTEXT_MAX_BYTES,
  REDACTED,
  adminContext,
  buildChatContext,
  jsonBytes,
  isPiiKey,
  isSecretKey,
  sanitize,
  type SectionInput,
} from '@/lib/chatContext'

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- deep test reads
type Any = Record<string, any>
const route = { name: 'Profiles', path: '/Profiles', params: {} as Record<string, string | string[]> }
const base = {
  route,
  org: { mainDomain: 'nubo0.com', orgName: 'Nubo test' },
  admin: { siteAdmin: false, perms: ['/ rw'] },
  routes: [{ name: 'Home', description: 'Dashboard' }],
}
const sec = (section: string, value: unknown, extra: Partial<SectionInput> = {}): SectionInput => ({ section, value, priority: 0, ...extra })

describe('isSecretKey / isPiiKey', () => {
  it.each([
    'token', 'adminLoginToken', 'password', 'newPassword', 'passwd', 'clientSecret', 'auth_key', 'authKey', 'apiKey',
    'api_key', 'activationKey', 'credentials', 'cookie', 'otp', 'otpCode', 'pin', 'pinCode', 'user_pin', 'SECRET',
  ])('secret: %s', (k) => expect(isSecretKey(k)).toBe(true))
  it.each(['email', 'name', 'typing', 'mapping', 'shipping', 'spinner', 'opinion', 'footprint', 'status', 'total'])(
    'not secret: %s',
    (k) => expect(isSecretKey(k)).toBe(false),
  )
  it.each([
    ['imei', 'imei'], ['deviceImei', 'imei'], ['ipAddress', 'ip'], ['ip_address', 'ip'], ['ip', 'ip'], ['clientIp', 'ip'],
    ['phone', 'phone'], ['phoneNumber', 'phone'], ['msisdn', 'phone'],
  ] as const)('pii: %s → %s', (k, kind) => expect(isPiiKey(k)).toBe(kind))
  it.each(['email', 'firstName', 'description', 'zip', 'ipsum', 'shipment', 'tip'])('not pii: %s', (k) => expect(isPiiKey(k)).toBe(null))
})

describe('sanitize', () => {
  it('redacts secrets deeply, including inside arrays', () => {
    const out = sanitize({ a: { b: { password: 'x', ok: 1 } }, list: [{ token: 't', name: 'n' }] }) as Any
    expect(out.a.b).toEqual({ password: REDACTED, ok: 1 })
    expect(out.list[0]).toEqual({ token: REDACTED, name: 'n' })
  })
  it('redacts a secret key even when the value is an object', () => {
    expect(sanitize({ credentials: { user: 'u', pass: 'p' } })).toEqual({ credentials: REDACTED })
  })
  it('drops PII keys unless allowed', () => {
    const v = { email: 'a@b.c', imei: '123', ipAddress: '10.0.0.1', phone: '+972', nested: { msisdn: '1' } }
    expect(sanitize(v)).toEqual({ email: 'a@b.c', nested: {} })
    expect(sanitize(v, { allowPii: ['imei'] })).toEqual({ email: 'a@b.c', imei: '123', nested: {} })
    expect(sanitize(v, { allowPii: ['ip', 'phone'] })).toEqual({ email: 'a@b.c', ipAddress: '10.0.0.1', phone: '+972', nested: { msisdn: '1' } })
  })
  it('caps strings at 300 characters', () => {
    const s = sanitize({ s: 'x'.repeat(1000) }) as { s: string }
    expect(s.s.length).toBe(300)
    expect(s.s.endsWith('…')).toBe(true)
    expect(sanitize({ s: 'x'.repeat(300) })).toEqual({ s: 'x'.repeat(300) })
  })
  it('caps arrays at 20 items and keeps the total', () => {
    const rows = Array.from({ length: 35 }, (_, i) => ({ id: i }))
    const out = sanitize({ items: { kind: 'profile', sample: rows }, tags: rows.map((r) => r.id) }) as Any
    expect(out.items.sample).toHaveLength(20)
    expect(out.items.total).toBe(35)
    expect(out.tags).toHaveLength(20)
    expect(out.tagsTotal).toBe(35)
  })
  it('does not overwrite a total the page gave', () => {
    const out = sanitize({ items: { kind: 'x', total: 500, sample: Array.from({ length: 30 }, (_, i) => i) } }) as Any
    expect(out.items.total).toBe(500)
  })
  it('caps nested arrays without a total key', () => {
    const out = sanitize({ m: [Array.from({ length: 25 }, (_, i) => i)] }) as Any
    expect(out.m[0]).toHaveLength(21)
    expect(out.m[0][20]).toBe('… +5')
  })
  it('limits depth to 4 levels below the section', () => {
    const v = { l1: { l2: { l3: { l4: { l5: { x: 1 } }, p: 1 } } } }
    expect(sanitize(v)).toEqual({ l1: { l2: { l3: { l4: '[…]', p: 1 } } } })
  })
  it('handles odd values', () => {
    const d = new Date('2026-12-13T10:00:00Z')
    const cyc: Record<string, unknown> = { a: 1 }
    cyc.self = cyc
    const out = sanitize({
      d,
      bad: new Date('nope'),
      f: () => 1,
      u: undefined,
      n: null,
      nan: NaN,
      inf: Infinity,
      big: BigInt(10),
      sym: Symbol('s'),
      set: new Set([1, 2]),
      map: new Map([['k', 'v']]),
      err: new Error('boom'),
      cyc,
      bool: false,
    })
    expect(out).toEqual({
      d: '2026-12-13T10:00:00.000Z',
      bad: null,
      n: null,
      nan: null,
      inf: null,
      big: '10',
      set: [1, 2],
      map: { k: 'v' },
      err: 'boom',
      cyc: { a: 1, self: '[circular]' },
      bool: false,
    })
  })
  it('keeps a shared (non-cyclic) reference twice', () => {
    const shared = { x: 1 }
    expect(sanitize({ a: shared, b: shared })).toEqual({ a: { x: 1 }, b: { x: 1 } })
  })
  it('never mutates the input', () => {
    const v = { password: 'x', list: Array.from({ length: 30 }, (_, i) => i) }
    sanitize(v)
    expect(v.password).toBe('x')
    expect(v.list).toHaveLength(30)
  })
})

describe('buildChatContext', () => {
  it('builds the v1 shape with page name = route name', () => {
    const c = buildChatContext({ ...base, sections: [sec('list', { view: 'list', summary: { count: 3 } })] })
    expect(c).toEqual({
      v: 1,
      route: { name: 'Profiles', path: '/Profiles', params: {} },
      org: { mainDomain: 'nubo0.com', orgName: 'Nubo test' },
      admin: { siteAdmin: false, perms: ['/ rw'] },
      page: { name: 'Profiles', sections: { list: { view: 'list', summary: { count: 3 } } } },
      routes: [{ name: 'Home', description: 'Dashboard' }],
    })
    expect(c.truncated).toBeUndefined()
  })
  it('stringifies params (arrays joined with /) and caps them', () => {
    const c = buildChatContext({ ...base, route: { name: 'Profile', path: '/Profile/a', params: { id: 'a@b.c', parts: ['x', 'y'] } }, sections: [] })
    expect(c.route.params).toEqual({ id: 'a@b.c', parts: 'x/y' })
  })
  it('skips undefined sections and applies each section allowPii', () => {
    const c = buildChatContext({
      ...base,
      sections: [sec('gone', undefined), sec('dev', { imei: '1', ip: '2' }, { allowPii: ['imei'] }), sec('other', { imei: '3' })],
    })
    expect(c.page.sections).toEqual({ dev: { imei: '1' }, other: {} })
  })
  it('redacts secrets in routes and org too', () => {
    const c = buildChatContext({ ...base, org: { mainDomain: 'd', orgName: 'o', token: 'x' } as never, sections: [] })
    expect(JSON.stringify(c)).not.toContain('"x"')
  })
  it('does not cap the route catalogue at 20 entries', () => {
    const routes = Array.from({ length: 30 }, (_, i) => ({ name: `R${i}`, description: 'd' }))
    expect(buildChatContext({ ...base, routes, sections: [] }).routes).toHaveLength(30)
  })
  it('stays under 16 KB by dropping the lowest-priority sections first', () => {
    const big = (n: number) => ({ items: { kind: 'row', sample: Array.from({ length: 20 }, (_, i) => ({ id: i, text: 'y'.repeat(290 + n) })) } })
    const c = buildChatContext({
      ...base,
      sections: [sec('main', big(0), { priority: 10 }), sec('low', big(1), { priority: -1 }), sec('mid', big(2), { priority: 5 })],
    })
    expect(jsonBytes(c)).toBeLessThanOrEqual(CONTEXT_MAX_BYTES)
    expect(c.truncated).toBe(true)
    expect(Object.keys(c.page.sections)).toContain('main')
    expect(Object.keys(c.page.sections)).not.toContain('low')
  })
  it('halves lists when one section alone is too big, keeping the total', () => {
    const rows = Array.from({ length: 20 }, (_, i) => ({ id: i, a: 'z'.repeat(299), b: 'y'.repeat(299), c: 'x'.repeat(299), d: 'w'.repeat(299) }))
    const c = buildChatContext({ ...base, sections: [sec('only', { items: { kind: 'row', sample: rows } })] })
    expect(jsonBytes(c)).toBeLessThanOrEqual(CONTEXT_MAX_BYTES)
    expect(c.truncated).toBe(true)
    const items = (c.page.sections.only as { items: { sample: unknown[]; total: number } }).items
    expect(items.sample.length).toBeGreaterThan(0)
    expect(items.sample.length).toBeLessThan(20)
    expect(items.total).toBe(20)
  })
  it('handles a huge payload (many wide sections, long strings, deep trees) within the cap', () => {
    const wide = Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`k${i}`, 'v'.repeat(400)]))
    const deep = { a: { b: { c: { d: { e: { f: 'x' } } } } } }
    const sections = Array.from({ length: 12 }, (_, i) => sec(`s${i}`, { wide, deep, list: Array.from({ length: 5000 }, (_, j) => j) }, { priority: i }))
    const t0 = Date.now()
    const c = buildChatContext({ ...base, sections })
    expect(Date.now() - t0).toBeLessThan(2000)
    expect(jsonBytes(c)).toBeLessThanOrEqual(CONTEXT_MAX_BYTES)
    expect(c.truncated).toBe(true)
    expect(c.v).toBe(1)
  })
  it('measures size in UTF-8 bytes (Hebrew counts double)', () => {
    expect(jsonBytes('שלום')).toBe(10)
  })
})

describe('adminContext', () => {
  it('lists permission keys with their rights, never anything else', () => {
    expect(adminContext({ siteAdmin: true, permissions: { '/': 'rw', '@/': 'r', '/empty': '' }, email: 'x' } as never)).toEqual({
      siteAdmin: true,
      perms: ['/ rw', '@/ r'],
    })
  })
})
