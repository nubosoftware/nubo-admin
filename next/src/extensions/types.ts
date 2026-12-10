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

export interface ExtensionPoints {
  'profile.fields': ProfileField[]
}

export type ExtensionPoint = keyof ExtensionPoints
