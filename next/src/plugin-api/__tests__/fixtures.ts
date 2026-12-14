import type { RouteRecordRaw } from 'vue-router'
import type { SessionLike } from '@/nav/menu'
import { routes as coreRoutes } from '@/router/routes'
import { loadPlugins, type PluginHost, type PluginModuleMap } from '../loader'

/** The fixture plugins as `import.meta.glob('../plugins/*\/main.{ts,js}')` would list them. */
export const fixtureModules = import.meta.glob('../../__tests__/fixtures/plugins/*/main.{ts,js}')

/** `names` → a module map keyed like the real glob (`../plugins/<id>/main.<ext>`). */
export function modules(...names: string[]): PluginModuleMap {
  const out: PluginModuleMap = {}
  for (const [path, load] of Object.entries(fixtureModules)) {
    const m = /\/plugins\/([^/]+)\/(main\.(?:ts|js))$/.exec(path)!
    if (names.includes(m[1]!)) out[`../plugins/${m[1]}/${m[2]}`] = load
  }
  return out
}

export async function load(names: string[], host: Partial<PluginHost> = {}) {
  const added: RouteRecordRaw[] = []
  const result = await loadPlugins(modules(...names), {
    coreRoutes,
    addRoute: (r) => added.push(r),
    registerExtension: () => {},
    ...host,
  })
  return { result, added }
}

export function session(over: Partial<SessionLike> & { perms?: Record<string, string> } = {}): SessionLike {
  const perms = over.perms ?? {}
  const authed = over.isAuthenticated ?? true
  return {
    isAuthenticated: authed,
    mainDomain: 'acme.com',
    activePlugins: [],
    pluginsEnabled: true,
    isEnterprise: true,
    checkPermission: (perm, access) => {
      if (!authed) return false
      const root = perms['@/'] ? perms['@/'] : perms['/']
      if (perm !== '@/' && root === 'rw') return true
      const v = perms[perm]
      return !!v && (v.includes(access) || v === 'rw')
    },
    ...over,
  }
}
