/**
 * The page context the chat sends (plan ruling B2, inv §4.8-A): a versioned snapshot built at send time from the
 * sections the current route's pages registered (`usePageContext`). Pure functions, no Vue.
 *
 * Every section value goes through `sanitize`:
 * - keys that look secret (`isSecretKey`: `-` read as `_`, camelCase split) → "[redacted]", at any depth, whatever the
 *   value; string values that look like a credential (`isSecretValue`: an `Authorization` header value, a JWT, a
 *   `token=` / `password=` / `api_key=` pair) → "[redacted]";
 * - keys that look like IMEI / IP address / phone number are dropped, and inside string values IPv4 / IPv6 addresses
 *   become "[ip]", 14–16 digit runs "[imei]" and phone numbers "[phone]" (`maskImeis` / `maskPhones`), unless the
 *   section opts in to that kind (`allowPii`);
 * - strings ≤ 300 chars, arrays ≤ 20 items (the original length goes into `total` beside a `sample`, else
 *   `<key>Total`), containers nested deeper than 4 levels (the section object is level 1) → "[…]";
 * - Dates → ISO strings, Map/Set → object/array, Error → its message, cycles → "[circular]", functions / symbols /
 *   undefined dropped, NaN/Infinity → null, bigint → string.
 * Route params get the same key / value redaction (at most 10 params); `admin.perms` holds at most 50 entries.
 * The whole snapshot is kept ≤ 16 KB (UTF-8 JSON): lowest-priority sections are dropped first (one section always
 * stays), then every list is halved, then the remaining sections are dropped, then the route catalogue is halved, and
 * as the last resort `admin.perms` and `routes` are emptied; any of these sets `truncated: true`.
 */

export interface PageContextSection {
  view?: string
  tab?: string
  summary?: Record<string, string | number | boolean | null>
  items?: { kind: string; total?: number; sample: Record<string, unknown>[] }
  selection?: { kind: string; ids: string[] }
  filters?: Record<string, unknown>
  error?: string
  /** Pages may add other keys; they get the same treatment. */
  [key: string]: unknown
}

export type PiiKind = 'imei' | 'ip' | 'phone'

export interface ChatRouteInfo {
  name: string
  description?: string
  params?: { name: string; description?: string }[]
  [key: string]: unknown
}

export interface ChatPageContext {
  v: 1
  route: { name: string; path: string; params: Record<string, string> }
  org: { mainDomain: string; orgName: string }
  admin: { siteAdmin: boolean; perms: string[] }
  page: { name: string; sections: Record<string, unknown> }
  routes: ChatRouteInfo[]
  truncated?: true
}

export interface SectionInput {
  section: string
  /** The getter's result; `undefined` = nothing to say, the section is left out. */
  value: unknown
  /** Higher = more important; the lowest goes first when the snapshot is too big. */
  priority: number
  allowPii?: PiiKind[]
}

export interface ContextExtras {
  org: { mainDomain: string; orgName: string }
  admin: { siteAdmin: boolean; perms: string[] }
  routes: ChatRouteInfo[]
}

export interface ContextRoute {
  name?: unknown
  path: string
  params?: Record<string, string | string[] | undefined>
}

export const REDACTED = '[redacted]'
export const MAX_STRING = 300
export const MAX_ITEMS = 20
export const MAX_DEPTH = 4
export const CONTEXT_MAX_BYTES = 16 * 1024
export const MAX_PERMS = 50
export const MAX_PARAMS = 10
export const IP_MASK = '[ip]'

/**
 * Secret-looking keys, matched anywhere in the key after `-` → `_` ("x-api-key" → "x_api_key"). `session_?id` is
 * deliberately absent: session-monitor ids (`sessionId`, SessionView's `id`) are record ids the chat needs.
 */
const SECRET_KEY =
  /token|password|passwd|passcode|pincode|secret|auth_?key|api_?key|private_?key|access_?key|ssh_?key|activationkey|credential|cookie|authorization|bearer|jwt|salt|signature/i
