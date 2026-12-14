/**
 * Route shadowing check for plugin routes (review #4), with vue-router's own matcher.
 *
 * A plugin route is refused when its path does not parse, when any path it serves (sample paths of its pattern, its
 * aliases and its children) is already served by a core route or an earlier accepted route, or when adding it would
 * take any sample path of those routes away from them (a plugin `/Profile/:uid(\d+)` takes `/Profile/1` from core
 * `/Profile/:id`). Matching is vue-router's (case-insensitive, trailing slash optional).
 */
import { createMemoryHistory, createRouter, type Router, type RouteRecordRaw } from 'vue-router'

const PROBE = '__nubo_probe__'
/** Lowest-score catch-all: a path that "matches" only this is not served by any real route. */
const probeRoute: RouteRecordRaw = { path: '/:__nubo_probe(.*)*', name: PROBE, component: { render: () => null } }

/** Values tried for every path param (the matcher keeps only the sample paths the route really serves). */
const SAMPLE_VALUES = ['1', '123456', 'x', 'abcdef', 'A1', 'com.nubo.x', 'a_b-c']

interface ParamToken {
  start: number
  end: number
  optional: boolean
}

/** `:name`, `:name(regex)` with nested parens, `?`/`*`/`+` modifiers. */
function paramTokens(pattern: string): ParamToken[] {
  const out: ParamToken[] = []
  const re = /:[A-Za-z_]\w*/g
  let m: RegExpExecArray | null
  while ((m = re.exec(pattern))) {
    let end = m.index + m[0].length
    if (pattern[end] === '(') {
      let depth = 0
      for (; end < pattern.length; end++) {
        const c = pattern[end]
        if (c === '\\') {
          end++
          continue
        }
        if (c === '(') depth++
        else if (c === ')' && --depth === 0) {
          end++
          break
        }
      }
    }
    const mod = pattern[end]
    const optional = mod === '?' || mod === '*'
    if (mod === '?' || mod === '*' || mod === '+') end++
    out.push({ start: m.index, end, optional })
    re.lastIndex = end
  }
  return out
}

/** Candidate concrete paths for a path pattern (not all of them are served by it; the caller filters). */
export function samplePaths(pattern: string): string[] {
  const tokens = paramTokens(pattern)
  if (!tokens.length) return [pattern]
  const out = new Set<string>()
  const fill = (value: (t: ParamToken) => string) => {
    let s = ''
    let at = 0
    for (const t of tokens) {
      s += pattern.slice(at, t.start) + value(t)
      at = t.end
    }
    s += pattern.slice(at)
    return s.replace(/\/{2,}/g, '/').replace(/(.)\/$/, '$1') || '/'
  }
  for (const v of SAMPLE_VALUES) {
    out.add(fill(() => v))
    if (tokens.some((t) => t.optional)) out.add(fill((t) => (t.optional ? '' : v)))
  }
  return [...out]
}

const joinChild = (parent: string, child: string) =>
  child.startsWith('/') ? child : child === '' ? parent : `${parent.replace(/\/+$/, '')}/${child}`

const aliases = (r: RouteRecordRaw): string[] => {
  const a = (r as { alias?: unknown }).alias
  return typeof a === 'string' ? [a] : Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string') : []
}

/** Every full path pattern of `r`: its path and aliases, then its children's under each of them. */
export function routePatterns(r: RouteRecordRaw, parents: string[] = ['']): string[] {
  const own = [r.path, ...aliases(r)]
  const full = parents.flatMap((p) => own.map((o) => (p ? joinChild(p, o) : o)))
  const out = [...full]
  for (const c of r.children ?? []) out.push(...routePatterns(c, full))
  return [...new Set(out)]
}

/** Names of `r` and its descendants. */
export function routeNames(r: RouteRecordRaw): string[] {
  const out = typeof r.name === 'string' ? [r.name] : []
  for (const c of r.children ?? []) out.push(...routeNames(c))
  return out
}

/** The route name that serves `path` in `router`, or null when only the probe matches it. */
function servedBy(router: Router, path: string): string | null {
  const m = router.resolve(path).matched
  const last = m[m.length - 1]
  if (!last || last.name === PROBE) return null
  return String(last.name ?? last.path)
}

interface Sample {
  path: string
  /** The route (name or path) that serves it. */
  route: string
}

/**
 * Tracks the accepted routes (core first, then each plugin's in load order) in a scratch router and answers whether
 * a plugin route may join them.
 */
export class RouteShadowCheck {
  private router: Router
  private samples: Sample[] = []

  constructor(core: readonly RouteRecordRaw[]) {
    this.router = createRouter({ history: createMemoryHistory(), routes: [probeRoute, ...core] })
    for (const r of core) this.addSamples(r)
  }

  private addSamples(r: RouteRecordRaw): Sample[] {
    const added: Sample[] = []
    for (const pattern of routePatterns(r)) {
      for (const path of samplePaths(pattern)) {
        const route = servedBy(this.router, path)
        if (route) added.push({ path, route })
      }
    }
    this.samples.push(...added)
    return added
  }

  /**
   * Why `route` (prepared, with all its children named) cannot be added, or null — then it is added to the accepted
   * set. `undo()` of the returned handle removes it again (a plugin that fails later).
   */
  accept(route: RouteRecordRaw): { problem: string } | { undo: () => void } {
    const names = new Set(routeNames(route))
    // 1. The path (and children, aliases) must parse; collect the paths this route really serves.
    const alone = createRouter({ history: createMemoryHistory(), routes: [probeRoute] })
    try {
      alone.addRoute(route)
    } catch (e) {
      return { problem: `invalid path: ${e instanceof Error ? e.message : String(e)}` }
    }
    const own: string[] = []
    for (const pattern of routePatterns(route)) {
      for (const path of samplePaths(pattern)) {
        const by = servedBy(alone, path)
        if (by && names.has(by)) own.push(path)
      }
    }
    // 2. None of them may already be served by an accepted route.
    for (const path of own) {
      const by = servedBy(this.router, path)
      if (by) return { problem: `path "${path}" is already served by route "${by}"` }
    }
    // 3. Added, it may not take any accepted route's sample path.
    const top = String(route.name)
    this.router.addRoute(route)
    for (const s of this.samples) {
      const by = servedBy(this.router, s.path)
      if (by && names.has(by)) {
        this.router.removeRoute(top)
        return { problem: `it would shadow route "${s.route}" (path "${s.path}")` }
      }
    }
    const added = this.addSamples(route)
    return {
      undo: () => {
        if (this.router.hasRoute(top)) this.router.removeRoute(top)
        this.samples = this.samples.filter((s) => !added.includes(s))
      },
    }
  }
}
