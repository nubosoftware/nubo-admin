<script setup lang="ts">
import { computed } from 'vue'
import { ChevronsUpDown, LogOut } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { api } from '@/api/client'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const session = useSessionStore()
const router = useRouter()

const initials = computed(
  () => ((session.firstname[0] ?? '') + (session.lastname[0] ?? '')).toUpperCase() || (session.email[0] ?? '?').toUpperCase(),
)

async function logoutClick() {
  try {
    await api.get('api/logout')
  } catch {
    /* the local session is cleared regardless */
  }
  session.logout()
  void router.push('/Login')
}
</script>

<template>
  <DropdownMenu>
    <DropdownMenuTrigger as-child>
      <button
        type="button"
        data-test="account-menu"
        class="hover:bg-sidebar-accent flex w-full items-center gap-2 rounded-lg p-2 text-start text-sm"
      >
        <Avatar class="size-8 rounded-lg">
          <AvatarImage
            v-if="session.imageurl"
            :src="session.imageurl"
            alt=""
          />
          <AvatarFallback class="rounded-lg">
            {{ initials }}
          </AvatarFallback>
        </Avatar>
        <span class="grid min-w-0 flex-1 leading-tight group-data-[collapsible=icon]:hidden">
          <span class="truncate font-medium">{{ session.displayName }}</span>
          <span class="text-sidebar-foreground/70 truncate text-xs">{{ session.email }}</span>
        </span>
        <ChevronsUpDown class="size-4 shrink-0 opacity-70 group-data-[collapsible=icon]:hidden" />
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuContent
      side="top"
      align="start"
      class="min-w-56"
    >
      <DropdownMenuLabel class="font-normal">
        <span class="block truncate font-medium">{{ session.displayName }}</span>
        <span class="text-muted-foreground block truncate text-xs">{{ session.email }}</span>
      </DropdownMenuLabel>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        data-test="logout"
        @select="logoutClick"
      >
        <LogOut class="size-4" />
        {{ t('Logout') }}
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
