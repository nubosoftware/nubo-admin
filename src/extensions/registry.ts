import type { AppSource, AppTab, ExtensionPoint, ExtensionPoints, ProfileField } from './types'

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

/** Core app page tabs that plugins may not redefine. */
export const CORE_APP_TABS = ['details', 'profiles', 'groups']

const store: { [P in ExtensionPoint]: ExtensionPoints[P] } = { 'profile.fields': [], 'apps.source': [], 'app.tabs': [] }
/** Profile field key → the source (plugin id) that registered it; the Profile page resolves labels in its namespace. */
const fieldSources = new Map<string, string>()
/** App tab value → the source (plugin id) that registered it; the app page resolves labels in its namespace. */
const tabSources = new Map<string, string>()

function acceptAppSources(sources: AppSource[], source: string): AppSource[] {
  const out: AppSource[] = []
  const seen = new Set(store['apps.source'].map((s) => s.id))
  for (const s of sources) {
    if (seen.has(s.id)) console.warn(`extension ${source}: duplicate app source "${s.id}"; ignored`)
    else {
      seen.add(s.id)
      out.push(s)
    }
  }
  return out
}

function acceptAppTabs(tabs: AppTab[], source: string): AppTab[] {
  const out: AppTab[] = []
  const seen = new Set(store['app.tabs'].map((t) => t.value))
  for (const t of tabs) {
    if (CORE_APP_TABS.includes(t.value)) {
      console.warn(`extension ${source}: app tab "${t.value}" is a core tab; rejected`)
    } else if (seen.has(t.value)) {
      console.warn(`extension ${source}: duplicate app tab "${t.value}"; ignored`)
    } else {
      seen.add(t.value)
      tabSources.set(t.value, source)
      out.push(t)
    }
  }
  return out
}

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
      fieldSources.set(f.key, source)
      out.push(f)
    }
  }
  return out
}

export function registerExtension<P extends ExtensionPoint>(point: P, items: ExtensionPoints[P], source: string): void {
  if (point === 'profile.fields') {
    store['profile.fields'].push(...acceptProfileFields(items as ProfileField[], source))
  } else if (point === 'apps.source') {
    store['apps.source'].push(...acceptAppSources(items as AppSource[], source))
  } else if (point === 'app.tabs') {
    store['app.tabs'].push(...acceptAppTabs(items as AppTab[], source))
  }
}

export function getExtensions<P extends ExtensionPoint>(point: P): ExtensionPoints[P] {
  return [...store[point]] as ExtensionPoints[P]
}

/** The source (plugin id) that registered profile field `key`. */
export function profileFieldSource(key: string): string | undefined {
  return fieldSources.get(key)
}

/** The source (plugin id) that registered app tab `value`. */
export function appTabSource(value: string): string | undefined {
  return tabSources.get(value)
}

/** Test helper. */
export function resetExtensions(): void {
  store['profile.fields'] = []
  store['apps.source'] = []
  store['app.tabs'] = []
  fieldSources.clear()
  tabSources.clear()
}
