export type Access = 'r' | 'rw' | 'ri'
export interface AdminForm {
  siteAdmin: boolean
  domainAdmin: boolean
  /** `reports` is offered as `r` only, but a loaded value (e.g. `rw`) is kept as-is, like the old page (GAP-A30). */
  modules: { profiles?: 'r' | 'rw'; groups?: 'r' | 'rw'; apps?: 'r' | 'rw' | 'ri'; reports?: string }
  /**
   * Keys the UI does not represent (e.g. `/appbuilder/review`); kept and re-saved untouched (inv §7.6).
   * `@/` and `/` with a value other than `rw` (e.g. `"@/":"r"`) land here too, so saving never silently changes
   * them (GAP-A26, as the old page re-saved the loaded object).
   */
  other: Record<string, string>
}

export const MODULES = ['profiles', 'groups', 'apps', 'reports'] as const
export type ModuleName = (typeof MODULES)[number]
const MODULE_KEYS = new Set(MODULES.map((m) => `/${m}`))
// `@/` and `/` are represented by the site/domain flags only when their value is `rw`.
const isKnown = (k: string, v: string) => MODULE_KEYS.has(k) || ((k === '@/' || k === '/') && v === 'rw')

export function toForm(perms: Record<string, string>): AdminForm {
  const modules: AdminForm['modules'] = {}
  for (const m of MODULES) {
    const v = perms[`/${m}`]
    if (v !== undefined) (modules as Record<string, string>)[m] = v
  }
  const other: Record<string, string> = {}
  for (const [k, v] of Object.entries(perms)) if (!isKnown(k, v)) other[k] = v
  return { siteAdmin: perms['@/'] === 'rw', domainAdmin: perms['/'] === 'rw', modules, other }
}

export function fromForm(form: AdminForm): Record<string, string> {
  if (form.siteAdmin) return { '@/': 'rw' }
  if (form.domainAdmin) return { '/': 'rw' }
  const out: Record<string, string> = {}
  for (const m of MODULES) {
    const v = form.modules[m]
    if (v) out[`/${m}`] = v
  }
  return { ...out, ...form.other }
}
