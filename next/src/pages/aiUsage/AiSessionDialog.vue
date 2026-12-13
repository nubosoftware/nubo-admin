<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { Activity, Download, ExternalLink, ShieldCheck } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import DescriptionList from '@/components/app/DescriptionList.vue'
import Meter from '@/components/app/Meter.vue'
import ToneBadge from '@/components/app/ToneBadge.vue'
import type { AiUsageSession } from '@/api/aiUsage'
import { lookupTone, serviceTypeTones, severityTones } from '@/lib/tones'
import AiServiceChip from './AiServiceChip.vue'
import DetailSection from './DetailSection.vue'
import SessionLink from './SessionLink.vue'
import {
  FULL_TIME,
  MEDIUM_TIME,
  deviceOf,
  durationSeconds,
  fmtTime,
  formatDuration,
  listOf,
  safeHttpUrl,
  toPercent,
  userOf,
} from './state'

/** "AI Usage Session Details" (inv §3A): closable with Esc / outside click (ruling 3.8-23). */
const props = defineProps<{ row?: AiUsageSession }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ export: [r: AiUsageSession] }>()
const { t, te } = useI18n()
const router = useRouter()

const r = computed(() => props.row)
const risk = computed(() => {
  const hit = lookupTone(severityTones, r.value?.risk_level)
  return t('{risk} risk', { risk: hit.raw ?? t(hit.labelKey) })
})
const confidence = computed(() => toPercent(r.value?.detection_confidence))
const duration = computed(() => formatDuration(durationSeconds(r.value?.first_detected, r.value?.last_detected), t))
const factors = computed(() => listOf(r.value?.risk_factors))
const url = computed(() => safeHttpUrl(r.value?.service_url))
const detection = computed(() => {
  const m = r.value?.detection_method
  if (!m) return null
  const key = `ai-detection-${m}`
  return te(key) ? t(key) : m
})

const userInfo = computed(() => [
  { label: t('User'), value: userOf(r.value?.session) },
  { label: t('Device'), value: deviceOf(r.value?.session) },
  { label: t('Device ID'), value: r.value?.session?.deviceId, mono: true },
  { label: t('Domain'), value: r.value?.maindomain },
])
const timeline = computed(() => [
  { label: t('First Detected'), value: fmtTime(r.value?.first_detected, FULL_TIME) },
  { label: t('Last Detected'), value: fmtTime(r.value?.last_detected, FULL_TIME) },
  { label: t('Session Duration'), value: duration.value },
  { label: t('Total Interactions'), value: Number(r.value?.interaction_count) || 0 },
])
const record = computed(() => [
  { label: t('Record ID'), value: r.value?.id, mono: true },
  { label: t('Created'), value: fmtTime(r.value?.createdAt, MEDIUM_TIME) },
  { label: t('Last Updated'), value: fmtTime(r.value?.updatedAt, MEDIUM_TIME) },
])
const summary = computed(() => [
  { key: 'interactions', label: t('Interactions'), value: String(Number(r.value?.interaction_count) || 0) },
  { key: 'confidence', label: t('Detection Confidence'), value: confidence.value === null ? t('N/A') : `${Math.round(confidence.value)}%` },
  { key: 'factors', label: t('Risk Factors'), value: String(factors.value.length) },
  { key: 'duration', label: t('Duration'), value: duration.value },
])

