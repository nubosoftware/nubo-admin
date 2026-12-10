<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import {
  CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from '@/components/ui/command'
import type { NavGroup, NavItem } from '@/nav/menu'

defineProps<{ groups: NavGroup[] }>()
const open = defineModel<boolean>('open', { default: false })

const { t } = useI18n()
const router = useRouter()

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
    </CommandList>
  </CommandDialog>
</template>
