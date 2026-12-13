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

describe('M4 review: redaction and size cap', () => {
  it.each([
    'passcode', 'pincode', 'pinCode', 'private_key', 'privateKey', 'private-key', 'access_key', 'accessKey', 'ssh-key',
    'sshKey', 'authorization', 'Authorization', 'bearer', 'bearerToken', 'jwt', 'idJwt', 'salt', 'passwordSalt',
    'signature', 'mfa', 'mfaCode', 'mfa-code', 'totp', 'totp_secret', 'x-api-key', 'auth-key', 'user-pin', 'otp-code',
  ])('secret: %s', (k) => expect(isSecretKey(k)).toBe(true))
  it.each(['sessionId', 'session_id', 'session-id', 'pinned', 'spinner', 'typing', 'email', 'amfa', 'totpage'])('not secret: %s', (k) =>
    expect(isSecretKey(k)).toBe(false),
  )
  it('PII whole-word ip still works with dashes', () => {
    expect(isPiiKey('client-ip')).toBe('ip')
    expect(isPiiKey('ip-address')).toBe('ip')
  })
  it.each([
    'Bearer abc.def', 'OAuth 123abc', 'basic dXNlcjpwYXNz', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig-_x',
    'https://h/x?token=abc', 'a=1&password=x', 'q?api_key=zzz', 'see access_token=abc',
  ])('secret-looking value is redacted: %s', (v) => {
    expect(sanitize({ note: v })).toEqual({ note: REDACTED })
    expect(sanitize([v])).toEqual([REDACTED])
  })
  it.each(['Bearer', 'OAuth', 'eyJ only', 'token count', 'password reset requested', 'a.b.c', 'Basic info', 'Basic settings', 'Basic Settings', 'OAuth login', 'Bearer of bad news'])('ordinary value kept: %s', (v) =>
    expect(sanitize({ note: v })).toEqual({ note: v }),
  )
  it('route params: secret names and secret-looking values are redacted; at most 10', () => {
    const params: Record<string, string> = { id: 'abc', token: 'tok', q: 'Bearer xyz123tok' }
    for (let i = 0; i < 20; i++) params[`p${i}`] = String(i)
    const ctx = buildChatContext({ ...base, route: { name: 'X', path: '/X', params }, sections: [] })
    expect(ctx.route.params.id).toBe('abc')
    expect(ctx.route.params.token).toBe(REDACTED)
    expect(ctx.route.params.q).toBe(REDACTED)
    expect(Object.keys(ctx.route.params)).toHaveLength(10)
  })
  it('SessionView keeps its sessionId param and section ids', () => {
    const ctx = buildChatContext({
      ...base,
      route: { name: 'SessionView', path: '/SessionView/3f2a', params: { id: '3f2a' } },
      sections: [sec('session', { sessionId: '3f2a-11' })],
    })
    expect(ctx.route.params.id).toBe('3f2a')
    expect((ctx.page.sections.session as Any).sessionId).toBe('3f2a-11')
  })
  it('admin.perms capped at 50', () => {
    const perms = Array.from({ length: 200 }, (_, i) => `/p${i} r`)
    const ctx = buildChatContext({ ...base, admin: { siteAdmin: false, perms }, sections: [] })
    expect(ctx.admin.perms).toHaveLength(50)
  })
  it('200 long perms + big catalogue: the result is ≤ 16 KB (perms and routes dropped last, truncated)', () => {
    const perms = Array.from({ length: 200 }, (_, i) => `/${String(i).padStart(3, '0')}${'x'.repeat(400)} rw`)
    const routes = Array.from({ length: 100 }, (_, i) => ({ name: `R${i}`, description: 'd'.repeat(200) }))
    const params = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`p${i}`, 'v'.repeat(400)]))
    const ctx = buildChatContext({
      ...base,
      route: { name: 'X', path: '/X', params },
      admin: { siteAdmin: true, perms },
      routes,
      sections: [sec('a', { s: 'x'.repeat(200) })],
    })
    expect(jsonBytes(ctx)).toBeLessThanOrEqual(CONTEXT_MAX_BYTES)
    expect(ctx.truncated).toBe(true)
    expect(ctx.admin.perms).toEqual([])
    expect(ctx.routes).toEqual([])
  })
  it('Sets are capped like arrays and report their size', () => {
    const out = sanitize({ s: new Set(Array.from({ length: 30 }, (_, i) => i)) }) as Any
    expect(out.s).toHaveLength(20)
    expect(out.sTotal).toBe(30)
  })
})

