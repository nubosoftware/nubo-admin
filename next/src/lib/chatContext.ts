/**
 * The page context the chat sends (plan ruling B2, inv §4.8-A): a versioned snapshot built at send time from the
 * sections the current route's pages registered (`usePageContext`). Pure functions, no Vue.
 *
 * Every section value goes through `sanitize`:
 * - keys that look secret (`SECRET_KEY`) → "[redacted]", at any depth, whatever the value;
 * - keys that look like IMEI / IP address / phone number are dropped, unless the section opts in (`allowPii`);
 * - strings ≤ 300 chars, arrays ≤ 20 items (the original length goes into `total` beside a `sample`, else
 *   `<key>Total`), containers nested deeper than 4 levels (the section object is level 1) → "[…]";
 * - Dates → ISO strings, Map/Set → object/array, Error → its message, cycles → "[circular]", functions / symbols /
 *   undefined dropped, NaN/Infinity → null, bigint → string.
 * The whole snapshot is kept ≤ 16 KB (UTF-8 JSON): lowest-priority sections are dropped first (one section always
 * stays), then every list is halved, then the remaining sections are dropped; any of these sets `truncated: true`.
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

/** Secret-looking keys, matched anywhere in the key. */
const SECRET_KEY = /token|password|passwd|secret|auth_?key|api_?key|activationkey|credential|cookie/i
/** Short secret words (otp, pin) count only as a whole word of the key ("pinCode", "user_pin"; not "typing"). */
const SECRET_WORD = /^(otp|pin)$/i
const PII_KEY: [PiiKind, RegExp][] = [
  ['imei', /imei/i],
  ['ip', /ip_?address/i],
  ['phone', /phone|msisdn/i],
]

/** "clientIpAddress" → ["client", "ip", "address"]; "user_pin" → ["user", "pin"]. */
const words = (key: string) =>
  key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)

export function isSecretKey(key: string): boolean {
  return SECRET_KEY.test(key) || words(key).some((w) => SECRET_WORD.test(w))
}

export function isPiiKey(key: string): PiiKind | null {
  for (const [kind, re] of PII_KEY) if (re.test(key)) return kind
  return words(key).some((w) => /^ip$/i.test(w)) ? 'ip' : null
}

const totalKeyOf = (k: string) => (k === 'sample' ? 'total' : `${k}Total`)
const truncateString = (s: string) => (s.length > MAX_STRING ? `${s.slice(0, MAX_STRING - 1)}…` : s)

export interface SanitizeOptions {
  allowPii?: PiiKind[]
}

const DROP = Symbol('drop')

/** The deep clean described at the top of the file. Never mutates its input. */
export function sanitize(value: unknown, opts: SanitizeOptions = {}): unknown {
  const allow = new Set(opts.allowPii ?? [])
  const ancestors = new Set<object>()

  const walk = (v: unknown, depth: number, inList = false): unknown => {
    switch (typeof v) {
      case 'string':
        return truncateString(v)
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
      if (Array.isArray(obj) || obj instanceof Set) return walkList(Array.from(obj as Iterable<unknown>), depth, inList)
      const entries = obj instanceof Map ? Array.from(obj, ([k, x]) => [String(k), x] as const) : Object.entries(obj)
      const out: Record<string, unknown> = {}
      for (const [k, x] of entries) {
        if (isSecretKey(k)) {
          out[k] = REDACTED
          continue
        }
        const pii = isPiiKey(k)
        if (pii && !allow.has(pii)) continue
        const total = Array.isArray(x) || x instanceof Set ? Array.from(x as Iterable<unknown>).length : -1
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

  const walkList = (list: unknown[], depth: number, inList: boolean): unknown[] => {
    const out: unknown[] = []
    for (const x of list.slice(0, MAX_ITEMS)) {
      const r = walk(x, depth + 1, true)
      out.push(r === DROP ? null : r)
    }
    // A list inside a list has no key to put a total under: say how many were left out.
    if (list.length > MAX_ITEMS && inList) out.push(`… +${list.length - MAX_ITEMS}`)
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
    params[k] = truncateString(Array.isArray(v) ? v.join('/') : String(v))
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
    admin: { siteAdmin: !!input.admin.siteAdmin, perms: input.admin.perms.map((p) => truncateString(String(p))) },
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
