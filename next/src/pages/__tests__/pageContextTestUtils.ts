import { expect } from 'vitest'
import { usePageContextStore } from '@/stores/pageContext'

/** A route-shaped object as the page tests mock it (`useRoute()` → this object). */
export interface TestRoute {
  name?: unknown
  fullPath?: string
  path?: string
  params?: Record<string, string | string[] | undefined>
}

const extras = {
  org: { mainDomain: 'nubo0.com', orgName: 'Nubo' },
  admin: { siteAdmin: false, perms: [] },
  routes: [],
}

/**
 * The chat snapshot's page sections for `route` (the same object the mocked `useRoute` returns, so the route keys
 * match). Uses the active Pinia, like the page under test.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function contextSections(route: TestRoute): Record<string, any> {
  const r = { ...route, fullPath: String(route.fullPath), path: route.path ?? String(route.fullPath) }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return usePageContextStore().snapshot(r as any, extras).page.sections as Record<string, any>
}

const BANNED_KEY = /imei|ip_?address|^ip$|phone|msisdn|token|password|secret|auth_?key|api_?key|activationkey|credential/i

/** No IMEI / IP / phone / secret key anywhere in `value`, and none of the given raw values (IMEIs, IPs…) either. */
export function expectNoPii(value: unknown, rawValues: string[] = []): void {
  const walk = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(walk)
    else if (v && typeof v === 'object')
      for (const [k, x] of Object.entries(v)) {
        expect(k, `key "${k}" must not be in the context`).not.toMatch(BANNED_KEY)
        walk(x)
      }
  }
  walk(value)
  const json = JSON.stringify(value)
  for (const raw of rawValues) expect(json, `"${raw}" must not be in the context`).not.toContain(raw)
}
