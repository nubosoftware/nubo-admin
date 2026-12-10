<script setup lang="ts">
import { ChevronsUpDown, Check } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { api } from '@/api/client'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const session = useSessionStore()
const router = useRouter()

async function orgChanged(domain: string) {
  if (domain === session.mainDomain) return
  try {
    const res = await api.put<{ status: number }>('api/orgs/' + encodeURIComponent(domain))
    if (res.status == 1) {
      session.mainDomain = domain
      session.commit()
      if (router.currentRoute.value.path !== '/') void router.push('/')
      else location.reload()
    }
  } catch {
    /* network errors surface through the network-error dialog */
  }
}
</script>

<template>
  <DropdownMenu>
    <DropdownMenuTrigger as-child>
      <button
        type="button"
        data-test="org-switcher"
        class="border-sidebar-border hover:bg-sidebar-accent flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-start text-[13px] group-data-[collapsible=icon]:hidden"
      >
        <span class="min-w-0">
          <small class="text-sidebar-foreground/70 block text-[11px]">{{ t('Organization') }}</small>
          <span class="text-sidebar-accent-foreground block truncate">{{ session.orgname || session.mainDomain }}</span>
        </span>
        <ChevronsUpDown class="size-4 shrink-0 opacity-70" />
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuContent
      align="start"
      class="min-w-56"
    >
      <DropdownMenuLabel>{{ t('Organization') }}</DropdownMenuLabel>
      <DropdownMenuItem
        v-for="org in session.orgs"
        :key="org.maindomain"
        :data-test="`org-${org.maindomain}`"
        @select="orgChanged(org.maindomain)"
      >
        <span class="flex-1 truncate">{{ org.domainName }}</span>
        <Check
          v-if="org.maindomain === session.mainDomain"
          class="size-4"
        />
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
