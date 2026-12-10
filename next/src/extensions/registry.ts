import type { ExtensionPoint, ExtensionPoints, ProfileField } from './types'

/** Core Profile fields that plugins may not redefine. */
export const CORE_PROFILE_KEYS = [
  'firstname',
  'lastname',
  'officePhone',
  'mobilePhone',
  'manager',
  'country',
  'email',
  'userName',
  'isActive',
]

const store: { [P in ExtensionPoint]: ExtensionPoints[P] } = { 'profile.fields': [] }

function acceptProfileFields(fields: ProfileField[], source: string): ProfileField[] {
  const out: ProfileField[] = []
  const seen = new Set(store['profile.fields'].map((f) => f.key))
  for (const f of fields) {
    if (CORE_PROFILE_KEYS.includes(f.key)) {
      console.warn(`extension ${source}: profile field "${f.key}" is a core field; rejected`)
    } else if (seen.has(f.key)) {
      console.warn(`extension ${source}: duplicate profile field "${f.key}"; ignored`)
    } else {
      seen.add(f.key)
      out.push(f)
    }
  }
  return out
}

export function registerExtension<P extends ExtensionPoint>(point: P, items: ExtensionPoints[P], source: string): void {
  if (point === 'profile.fields') {
    store[point].push(...acceptProfileFields(items as ProfileField[], source))
  }
}

export function getExtensions<P extends ExtensionPoint>(point: P): ExtensionPoints[P] {
  return [...store[point]]
}

/** Test helper. */
export function resetExtensions(): void {
  store['profile.fields'] = []
}
