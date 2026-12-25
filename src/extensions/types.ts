import type { Component } from 'vue'

/** Field a plugin adds to the Profile Details tab (spec §6.5, point `profile.fields`). */
export interface ProfileField {
  /** Key in the profile details response and in the save payload. */
  key: string
  /** i18n key (or plain text) of the label. */
  labelKey: string
  type: 'text' | 'email'
  readonly?: boolean
  /** Permission needed to edit (write). Default '/profiles'. */
  permission?: string
  section?: 'details'
}

/** What a source knows about one app (point `apps.source`): shown in the Source column of the Apps list. */
export interface AppSourceInfo {
  label: string
  version?: string
  status?: string
  statusTone?: 'ok' | 'warn' | 'error' | 'muted'
  managed: boolean
  /** Where the app runs, a short text (e.g. "Web portal only"): a second badge, and in the app page's header. */
  runsOn?: string
  /** False: the app has no Android package, so the header shows no wrapper version. */
  packaged?: boolean
}

/** Adds a Source column to the Apps list; `lookup` answers for the apps it knows (by package name). */
export interface AppSource {
  id: string
  lookup(packageNames: string[]): Promise<Record<string, AppSourceInfo>>
}

/** A tab a plugin adds to the core app page (point `app.tabs`). */
export interface AppTab {
  /** Tab id (`^[a-z][a-z0-9-]{0,31}$`), not one of CORE_APP_TABS. */
  value: string
  /** Label: a key in the plugin's messages, or plain text. */
  labelKey: string
  component: Component
  /** Whether the tab is shown for this app. */
  appliesTo(packageName: string): Promise<boolean>
}

export interface ExtensionPoints {
  'profile.fields': ProfileField[]
  'apps.source': AppSource[]
  'app.tabs': AppTab[]
}

export type ExtensionPoint = keyof ExtensionPoints
