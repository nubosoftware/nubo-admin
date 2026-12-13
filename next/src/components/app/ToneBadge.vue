<script setup lang="ts">
import { computed, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { cn } from '@/lib/utils'
import { lookupTone, toneClass, type EnumMap, type Tone } from '@/lib/tones'

/**
 * A tone + optional icon + label (StatusBadge look: coloured dot or icon, then text). Either give `tone`/`label`/`icon`
 * directly, or `map` + `value` (an enum map from `lib/tones`): the tone, icon and translated label come from the map
 * (`label` / `tone` / `icon` props still win). `variant="chip"` draws a soft pill instead of the inline text.
 */
const props = withDefaults(
  defineProps<{
    tone?: Tone
    label?: string
    icon?: Component
    map?: EnumMap
    value?: unknown
    hideIcon?: boolean
    variant?: 'inline' | 'chip'
    dataTest?: string
  }>(),
  { tone: undefined, label: undefined, icon: undefined, map: undefined, value: undefined, variant: 'inline', dataTest: undefined },
)

const { t } = useI18n()
const hit = computed(() => (props.map ? lookupTone(props.map, props.value) : null))
const tone = computed<Tone>(() => props.tone ?? hit.value?.tone ?? 'neutral')
const icon = computed(() => (props.hideIcon ? undefined : (props.icon ?? hit.value?.icon)))
const text = computed(() => props.label ?? (hit.value ? (hit.value.raw ?? t(hit.value.labelKey)) : ''))
const cls = computed(() => toneClass(tone.value))
</script>

<template>
  <span
    :class="cn(
      'inline-flex items-center gap-1.5 text-sm',
      variant === 'chip' && ['rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap', cls.chip],
    )"
    :data-tone="tone"
    :data-value="hit?.value ?? undefined"
    :data-test="dataTest"
  >
    <component
      :is="icon"
      v-if="icon"
      :class="cn('size-3.5 shrink-0', cls.text)"
      aria-hidden="true"
    />
    <span
      v-else
      :class="cn('size-2 shrink-0 rounded-full', cls.dot)"
      :data-test="dataTest ? `${dataTest}-dot` : undefined"
      aria-hidden="true"
    />
    {{ text }}
  </span>
</template>
