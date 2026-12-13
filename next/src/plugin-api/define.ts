import type { AdminPlugin, AdminPluginDescriptor } from './types'

/** Marker of a descriptor made by `defineAdminPlugin` (global symbol, so it survives duplicate module copies). */
export const ADMIN_PLUGIN = Symbol.for('nubo.adminPlugin')

/** Declares an admin plugin (API v2); `main.ts` must `export default defineAdminPlugin({...})`. */
export function defineAdminPlugin(descriptor: AdminPluginDescriptor): AdminPlugin {
  const out = { ...descriptor, apiVersion: 2 as const }
  Object.defineProperty(out, ADMIN_PLUGIN, { value: 2, enumerable: false })
  return out
}

/** True for a value made by `defineAdminPlugin`. */
export function isAdminPlugin(v: unknown): v is AdminPlugin {
  return !!v && typeof v === 'object' && (v as Record<symbol, unknown>)[ADMIN_PLUGIN] === 2
}
