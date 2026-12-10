<script setup lang="ts">
import { ref } from 'vue'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useNavMenu } from '@/composables/useNavMenu'
import AppSidebar from './AppSidebar.vue'
import CommandPalette from './CommandPalette.vue'
import GlobalOverlays from './GlobalOverlays.vue'
import TopBar from './TopBar.vue'

const groups = useNavMenu()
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
      <CommandPalette
        v-model:open="paletteOpen"
        :groups="groups"
      />
    </SidebarProvider>
    <GlobalOverlays />
  </TooltipProvider>
</template>
