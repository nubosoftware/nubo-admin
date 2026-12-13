<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ToneBadge from '@/components/app/ToneBadge.vue'
import { hashTone, serviceIcon } from '@/lib/tones'

/** AI service chip (inv §3.3): a stable hue from the name, the service icon when `icon` is set. */
const props = withDefaults(defineProps<{ name?: string | null; icon?: boolean; dataTest?: string }>(), {
  name: '',
  icon: false,
  dataTest: 'ai-service-chip',
})
const { t } = useI18n()
const label = computed(() => (props.name ?? '').trim())
</script>

<template>
  <ToneBadge
    variant="chip"
    :tone="label ? hashTone(label) : 'neutral'"
    :icon="icon ? serviceIcon(label) : undefined"
    :label="label || t('Unknown')"
    :data-test="dataTest"
  />
</template>
