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

// Same merge rule as the old app (src/i18n.js): window.customLocales[locale] is
// merged over the bundled messages of that locale, or added as a new locale.
export function loadMessages(
  custom: CustomLocales | undefined = window.customLocales,
  pages: PageModules = pageModules,
): Messages {
  const messages: Messages = { ...bundled }
  // Pages files merge before customLocales, so site customizations still win.
  for (const file in pages) {
    const locale = /\.([^./]+)\.json$/.exec(file)?.[1]
    if (locale) messages[locale] = { ...messages[locale], ...pages[file].default } as LocaleMessages<VueMessageType>
  }
  for (const locale in custom ?? {}) {
    messages[locale] = { ...messages[locale], ...custom![locale] } as LocaleMessages<VueMessageType>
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

export function setLocale(locale: string) {
  i18n.global.locale.value = locale
  document.documentElement.dir = RTL_LOCALES.includes(locale) ? 'rtl' : 'ltr'
}

export default i18n