describe('M4 review: phone whole word, value-level IP scrub', () => {
  it.each(['phone', 'phoneNumber', 'mobile_phone', 'mobile-phone', 'msisdn', 'userMsisdn', 'PHONE', 'telephoneNumber'])('pii phone: %s', (k) =>
    expect(isPiiKey(k)).toBe('phone'),
  )
  it.each(['iPhone', 'iphone', 'iphones', 'iPhones', 'iPhoneCount', 'headphones'])('not phone: %s', (k) => expect(isPiiKey(k)).toBe(null))
  it('an iPhone device count is kept', () => {
    expect(sanitize({ summary: { iPhone: 3, android: 2 } })).toEqual({ summary: { iPhone: 3, android: 2 } })
  })
  it.each([
    ['logged in from 1.2.3.4', 'logged in from [ip]'],
    ['10.0.0.1 and 192.168.1.255.', '[ip] and [ip].'],
    ['peer 2001:db8:85a3:0:0:8a2e:370:7334 up', 'peer [ip] up'],
    ['peer 2001:db8::1 up', 'peer [ip] up'],
    ['loopback ::1', 'loopback [ip]'],
    ['fe80::1ff:fe23:4567:890a%eth0', '[ip]%eth0'],
  ])('IP in free text scrubbed: %s', (v, want) => {
    expect(sanitize({ info: v })).toEqual({ info: want })
    expect(sanitize([v])).toEqual([want])
  })
  it.each([
    'client 3.2.176.1.5 build', 'v1.2.3.4', 'version 1.2.3.4', 'Version 10.0.0.1', '999.1.1.1', '1.2.3', 'at 10:30:00',
    'std::vector', '1.2.3.4.5',
  ])('not an IP: %s', (v) => expect(sanitize({ info: v })).toEqual({ info: v }))
  it("allowPii 'ip' keeps addresses in values", () => {
    expect(sanitize({ info: 'from 1.2.3.4' }, { allowPii: ['ip'] })).toEqual({ info: 'from 1.2.3.4' })
  })
  it('the scrub applies inside sections (build path)', () => {
    const ctx = buildChatContext({ ...base, sections: [sec('ev', { last: 'login from 8.8.8.8' })] })
    expect((ctx.page.sections.ev as Any).last).toBe('login from [ip]')
  })
})

describe('M4 review: free-text IMEIs and phone numbers', () => {
  const s = (info: string, allowPii?: ('imei' | 'ip' | 'phone')[]) => (sanitize({ info }, { allowPii }) as Any).info

  it('masks 14–16 digit runs as [imei] and phone numbers (≥ 9 digits) as [phone]', () => {
    expect(s('device 356938035643809 enrolled')).toBe('device [imei] enrolled')
    expect(s('IMEI:35693803564380')).toBe('IMEI:[imei]')
    expect(s('call +972-54-123-4567 now')).toBe('call [phone] now')
    expect(s('call (054) 123 4567')).toBe('call [phone]')
    expect(s('sms to 0541234567.')).toBe('sms to [phone].')
    expect(s('+1 (555) 010-9999 and +44 20 7946 0958')).toBe('[phone] and [phone]')
  })

  it('section allowPii keeps them', () => {
    expect(s('device 356938035643809', ['imei'])).toBe('device 356938035643809')
    expect(s('call +972-54-123-4567', ['phone'])).toBe('call +972-54-123-4567')
    expect(s('device 356938035643809 call 0541234567', ['phone'])).toBe('device [imei] call 0541234567')
  })

  it('leaves timestamps, versions, UUIDs, hex ids and short numbers alone', () => {
    for (const v of [
      '2026-12-13T10:00:00.000Z',
      '2026-12-13 10:00:00',
      'from 2026-12-01 - 2026-12-13',
      'client 3.2.176.1.5 build 10.2.176.1234',
      'session 123e4567-e89b-12d3-a456-426614174000',
      'id 550e8400-e29b-41d4-a716-446655440000 and 507f1f77bcf86cd799439011',
      'ext 1234 or 12345678',
      'row abcdef1234567890',
      '1h 2m 3s',
    ]) expect(s(v), v).toBe(v)
  })
})
