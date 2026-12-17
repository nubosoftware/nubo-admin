<script setup lang="ts">
import { watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { safeT } from '@/plugin-api/messages'
import { RouterLink, useRoute } from 'vue-router'
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarRail, useSidebar,
} from '@/components/ui/sidebar'
import { useSessionStore } from '@/stores/session'
import type { NavGroup, NavItem } from '@/nav/menu'
import AccountMenu from './AccountMenu.vue'
import OrgSwitcher from './OrgSwitcher.vue'

defineProps<{ groups: NavGroup[] }>()

// Plugin titles go through here: a message that fails to compile falls back to its key, never blanks the shell.
const i18n = useI18n()
const t = (key: string): string => safeT(i18n.t, key)
const route = useRoute()
const session = useSessionStore()

// On a phone the sidebar is a sheet over the page: picking an item (also the current page) or any navigation from it
// (org switcher, account menu) closes it (SysAid 13821 follow-up).
const { isMobile, setOpenMobile } = useSidebar()
const closeOnMobile = () => { if (isMobile.value) setOpenMobile(false) }
watch(() => route.fullPath, closeOnMobile)

// Detail routes keep their list item active (/Profile/3 -> Profiles, /Org/x -> Organizations).
const ALIAS: Record<string, string> = { SessionView: 'SessionMonitor' }
const seg = (p: string) => {
  const s = p.split('/')[1] ?? ''
  return (ALIAS[s] ?? s).replace(/s$/, '')
}
function isActive(item: NavItem): boolean {
  if (item.to === '/') return route.path === '/'
  return seg(route.path) === seg(item.to)
}
</script>

<template>
  <Sidebar collapsible="icon">
    <SidebarHeader class="gap-1 px-3 pt-4">
      <div class="flex items-center gap-2.5 px-1 pb-1">
        <div class="bg-primary text-primary-foreground grid size-7 shrink-0 place-items-center rounded-lg text-sm font-bold">
          N
        </div>
        <span class="text-sidebar-accent-foreground truncate font-semibold tracking-wide group-data-[collapsible=icon]:hidden">
          {{ session.productName || 'Nubo' }}
        </span>
      </div>
      <OrgSwitcher v-if="session.isAuthenticated" />
    </SidebarHeader>
    <SidebarContent>
      <SidebarGroup
        v-for="group in groups"
        :key="group.id"
        :data-test="`nav-group-${group.id}`"
      >
        <SidebarGroupLabel>{{ t(group.titleKey) }}</SidebarGroupLabel>
        <SidebarGroupContent>
          <SidebarMenu>
            <SidebarMenuItem
              v-for="item in group.items"
              :key="item.key"
            >
              <SidebarMenuButton
                as-child
                :is-active="isActive(item)"
                :tooltip="t(item.titleKey)"
              >
                <RouterLink
                  :to="item.to"
                  :data-test="`nav-${item.key}`"
                  @click="closeOnMobile"
                >
                  <component :is="item.icon" />
                  <span>{{ t(item.titleKey) }}</span>
                </RouterLink>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    </SidebarContent>
    <SidebarFooter>
      <AccountMenu />
    </SidebarFooter>
    <SidebarRail />
  </Sidebar>
</template>