/** Short secret words count only as a whole word of the key ("pinCode", "user_pin", "mfa-code"; not "typing"). */
const SECRET_WORD = /^(otp|pin|mfa|totp)$/i
/** Values that are credentials whatever their key. */
const SECRET_VALUE = [/^(?:[Bb]earer|[Oo][Aa]uth|[Bb]asic)\s+(?=\S{6,}$)(?=\S*(?:\d|[._\-+/=~]|[a-z][A-Z]))[\w\-.~+/]+=*$/, /^eyJ[\w-]+\.[\w-]+\.[\w-]+$/, /(token|password|api_key)=/i]
const PII_KEY: [PiiKind, RegExp][] = [
  ['imei', /imei/i],
  ['ip', /ip_?address/i],
  ['phone', /msisdn/i],
]
/** Whole-word PII (the key's words, see `words`): "client_ip", "mobile_phone", "phoneNumber"; not "iPhone", "tip". */
const PII_WORD: [PiiKind, RegExp][] = [
  ['ip', /^ip$/i],
  ['phone', /^(tele)?phone$/i],
]

/** "clientIpAddress" → ["client", "ip", "address"]; "user_pin" → ["user", "pin"]. */
const words = (key: string) =>
  key
    .replace(/-/g, '_')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)

export function isSecretKey(key: string): boolean {
  return SECRET_KEY.test(key.replace(/-/g, '_')) || words(key).some((w) => SECRET_WORD.test(w))
}

/** A string that is a credential by its shape: `Bearer|OAuth|Basic <x>`, a JWT, or a `token=`/`password=`/`api_key=` pair. */
export function isSecretValue(value: string): boolean {
  const s = value.trim()
  return SECRET_VALUE.some((re) => re.test(s))
}

export function isPiiKey(key: string): PiiKind | null {
  const k = key.replace(/-/g, '_')
  for (const [kind, re] of PII_KEY) if (re.test(k)) return kind
  // "iPhone(s)" is the device, not a phone number (camelCase would split it into "i" + "Phone").
  const ws = words(k.replace(/iphones?/gi, '_'))
  for (const [kind, re] of PII_WORD) if (ws.some((w) => re.test(w))) return kind
  return null
}

const IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g
const H = '[0-9A-Fa-f]{1,4}'
/** Full and `::`-compressed IPv6 (no embedded IPv4), not glued to other word characters or colons. */
const IPV6 = new RegExp(
  `(?<![\\w:.])(?:(?:${H}:){7}${H}|(?:${H}:){1,6}:(?:${H}:){0,5}${H}|::(?:${H}:){0,6}${H}|(?:${H}:){1,7}:)(?![\\w:.])`,
  'g',
)

/**
 * IPv4 / IPv6 addresses in free text → "[ip]". An IPv4 match must have every part ≤ 255 and must not be a version:
 * not right after `v` / `version `, and not part of a longer dotted run ("3.2.176.1.5").
 */
export function maskIps(text: string): string {
  const v4 = text.replace(IPV4, (m, offset: number, all: string) => {
    if (m.split('.').some((p) => Number(p) > 255)) return m
    const before = all.slice(0, offset)
    if (/(?:\bv|\bversion\s+)$/i.test(before)) return m
    if (/\d\.$/.test(before) || /^\.\d/.test(all.slice(offset + m.length))) return m
    return IP_MASK
  })
  return v4.replace(IPV6, IP_MASK)
}

