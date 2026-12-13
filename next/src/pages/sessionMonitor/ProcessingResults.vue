<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import SectionCard from '@/components/app/SectionCard.vue'
import { formatFrameTime, visibleProcessing, type ProcessingItem } from './sessionView'

/**
 * The time-synced narrative (inv §2.3): items at or before the current frame, newest first, ±2 s highlighted. The
 * first active item is scrolled into view inside the list only (the list's own scrollTop: the page never jumps).
 */
const props = defineProps<{ items: ProcessingItem[]; currentTs: number | null }>()
const { t } = useI18n()

const rows = computed(() => visibleProcessing(props.items, props.currentTs))
const list = ref<HTMLElement>()

async function reveal() {
  await nextTick()
  const box = list.value
  const el = box?.querySelector<HTMLElement>('[data-active="true"]')
  if (!box || !el) return
  // `box` is `relative`, so offsetTop is measured from its top.
  const top = el.offsetTop
  const bottom = top + el.offsetHeight
  if (top < box.scrollTop || bottom > box.scrollTop + box.clientHeight) box.scrollTop = Math.max(0, top - 8)
}
watch(
  () => rows.value.findIndex((r) => r.active) + ':' + props.currentTs,
  reveal,
  { immediate: true },
)
</script>

<template>
  <SectionCard
    :title="t('Processing Results')"
    data-test="sv-processing"
  >
    <p
      v-if="!rows.length"
      class="text-sm text-muted-foreground"
      data-test="sv-processing-empty"
    >
      {{ t('No processing results up to this frame') }}
    </p>
    <ol
      v-else
      ref="list"
      class="relative -mx-2 flex max-h-[500px] flex-col gap-1 overflow-y-auto"
      data-test="sv-processing-list"
    >
      <li
        v-for="(r, i) in rows"
        :key="`${r.item.ts}-${i}`"
        class="rounded-md border-s-2 px-2 py-1.5 transition-colors"
        :class="r.active ? 'border-primary bg-primary/10' : 'border-transparent'"
        :data-active="r.active"
        data-test="sv-processing-item"
      >
        <p class="text-sm whitespace-pre-line">
          {{ r.item.action }}
        </p>
        <p class="font-mono text-xs text-muted-foreground">
          {{ formatFrameTime(r.item.ts) }}
        </p>
        <p
          v-if="r.item.intent"
          class="text-xs text-muted-foreground"
        >
          {{ r.item.intent }}
        </p>
      </li>
    </ol>
  </SectionCard>
</template>
