// Locale overrides injected by the host page before the app loads (see src/i18n.ts).
export {}

declare global {
  interface Window {
    customLocales?: Record<string, Record<string, unknown>>
    customDisabledMenuItems?: string[]
  }
}