export const IMEI_MASK = '[imei]'
export const PHONE_MASK = '[phone]'
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi
const IMEI = /\b\d{14,16}\b/g
/** `+` or `(`, a digit, digits / spaces / `().-`, a digit; not glued to a word character (hex ids, longer runs). */
const PHONE = /(?<![\w+(])[+(]?\d[\d\s().-]{7,}\d(?!\w)/g
const ISO_DATE = /\d{4}-\d{2}-\d{2}/

/** Applies `fn` to the text outside UUIDs (their digit groups are ids, not IMEIs or phone numbers). */
const outsideUuids = (text: string, fn: (part: string) => string) => {
  let out = ''
  let at = 0
  for (const m of text.matchAll(UUID)) {
    out += fn(text.slice(at, m.index)) + m[0]
    at = m.index + m[0].length
  }
  return out + fn(text.slice(at))
}

/** Free-text IMEIs (a standalone run of 14–16 digits) → "[imei]"; digits inside UUIDs are kept. */
export function maskImeis(text: string): string {
  return outsideUuids(text, (part) => part.replace(IMEI, IMEI_MASK))
}

/**
 * Free-text phone numbers → "[phone]": `+`/`(`, digits with spaces / `().-` between them, at least 9 digits. Kept: ISO
 * dates and timestamps, versions and other digit-and-dot runs, digits inside UUIDs or glued to letters (hex ids), and
 * a bare 14–16 digit run (an IMEI, masked or allowed as `imei`).
 */
export function maskPhones(text: string): string {
  return outsideUuids(text, (part) =>
    part.replace(PHONE, (m) => {
      if ((m.match(/\d/g) ?? []).length < 9) return m
      if (ISO_DATE.test(m) || (m.includes('.') && /^[\d.]+$/.test(m))) return m
      if (/^\d{14,16}$/.test(m)) return m // an IMEI: its own kind (`maskImeis`)
      return PHONE_MASK
    }),
  )
}

const totalKeyOf = (k: string) => (k === 'sample' ? 'total' : `${k}Total`)
const truncateString = (s: string) => (s.length > MAX_STRING ? `${s.slice(0, MAX_STRING - 1)}…` : s)

export interface SanitizeOptions {
  allowPii?: PiiKind[]
}

const DROP = Symbol('drop')

/** The first MAX_ITEMS of a Set, without copying the rest. */
function firstItems(set: Set<unknown>): unknown[] {
  const out: unknown[] = []
  for (const x of set) {
    if (out.length >= MAX_ITEMS) break
    out.push(x)
  }
  return out
}

/** The deep clean described at the top of the file. Never mutates its input. */
export function sanitize(value: unknown, opts: SanitizeOptions = {}): unknown {
  const allow = new Set(opts.allowPii ?? [])
  const ancestors = new Set<object>()

  const walk = (v: unknown, depth: number, inList = false): unknown => {
    switch (typeof v) {
      case 'string': {
        if (isSecretValue(v)) return REDACTED
        let text = allow.has('ip') ? v : maskIps(v)
        if (!allow.has('imei')) text = maskImeis(text)
        if (!allow.has('phone')) text = maskPhones(text)
        return truncateString(text)
      }
      case 'number':
        return Number.isFinite(v) ? v : null
      case 'boolean':
        return v
      case 'bigint':
        return v.toString()
      case 'undefined':
      case 'function':
      case 'symbol':
        return DROP
    }
    if (v === null) return null
    const obj = v as object
    if (obj instanceof Date) return Number.isNaN(obj.getTime()) ? null : obj.toISOString()
    if (obj instanceof Error) return truncateString(obj.message)
    if (ancestors.has(obj)) return '[circular]'
    if (depth > MAX_DEPTH) return '[…]'
    ancestors.add(obj)
    try {
      if (Array.isArray(obj)) return walkList(obj, obj.length, depth, inList)
      if (obj instanceof Set) return walkList(firstItems(obj), obj.size, depth, inList)
      const entries = obj instanceof Map ? Array.from(obj, ([k, x]) => [String(k), x] as const) : Object.entries(obj)
      const out: Record<string, unknown> = {}
      for (const [k, x] of entries) {
        if (isSecretKey(k)) {
          out[k] = REDACTED
          continue
        }
        const pii = isPiiKey(k)
        if (pii && !allow.has(pii)) continue
        const total = Array.isArray(x) ? x.length : x instanceof Set ? x.size : -1
        const r = walk(x, depth + 1)
        if (r === DROP) continue
        out[k] = r
        if (total > MAX_ITEMS) {
          const totalKey = totalKeyOf(k)
          if (!(totalKey in out) && !entries.some(([ek]) => ek === totalKey)) out[totalKey] = total
        }
      }
      return out
    } finally {
      ancestors.delete(obj)
    }
  }

  /** `list` = at least the first MAX_ITEMS items; `length` = the real size. */
  const walkList = (list: readonly unknown[], length: number, depth: number, inList: boolean): unknown[] => {
    const out: unknown[] = []
    for (const x of list.slice(0, MAX_ITEMS)) {
      const r = walk(x, depth + 1, true)
      out.push(r === DROP ? null : r)
    }
    // A list inside a list has no key to put a total under: say how many were left out.
    if (length > MAX_ITEMS && inList) out.push(`… +${length - MAX_ITEMS}`)
    return out
  }

  const r = walk(value, 1)
  return r === DROP ? undefined : r
}

const encoder = new TextEncoder()
/** Size of the value as UTF-8 JSON. */
export function jsonBytes(v: unknown): number {
  return encoder.encode(JSON.stringify(v) ?? '').length
}

/**
 * Halves every array in the tree (keeping at least one item), recording the length before the first cut in the total
 * key when the list has one; returns false when nothing could shrink.
 */
function halveLists(v: unknown): boolean {
  let changed = false
  const cut = (x: unknown[]) => {
    if (x.length <= 1) return false
    x.length = Math.ceil(x.length / 2)
    return (changed = true)
  }
  const visit = (x: unknown) => {
    if (!x || typeof x !== 'object') return
    if (Array.isArray(x)) {
      cut(x)
      x.forEach(visit)
      return
    }
    const o = x as Record<string, unknown>
    for (const [k, child] of Object.entries(o)) {
      if (Array.isArray(child)) {
        const before = child.length
        if (cut(child) && !(totalKeyOf(k) in o)) o[totalKeyOf(k)] = before
        child.forEach(visit)
      } else visit(child)
    }
  }
  visit(v)
  return changed
}

const str = (v: unknown) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v))

