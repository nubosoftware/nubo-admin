<script setup lang="ts">
import { ref, watch } from 'vue'
import { useEventListener } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { safeT } from '@/plugin-api/messages'
import { useRouter } from 'vue-router'
import {
  CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from '@/components/ui/command'
import type { NavGroup, NavItem } from '@/nav/menu'
import { useEntitySearch } from '@/composables/useEntitySearch'
import { groupParam } from '@/api/groups'

defineProps<{ groups: NavGroup[] }>()
const open = defineModel<boolean>('open', { default: false })

// Plugin titles go through here: a message that fails to compile falls back to its key, never blanks the shell.
const i18n = useI18n()
const t = (key: string): string => safeT(i18n.t, key)
const router = useRouter()
const query = ref('')
const { profiles, groups: groupHits, orgs, apps: appHits, platforms: platformHits } = useEntitySearch(query)

// The input resets when the dialog closes; reset the entity query too, or the next open shows stale results.
watch(open, (v) => {
  if (!v) query.value = ''
})

useEventListener('keydown', (e: KeyboardEvent) => {
  if (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) {
    e.preventDefault()
    open.value = !open.value
  }
})

function go(item: NavItem) {
  open.value = false
  void router.push(item.to)
}

function goPath(path: string) {
  open.value = false
  void router.push(path)
}

const enc = encodeURIComponent
const groupPath = (g: { groupName: string; adDomain?: string }) =>
  g.adDomain ? `/Group/${enc(g.groupName)}/${enc(g.adDomain)}` : `/Group/${enc(g.groupName)}`
</script>

<template>
  <CommandDialog
    v-model:open="open"
    :title="t('Search…')"
    :description="t('Jump to a page')"
  >
    <CommandInput
      :placeholder="t('Search…')"
      data-test="cmdk-input"
      @update:model-value="query = String($event ?? '')"
    />
    <CommandList>
      <CommandEmpty>{{ t('No results found') }}</CommandEmpty>
      <CommandGroup
        v-for="g in groups"
        :key="g.id"
        :heading="t(g.titleKey)"
      >
        <CommandItem
          v-for="item in g.items"
          :key="item.key"
          :value="`${t(g.titleKey)} ${t(item.titleKey)}`"
          :data-test="`cmdk-${item.key}`"
          @select="go(item)"
        >
          <component :is="item.icon" />
          {{ t(item.titleKey) }}
        </CommandItem>
      </CommandGroup>
      <CommandGroup
        v-if="profiles.length"
        :heading="t('Profiles')"
      >
        <CommandItem
          v-for="p in profiles"
          :key="`p-${p.email}`"
          :value="`profile:${p.email}`"
          data-test="cmdk-profile"
          @select="goPath(`/Profile/${enc(p.email)}`)"
        >
          {{ [p.firstName, p.lastName].filter(Boolean).join(' ') || p.email }}
          <span class="text-muted-foreground ms-2 text-xs">{{ p.email }}</span>
        </CommandItem>
      </CommandGroup>
      <CommandGroup
        v-if="groupHits.length"
        :heading="t('Groups')"
      >
        <CommandItem
          v-for="g in groupHits"
          :key="`g-${g.groupName}-${g.adDomain ?? ''}`"
          :value="`group:${groupParam(g.groupName, g.adDomain)}`"
          data-test="cmdk-group"
          @select="goPath(groupPath(g))"
        >
          {{ g.groupName }}
          <span
            v-if="g.adDomain"
            class="text-muted-foreground ms-2 text-xs"
          >{{ g.adDomain }}</span>
        </CommandItem>
      </CommandGroup>
      <CommandGroup
        v-if="orgs.length"
        :heading="t('Organizations')"
      >
        <CommandItem
          v-for="o in orgs"
          :key="`o-${o.maindomain}`"
          :value="`org:${o.maindomain}`"
          data-test="cmdk-org"
          @select="goPath(`/Org/${enc(o.maindomain)}`)"
        >
          {{ o.orgname || o.maindomain }}
          <span class="text-muted-foreground ms-2 text-xs">{{ o.maindomain }}</span>
        </CommandItem>
      </CommandGroup>
      <CommandGroup
        v-if="appHits.length"
        :heading="t('Apps')"
      >
        <CommandItem
          v-for="a in appHits"
          :key="`a-${a.packageName}`"
          :value="`app:${a.packageName}`"
          data-test="cmdk-app"
          @select="goPath(`/App/${enc(a.packageName)}`)"
        >
          {{ a.appName || a.packageName }}
          <span class="text-muted-foreground ms-2 text-xs">{{ a.packageName }}</span>
        </CommandItem>
      </CommandGroup>
      <CommandGroup
        v-if="platformHits.length"
        :heading="t('Platforms')"
      >
        <CommandItem
          v-for="p in platformHits"
          :key="`pl-${p.platID}`"
          :value="`platform:${p.platID}`"
          data-test="cmdk-platform"
          @select="goPath(`/Platform/${enc(String(p.platID))}`)"
        >
          {{ p.platID }}
          <span
            v-if="p.params?.platname"
            class="ms-2"
            data-test="cmdk-platform-name"
          >{{ p.params.platname }}</span>
          <span
            v-if="p.platform_ip"
            class="text-muted-foreground ms-2 text-xs"
          >{{ p.platform_ip }}</span>
        </CommandItem>
      </CommandGroup>
    </CommandList>
  </CommandDialog>
</template>
