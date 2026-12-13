<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Download } from 'lucide-vue-next'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { EventRow } from '@/api/events'
import { fromNow } from '@/lib/format'
import { FULL_TIME, TONE_CLASS, categoryIcon, fmtTime, levelLabelKey, levelTone } from './state'

const props = defineProps<{ event?: EventRow }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ export: [e: EventRow] }>()
const { t } = useI18n()

const na = (v: unknown) => (v === undefined || v === null || v === '' ? t('N/A') : String(v))

// Old dialog plus Performed by and Category; "Event type ID" is the type number (ruling §7.8-11).
const eventInfo = computed(() => {
  const e = props.event
  if (!e) return []
  return [
    { key: 'type', label: t('Event Type'), value: na(e.eventTypeStr) },
    { key: 'typeid', label: t('Event type ID'), value: na(e.eventtype) },
    { key: 'category', label: t('Category'), value: na(e.categoryStr) },
    { key: 'time', label: t('Time'), value: fmtTime(e.time, FULL_TIME) },
  ]
})
const userInfo = computed(() => {
  const e = props.event
  if (!e) return []
  return [
    { key: 'actor', label: t('Performed by'), value: na(e.actor) },
    { key: 'subject', label: t('Subject'), value: na(e.email) },
    { key: 'timestamp', label: t('Timestamp'), value: fmtTime(e.time, 'yyyy-MM-dd HH:mm:ss') },
    { key: 'relative', label: t('Relative Time'), value: fromNow(e.time) },
  ]
})
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent
      class="max-h-[90vh] overflow-y-auto sm:max-w-[800px]"
      data-test="logs-event-details"
    >
      <DialogHeader>
        <DialogTitle>{{ t('Event Details') }}</DialogTitle>
        <DialogDescription class="sr-only">
          {{ event?.eventTypeStr }}
        </DialogDescription>
      </DialogHeader>
      <div
        v-if="event"
        class="space-y-5"
      >
        <div class="flex flex-wrap items-center gap-2">
          <Badge variant="outline">
            {{ event.eventTypeStr || t('Unknown Event') }}
          </Badge>
          <Badge variant="secondary">
            <component :is="categoryIcon(event.category)" />
            {{ event.categoryStr || t('N/A') }}
          </Badge>
          <Badge
            :class="TONE_CLASS[levelTone(event.level)]"
            :data-level="levelTone(event.level)"
            data-test="logs-event-details-level"
          >
            {{ t(levelLabelKey(event.level)) }}
          </Badge>
        </div>
        <div class="grid gap-5 sm:grid-cols-2">
          <section
            v-for="block in [{ title: t('Event Information'), items: eventInfo }, { title: t('User Information'), items: userInfo }]"
            :key="block.title"
            class="rounded-lg border p-4"
          >
            <h3 class="mb-3 text-sm font-medium">
              {{ block.title }}
            </h3>
            <dl class="space-y-2">
              <div
                v-for="it in block.items"
                :key="it.key"
              >
                <dt class="text-xs text-muted-foreground">
                  {{ it.label }}
                </dt>
                <dd
                  class="text-sm break-words"
                  :data-test="`logs-event-details-${it.key}`"
                >
                  {{ it.value }}
                </dd>
              </div>
            </dl>
          </section>
        </div>
        <section class="rounded-lg border p-4">
          <h3 class="mb-3 text-sm font-medium">
            {{ t('Additional Information') }}
          </h3>
          <p
            class="text-sm break-words whitespace-pre-wrap"
            data-test="logs-event-details-info"
          >
            {{ event.extrainfo || t('No additional information available') }}
          </p>
        </section>
      </div>
      <DialogFooter class="sm:justify-between">
        <Button
          variant="outline"
          data-test="logs-event-details-export"
          @click="event && emit('export', event)"
        >
          <Download class="size-4" />
          {{ t('Export Event Data') }}
        </Button>
        <Button
          data-test="logs-event-details-close"
          @click="open = false"
        >
          {{ t('Close') }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
