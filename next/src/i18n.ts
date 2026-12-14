import { createI18n, type LocaleMessages, type VueMessageType } from 'vue-i18n'
import en from './locales/en.json'
import iw from './locales/iw.json'

type Messages = Record<string, LocaleMessages<VueMessageType>>
type CustomLocales = Record<string, Record<string, unknown>>

const RTL_LOCALES = ['iw', 'he']

const bundled: Messages = { en, iw }

type PageModules = Record<string, { default: Record<string, unknown> }>

// Per-area message files `locales/pages/<area>.<locale>.json`, one per page lane.
const pageModules = import.meta.glob('./locales/pages/*.json', { eager: true }) as PageModules

/** Messages contributed by admin plugins (API v2), in load order. */
export interface PluginMessages {
  /** Each plugin's `coreLocales` (`{<locale>: messages}`): deep-merged per key over the core messages. */
  coreLocales: CustomLocales[]
  /** Each plugin's `locales` by plugin id: set under `plugins.<id>.*` of each locale. */
  namespaces: Record<string, CustomLocales>
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v)

/** `over` merged into a copy of `base`, per key; nested objects are merged, anything else replaces. */
export function deepMerge(base: Record<string, unknown>, over: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base }
  for (const k of Object.keys(over)) {
    const a = out[k]
    const b = over[k]
    out[k] = isPlainObject(a) && isPlainObject(b) ? deepMerge(a, b) : b
  }
  return out
}

// Same merge rule as the old app (src/i18n.js): window.customLocales[locale] is
// merged over the bundled messages of that locale, or added as a new locale.
// Order: bundled → page files → plugins' coreLocales (deep, per key) → window.customLocales (site wins) →
// plugins' own messages under `plugins.<id>`.
export function loadMessages(
  custom: CustomLocales | undefined = window.customLocales,
  pages: PageModules = pageModules,
  plugins?: PluginMessages,
): Messages {
  const messages: Messages = { ...bundled }
  // Pages files merge before customLocales, so site customizations still win.
  for (const file in pages) {
    const locale = /\.([^./]+)\.json$/.exec(file)?.[1]
    if (locale) messages[locale] = { ...messages[locale], ...pages[file].default } as LocaleMessages<VueMessageType>
  }
  for (const core of plugins?.coreLocales ?? []) {
    for (const locale in core) {
      if (!isPlainObject(core[locale])) continue
      messages[locale] = deepMerge(messages[locale] ?? {}, core[locale]) as LocaleMessages<VueMessageType>
    }
  }
  for (const locale in custom ?? {}) {
    messages[locale] = { ...messages[locale], ...custom![locale] } as LocaleMessages<VueMessageType>
  }
  for (const [id, locales] of Object.entries(plugins?.namespaces ?? {})) {
    for (const locale in locales) {
      if (!isPlainObject(locales[locale])) continue
      const current = (messages[locale] ?? {}) as Record<string, unknown>
      messages[locale] = deepMerge(current, { plugins: { [id]: locales[locale] } }) as LocaleMessages<VueMessageType>
    }
  }
  return messages
}

export function createAppI18n(custom?: CustomLocales) {
  return createI18n({
    legacy: false,
    locale: import.meta.env.VITE_I18N_LOCALE ?? 'en',
    fallbackLocale: 'en',
    messages: loadMessages(custom),
    missingWarn: false,
    fallbackWarn: false,
  })
}

const i18n = createAppI18n()

/**
 * Re-applies every locale's messages with the plugins' contributions (called once by `main.ts` after the plugin loader,
 * before the app mounts).
 */
export function applyPluginMessages(
  target: { global: { setLocaleMessage: (locale: string, messages: LocaleMessages<VueMessageType>) => void } },
  plugins: PluginMessages,
  custom: CustomLocales | undefined = window.customLocales,
): void {
  const messages = loadMessages(custom, pageModules, plugins)
  for (const locale in messages) target.global.setLocaleMessage(locale, messages[locale]!)
}

export function setLocale(locale: string) {
  i18n.global.locale.value = locale
  document.documentElement.dir = RTL_LOCALES.includes(locale) ? 'rtl' : 'ltr'
}

export default i18n
