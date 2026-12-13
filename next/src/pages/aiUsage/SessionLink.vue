<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { ExternalLink } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'

/**
 * The monitored session of a finding: its own button (first 8 characters) → SessionView by name (the router encodes the
 * id). It stops the click so the row's own click (details dialog) does not fire as well (ruling 3.8-1).
 */
const props = withDefaults(defineProps<{ id?: string | null; full?: boolean; dataTest?: string }>(), {
  id: null,
  full: false,
  dataTest: 'ai-session-link',
})
const emit = defineEmits<{ navigate: [] }>()
const { t } = useI18n()
const router = useRouter()
const sid = computed(() => (typeof props.id === 'string' ? props.id.trim() : props.id ? String(props.id) : ''))
const text = computed(() => (props.full || sid.value.length <= 8 ? sid.value : `${sid.value.slice(0, 8)}…`))

function open() {
  emit('navigate')
  void router.push({ name: 'SessionView', params: { id: sid.value } })
}
</script>

<template>
  <Button
    v-if="sid"
    variant="link"
    size="sm"
    class="h-auto gap-1 px-0 font-mono"
    :title="t('View Full Session')"
    :aria-label="`${t('View Full Session')} ${sid}`"
    :data-test="dataTest"
    @click.stop="open"
  >
    {{ text }}
    <ExternalLink class="size-3.5" />
  </Button>
  <span
    v-else
    class="text-muted-foreground text-sm"
    :data-test="`${dataTest}-none`"
  >{{ t('N/A') }}</span>
</template>
