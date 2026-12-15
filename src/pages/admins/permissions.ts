export type Access = 'r' | 'rw' | 'ri'
export interface AdminForm {
  siteAdmin: boolean
  domainAdmin: boolean
  modules: { profiles?: 'r' | 'rw'; groups?: 'r' | 'rw'; apps?: 'r' | 'rw' | 'ri'; reports?: 'r' }
  /** Keys the UI does not represent (e.g. `/appbuilder/review`); kept and re-saved untouched (inv §7.6). */
  other: Record<string, string>
}

export const MODULES = ['profiles', 'groups', 'apps', 'reports'] as const
export type ModuleName = (typeof MODULES)[number]
const KNOWN = new Set(['@/', '/', ...MODULES.map((m) => `/${m}`)])

export function toForm(perms: Record<string, string>): AdminForm {
  const modules: AdminForm['modules'] = {}
  for (const m of MODULES) {
    const v = perms[`/${m}`]
    if (v !== undefined) (modules as Record<string, string>)[m] = m === 'reports' ? 'r' : v
  }
  const other: Record<string, string> = {}
  for (const k of Object.keys(perms)) if (!KNOWN.has(k)) other[k] = perms[k]!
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
