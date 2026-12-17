<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useDirectoryMenu } from '@/composables/useDirectoryMenu'
import { buildMenu, type MenuOptions } from '@/nav/menu'
import { pluginMenuEntries } from '@/plugin-api/loader'
import { useChatStore } from '@/stores/chat'
import { usePluginsStore } from '@/stores/plugins'
import { useSessionStore } from '@/stores/session'
import AppSidebar from './AppSidebar.vue'
import ChatPanel from './ChatPanel.vue'
import CommandPalette from './CommandPalette.vue'
import GlobalOverlays from './GlobalOverlays.vue'
import TopBar from './TopBar.vue'
import { toastOffset } from './toastOffset'

// The sidebar menu; the options are kept because the chat's route catalogue uses the same menu predicates (ruling 4.7-8).
// Disabled keys = the site's `window.customDisabledMenuItems` + the plugins' `disabledMenu`, for core and plugin items.
const session = useSessionStore()
const plugins = usePluginsStore()
const showActiveDirectory = useDirectoryMenu()
const menuOptions = computed<MenuOptions>(() => ({
  disabled: [
    ...(Array.isArray(window.customDisabledMenuItems) ? window.customDisabledMenuItems : []),
    ...plugins.disabledMenu,
  ],
  showActiveDirectory: showActiveDirectory.value,
}))
const groups = computed(() =>
  buildMenu(session, menuOptions.value, pluginMenuEntries(plugins.loaded, session, menuOptions.value.disabled)),
)
const paletteOpen = ref(false)

// Toasts stay clear of the docked chat panel (same lg breakpoint and RTL rule as ChatPanel.vue).
const chat = useChatStore()
const { locale } = useI18n()
const wide = useMediaQuery('(min-width: 1024px)')
const toasts = computed(() =>
  toastOffset(wide.value && chat.enabled && chat.open ? chat.width : 0, ['iw', 'he'].includes(locale.value)),
)
</script>

<template>
  <TooltipProvider>
    <SidebarProvider :style="{ '--sidebar-width': '15.5rem' }">
      <AppSidebar :groups="groups" />
      <SidebarInset class="min-w-0">
        <TopBar @open-palette="paletteOpen = true" />
        <main class="flex-1 p-6">
          <slot />
        </main>
      </SidebarInset>
      <ChatPanel :menu-options="menuOptions" />
      <CommandPalette
        v-model:open="paletteOpen"
        :groups="groups"
      />
    </SidebarProvider>
    <GlobalOverlays :toast-offset="toasts" />
  </TooltipProvider>
</template>
