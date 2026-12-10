<script setup lang="ts">
import { computed } from 'vue'
import { Moon, Search, Sun } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute } from 'vue-router'
import {
  Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { SidebarTrigger } from '@/components/ui/sidebar'
import { useTheme } from '@/composables/useTheme'
import { GROUP_TITLES } from '@/nav/menu'
import { useUiStore, type Breadcrumb as Crumb } from '@/stores/ui'

defineEmits<{ openPalette: [] }>()

const { t } = useI18n()
const route = useRoute()
const ui = useUiStore()
const { isDark, toggle } = useTheme()

// Pages may set ui.breadcrumbs (M1+); otherwise it is group title / route title from `meta`.
const crumbs = computed<Crumb[]>(() => {
  if (ui.breadcrumbs.length) return ui.breadcrumbs
  const out: Crumb[] = []
  const { group, titleKey } = route.meta
  if (group) out.push({ title: t(GROUP_TITLES[group]) })
  if (titleKey) out.push({ title: t(titleKey) })
  return out
})
</script>

<template>
  <header class="bg-background flex h-14 shrink-0 items-center gap-2 border-b px-4">
    <SidebarTrigger
      class="-ms-1"
      data-test="sidebar-toggle"
    />
    <Separator
      orientation="vertical"
      class="me-1 data-[orientation=vertical]:h-4"
    />
    <Breadcrumb>
      <BreadcrumbList>
        <template
          v-for="(c, i) in crumbs"
          :key="i"
        >
          <BreadcrumbSeparator v-if="i > 0" />
          <BreadcrumbItem>
            <BreadcrumbPage v-if="i === crumbs.length - 1">
              {{ c.title }}
            </BreadcrumbPage>
            <BreadcrumbLink
              v-else-if="c.to"
              as-child
            >
              <RouterLink :to="c.to">{{ c.title }}</RouterLink>
            </BreadcrumbLink>
            <span
              v-else
              class="text-muted-foreground"
            >{{ c.title }}</span>
          </BreadcrumbItem>
        </template>
      </BreadcrumbList>
    </Breadcrumb>
    <div class="ms-auto flex items-center gap-2">
      <button
        type="button"
        data-test="cmdk-open"
        class="text-muted-foreground hover:bg-accent flex h-9 w-64 items-center gap-2 rounded-md border px-3 text-sm max-md:hidden"
        @click="$emit('openPalette')"
      >
        <Search class="size-4" />
        {{ t('Search…') }}
        <kbd class="ms-auto rounded border px-1.5 py-px font-mono text-[11px]">⌘K</kbd>
      </button>
      <Button
        variant="ghost"
        size="icon"
        class="md:hidden"
        :aria-label="t('Search…')"
        @click="$emit('openPalette')"
      >
        <Search class="size-4" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        data-test="theme-toggle"
        :aria-label="t('Toggle theme')"
        @click="toggle"
      >
        <Sun
          v-if="isDark"
          class="size-4"
        />
        <Moon
          v-else
          class="size-4"
        />
      </Button>
    </div>
  </header>
</template>
