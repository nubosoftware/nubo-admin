import { getCurrentInstance, inject, type InjectionKey, type WritableComputedRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

/** Provided by the loader's route wrapper: the plugin id of the page being rendered. */
export const PLUGIN_ID_KEY: InjectionKey<string> = Symbol('nubo.pluginId')

export type PluginTranslate = (key: string, values?: Record<string, unknown> | unknown[]) => string

export interface PluginI18n {
  /** The plugin id the keys are resolved for. */
  pluginId: string
  /**
   * `plugins.<id>.<key>` when the plugin defines it (in the current or the fallback locale), else the core message
   * `key`, else `key` itself (plain text).
   */
  t: PluginTranslate
  /** Whether the plugin defines `key` (current or fallback locale). */
  te: (key: string) => boolean
  /** A core message (no prefix). */
  tCore: PluginTranslate
  /** The current locale (`en`, `iw`, ...). */
  locale: WritableComputedRef<string>
}

/** The plugin id of the calling component: the route wrapper's `provide`, else the current route's `meta.pluginId`. */
function currentPluginId(): string | undefined {
  const id = inject(PLUGIN_ID_KEY, undefined)
  if (id) return id
  if (!getCurrentInstance()) return undefined
  const route = useRoute()
  return route?.meta?.pluginId
}

/**
 * The plugin's own translations, keys prefixed with `plugins.<id>.`. Call it in setup; `pluginId` is needed only
 * outside the plugin's routed pages (the loader provides it to every page and its children).
 */
export function usePluginI18n(pluginId?: string): PluginI18n {
  const id = pluginId ?? currentPluginId()
  if (!id) throw new Error('usePluginI18n: not inside a plugin page; pass the plugin id')
  const i18n = useI18n()
  const full = (key: string) => `plugins.${id}.${key}`
  const te = (key: string) => i18n.te(full(key)) || i18n.te(full(key), 'en')
  const translate = (key: string, values?: Record<string, unknown> | unknown[]): string =>
    values === undefined ? i18n.t(key) : Array.isArray(values) ? i18n.t(key, values) : i18n.t(key, values)
  return {
    pluginId: id,
    t: (key, values) => translate(te(key) ? full(key) : key, values),
    te,
    tCore: translate,
    locale: i18n.locale as unknown as WritableComputedRef<string>,
  }
}
