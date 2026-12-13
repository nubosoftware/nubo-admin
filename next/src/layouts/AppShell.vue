<script setup lang="ts">
import { computed, ref } from 'vue'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useDirectoryMenu } from '@/composables/useDirectoryMenu'
import { buildMenu, type MenuOptions } from '@/nav/menu'
import { pluginMenuEntries } from '@/plugin-api/loader'
import { usePluginsStore } from '@/stores/plugins'
import { useSessionStore } from '@/stores/session'
import AppSidebar from './AppSidebar.vue'
import ChatPanel from './ChatPanel.vue'
import CommandPalette from './CommandPalette.vue'
import GlobalOverlays from './GlobalOverlays.vue'
import TopBar from './TopBar.vue'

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
    <GlobalOverlays />
  </TooltipProvider>
</template>
