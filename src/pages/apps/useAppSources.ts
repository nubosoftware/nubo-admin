import { shallowRef } from 'vue'
import { getExtensions } from '@/extensions/registry'
import type { AppSourceInfo } from '@/extensions/types'

const CHUNK = 200
const TIMEOUT_MS = 5000
/** `runsOn` is a badge: a longer text is cut. */
const RUNS_ON_MAX = 40
const TONES = ['ok', 'warn', 'error', 'muted']

/** Keep only a well-formed answer: object, string `label`, boolean `managed`; optional fields dropped when mistyped. */
function valid(v: unknown): AppSourceInfo | undefined {
  if (!v || typeof v !== 'object') return undefined
  const o = v as Record<string, unknown>
  if (typeof o.label !== 'string' || !o.label || typeof o.managed !== 'boolean') return undefined
  const info: AppSourceInfo = { label: o.label, managed: o.managed }
  if (typeof o.version === 'string') info.version = o.version
  if (typeof o.status === 'string') info.status = o.status
  if (typeof o.statusTone === 'string' && TONES.includes(o.statusTone)) info.statusTone = o.statusTone as AppSourceInfo['statusTone']
  const runsOn = typeof o.runsOn === 'string' ? o.runsOn.trim() : ''
  if (runsOn) info.runsOn = runsOn.length > RUNS_ON_MAX ? `${runsOn.slice(0, RUNS_ON_MAX)}…` : runsOn
  if (typeof o.packaged === 'boolean') info.packaged = o.packaged
  return info
}

function withTimeout<T>(p: Promise<T>): Promise<T | undefined> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(undefined), TIMEOUT_MS)
    p.then(
      (v) => { clearTimeout(timer); resolve(v) },
      () => { clearTimeout(timer); resolve(undefined) },
    )
  })
}

/**
 * What the registered `apps.source` extensions know about apps. Any failure (throw, timeout, garbage) means "no info":
 * `managed` therefore only ever comes from a successful, well-formed lookup.
 */
export function useAppSources() {
  const infos = shallowRef<Record<string, AppSourceInfo>>({})
  let seq = 0

  const infoFor = (pkg: string): AppSourceInfo | undefined => infos.value[pkg]

  async function load(pkgs: string[]): Promise<void> {
    const sources = getExtensions('apps.source')
    const mine = ++seq
    if (!sources.length || !pkgs.length) {
      infos.value = {}
      return
    }
    const chunks: string[][] = []
    for (let i = 0; i < pkgs.length; i += CHUNK) chunks.push(pkgs.slice(i, i + CHUNK))
    // Per source (registration order = precedence): the first source to answer for a package wins.
    const answers = await Promise.all(
      sources.map(async (s) => {
        const out: Record<string, AppSourceInfo> = {}
        for (const chunk of chunks) {
          let r: unknown
          try {
            r = await withTimeout(Promise.resolve().then(() => s.lookup(chunk)))
          } catch {
            r = undefined
          }
          if (!r || typeof r !== 'object') continue
          for (const pkg of chunk) {
            if (!Object.prototype.hasOwnProperty.call(r, pkg)) continue
            const info = valid((r as Record<string, unknown>)[pkg])
            if (info) out[pkg] = info
          }
        }
        return out
      }),
    )
    if (mine !== seq) return
    const merged: Record<string, AppSourceInfo> = {}
    for (const a of answers) for (const [k, v] of Object.entries(a)) if (!(k in merged)) merged[k] = v
    infos.value = merged
  }

  return { infoFor, load }
}