export function buildChatContext(input: ContextExtras & { route: ContextRoute; sections: SectionInput[] }): ChatPageContext {
  const name = str(input.route.name)
  const params: Record<string, string> = {}
  for (const [k, v] of Object.entries(input.route.params ?? {})) {
    if (v === undefined) continue
    if (Object.keys(params).length >= MAX_PARAMS) break
    const text = Array.isArray(v) ? v.join('/') : String(v)
    params[k] = isSecretKey(k) || isSecretValue(text) ? REDACTED : truncateString(text)
  }
  const org = sanitize(input.org) as Record<string, unknown>
  // Each catalogue entry is cleaned; the catalogue itself is not capped at 20 (it shrinks only for the size cap).
  const routes = input.routes.map((r) => sanitize(r) as ChatRouteInfo)

  // Sanitised sections, most important first (ties: earlier registration first).
  const sections = input.sections
    .map((s, i) => ({ ...s, i, clean: s.value === undefined ? undefined : sanitize(s.value, { allowPii: s.allowPii }) }))
    .filter((s) => s.clean !== undefined)
    .sort((a, b) => b.priority - a.priority || a.i - b.i)

  const ctx: ChatPageContext = {
    v: 1,
    route: { name, path: truncateString(str(input.route.path)), params },
    org: { mainDomain: str(org.mainDomain), orgName: str(org.orgName) },
    admin: { siteAdmin: !!input.admin.siteAdmin, perms: input.admin.perms.slice(0, MAX_PERMS).map((p) => truncateString(String(p))) },
    page: { name, sections: {} },
    routes,
  }
  const fill = () => {
    ctx.page.sections = {}
    // In registration order, so a later section with the same name replaces an earlier one.
    for (const s of [...sections].sort((a, b) => a.i - b.i)) ctx.page.sections[s.section] = s.clean
  }
  fill()
  if (jsonBytes(ctx) <= CONTEXT_MAX_BYTES) return ctx

  ctx.truncated = true
  while (sections.length > 1 && jsonBytes(ctx) > CONTEXT_MAX_BYTES) {
    sections.pop()
    fill()
  }
  while (jsonBytes(ctx) > CONTEXT_MAX_BYTES && halveLists(ctx.page.sections)) {
    /* halve again */
  }
  if (jsonBytes(ctx) > CONTEXT_MAX_BYTES) ctx.page.sections = {}
  while (jsonBytes(ctx) > CONTEXT_MAX_BYTES && ctx.routes.length > 0) ctx.routes.length = Math.floor(ctx.routes.length / 2)
  if (jsonBytes(ctx) > CONTEXT_MAX_BYTES) {
    ctx.admin.perms = []
    ctx.routes = []
  }
  return ctx
}

/** `admin` for the snapshot from the session store: site-admin flag and `"<path> <rights>"` per granted permission. */
export function adminContext(session: { siteAdmin: boolean; permissions: Record<string, string> }): ContextExtras['admin'] {
  return {
    siteAdmin: !!session.siteAdmin,
    perms: Object.entries(session.permissions ?? {})
      .filter(([, rights]) => typeof rights === 'string' && rights !== '')
      .map(([path, rights]) => `${path} ${rights}`),
  }
}
