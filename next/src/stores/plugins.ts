import { defineStore } from 'pinia'
import { markRaw } from 'vue'
import type { PluginChatRoute } from '@/nav/chatRoutes'
import type { LoadedPlugin, PluginLoadResult, PluginRecord } from '@/plugin-api/loader'

/**
 * Result of the admin plugin loader (API v2), set once by `main.ts` before mount: per plugin folder the status shown
 * on the Plugin page, plus what the shell needs (menu sources, disabled menu keys, chat routes).
 */
export const usePluginsStore = defineStore('plugins', {
  state: () => ({
    /** By plugin id (= folder name). */
    records: {} as Record<string, PluginRecord>,
    /** Loaded plugins' runtime parts (raw). */
    loaded: [] as LoadedPlugin[],
    /** Menu keys the plugins disable (merged with `window.customDisabledMenuItems`). */
    disabledMenu: [] as string[],
    chatRoutes: [] as PluginChatRoute[],
    /** True once the loader ran. */
    ready: false,
  }),
  getters: {
    list: (s): PluginRecord[] => Object.values(s.records).sort((a, b) => a.id.localeCompare(b.id)),
    record: (s) => (id: string): PluginRecord | undefined => s.records[id],
  },
  actions: {
    install(result: PluginLoadResult) {
      this.records = Object.fromEntries(result.records.map((r) => [r.id, r]))
      this.loaded = markRaw([...result.loaded]) as LoadedPlugin[]
      this.disabledMenu = [...result.disabledMenu]
      this.chatRoutes = result.chatRoutes.map((r) => ({ ...r }))
      this.ready = true
    },
  },
})