function viewSession() {
  if (!r.value?.session_id) return
  open.value = false
  void router.push({ name: 'SessionView', params: { id: r.value.session_id } })
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent
      class="max-h-[90vh] overflow-y-auto sm:max-w-[1000px]"
      data-test="ai-session-details"
    >
      <DialogHeader>
        <DialogTitle>{{ t('AI Usage Session Details') }}</DialogTitle>
        <DialogDescription class="sr-only">
          {{ r?.ai_service_name }}
        </DialogDescription>
      </DialogHeader>
      <div
        v-if="r"
        class="space-y-5"
      >
        <div class="flex flex-wrap items-center gap-2">
          <AiServiceChip
            :name="r.ai_service_name"
            icon
          />
          <ToneBadge
            :map="severityTones"
            :value="r.risk_level"
            :label="risk"
            variant="chip"
            data-test="ai-session-details-risk"
          />
          <ToneBadge
            :map="serviceTypeTones"
            :value="r.service_type"
            variant="chip"
          />
          <ToneBadge
            tone="info"
            :icon="Activity"
            :label="t('{n} Interactions', { n: Number(r.interaction_count) || 0 })"
            variant="chip"
          />
        </div>

        <div class="grid gap-5 md:grid-cols-2">
          <DetailSection
            :title="t('Session Information')"
            data-test="ai-session-details-info"
          >
            <dl class="space-y-3 text-sm">
              <div>
                <dt class="text-muted-foreground text-xs">
                  {{ t('Session ID') }}
                </dt>
                <dd>
                  <SessionLink
                    :id="r.session_id"
                    full
                    data-test="ai-session-details-session"
                    @navigate="open = false"
                  />
                </dd>
              </div>
              <div>
                <dt class="text-muted-foreground text-xs">
                  {{ t('Service URL') }}
                </dt>
                <dd class="break-all">
                  <a
                    v-if="url"
                    :href="url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="text-primary inline-flex items-center gap-1 underline-offset-4 hover:underline"
                    data-test="ai-session-details-url"
                  >{{ r.service_url }}<ExternalLink class="size-3.5 shrink-0" /></a>
                  <span
                    v-else
                    data-test="ai-session-details-url-text"
                  >{{ r.service_url || t('N/A') }}</span>
                </dd>
              </div>
              <div>
                <dt class="text-muted-foreground text-xs">
                  {{ t('Detection Method') }}
                </dt>
                <dd>
                  <ToneBadge
                    v-if="detection"
                    tone="info"
                    :label="detection"
                    variant="chip"
                    data-test="ai-session-details-detection"
                  />
                  <span v-else>{{ t('N/A') }}</span>
                </dd>
              </div>
              <div>
                <dt class="text-muted-foreground text-xs">
                  {{ t('Detection Confidence') }}
                </dt>
                <dd>
                  <Meter
                    :value="confidence"
                    data-test="ai-session-details-confidence"
                  />
                </dd>
              </div>
            </dl>
          </DetailSection>
          <DetailSection :title="t('User Information')">
            <DescriptionList :items="userInfo" />
          </DetailSection>
          <DetailSection :title="t('Session Timeline')">
            <DescriptionList :items="timeline" />
          </DetailSection>
          <DetailSection :title="t('Record Information')">
            <DescriptionList :items="record" />
          </DetailSection>
        </div>

        <DetailSection
          :title="`${t('Risk Factors')} (${factors.length})`"
          data-test="ai-session-details-factors"
        >
          <ol
            v-if="factors.length"
            class="space-y-2"
          >
            <li
              v-for="(x, i) in factors"
              :key="i"
              class="text-sm"
            >
              <div class="text-muted-foreground text-xs">
                {{ t('Risk Factor #{n}', { n: i + 1 }) }}
              </div>
              <div class="break-words">
                {{ x }}
              </div>
            </li>
          </ol>
          <p
            v-else
            class="text-muted-foreground flex items-center gap-2 text-sm"
          >
            <ShieldCheck class="size-4" />
            {{ t('No specific risk factors identified') }}
          </p>
        </DetailSection>

        <DetailSection :title="t('Activity Summary')">
          <div class="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div
              v-for="s in summary"
              :key="s.key"
              class="text-center"
              :data-test="`ai-session-details-summary-${s.key}`"
            >
              <div class="text-2xl font-semibold tabular-nums">
                {{ s.value }}
              </div>
              <div class="text-muted-foreground text-xs">
                {{ s.label }}
              </div>
            </div>
          </div>
        </DetailSection>
      </div>
      <DialogFooter class="gap-2 sm:justify-between">
        <Button
          variant="outline"
          data-test="ai-session-details-export"
          @click="r && emit('export', r)"
        >
          <Download class="size-4" />
          {{ t('Export Data') }}
        </Button>
        <div class="flex gap-2">
          <Button
            v-if="r?.session_id"
            variant="outline"
            data-test="ai-session-details-view-session"
            @click="viewSession"
          >
            <ExternalLink class="size-4" />
            {{ t('View Full Session') }}
          </Button>
          <Button
            data-test="ai-session-details-close"
            @click="open = false"
          >
            {{ t('Close') }}
          </Button>
        </div>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
