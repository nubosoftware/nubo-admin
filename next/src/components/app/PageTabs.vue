<!--
  PageTabs: underlined tabs for the SECTIONS of one page (Profile: Details / Activity / Apps / Devices / Groups; later
  Platform, Security, ...). App-wide rule:
    - sections of one page (different content, same entity)  -> PageTabs (underlined, optional counts)
    - views of one list (same rows, different filter)         -> the grey segmented control (Profiles: All/Online/Approvals)
  Accessible tablist: role=tablist/tab, aria-selected, roving tabindex, ArrowLeft/ArrowRight (mirrored in RTL), Home/End.
  Usage: <PageTabs v-model="tab" :tabs="[{ value: 'apps', label: t('Apps'), count: 3 }]" data-test="profile-tab" />
  renders one button per tab with data-test="<dataTest>-<value>" (e.g. profile-tab-apps).
-->
<script setup lang="ts">
import { nextTick } from 'vue'

export interface PageTab {
  value: string
  label: string
  /** Shown as a small pill after the label; omit for no pill (0 is shown). */
  count?: number
}

const props = defineProps<{ tabs: PageTab[]; dataTest: string }>()
const model = defineModel<string>({ required: true })
function select(i: number, list?: HTMLElement | null) {
  const tab = props.tabs[i]
  if (!tab) return
  model.value = tab.value
  if (list) void nextTick(() => (list.children[i] as HTMLElement | undefined)?.focus())
}

function onKey(e: KeyboardEvent, i: number) {
  const n = props.tabs.length
  const el = e.currentTarget as HTMLElement | null
  const rtl = !!el?.closest('[dir="rtl"]')
  const next = rtl ? 'ArrowLeft' : 'ArrowRight'
  const prev = rtl ? 'ArrowRight' : 'ArrowLeft'
  let to: number | undefined
  if (e.key === next) to = (i + 1) % n
  else if (e.key === prev) to = (i - 1 + n) % n
  else if (e.key === 'Home') to = 0
  else if (e.key === 'End') to = n - 1
  if (to === undefined) return
  e.preventDefault()
  select(to, el?.parentElement)
}
</script>

<template>
  <div
    role="tablist"
    class="flex gap-1 overflow-x-auto px-4"
  >
    <button
      v-for="(tab, i) in tabs"
      :key="tab.value"
      type="button"
      role="tab"
      :aria-selected="model === tab.value"
      :tabindex="model === tab.value ? 0 : -1"
      :data-test="`${dataTest}-${tab.value}`"
      class="-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-3 pt-3 pb-2.5 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      :class="model === tab.value
        ? 'border-primary text-foreground'
        : 'border-transparent text-muted-foreground hover:text-foreground'"
      @click="select(i)"
      @keydown="onKey($event, i)"
    >
      {{ tab.label }}
      <span
        v-if="tab.count !== undefined"
        class="rounded-full bg-muted px-1.5 text-[11px] leading-4 text-muted-foreground tabular-nums"
        :data-test="`${dataTest}-${tab.value}-count`"
      >{{ tab.count }}</span>
    </button>
  </div>
</template>
