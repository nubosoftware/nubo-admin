<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import DescriptionList from '@/components/app/DescriptionList.vue'
import Meter from '@/components/app/Meter.vue'
import ToneBadge from '@/components/app/ToneBadge.vue'
import { dataTypeTones, exposureMethodTones, lookupTone, severityTones, type EnumMap } from '@/lib/tones'
import AiServiceChip from './AiServiceChip.vue'
import DetailSection from './DetailSection.vue'
import FindingDialog from './FindingDialog.vue'
import SessionLink from './SessionLink.vue'
import { fmtTime } from '@/lib/format'
import { confidencePct, type AiSensitiveExposure } from '@/api/aiUsage'
import { FULL_TIME, MEDIUM_TIME, deviceOf, userOf } from './state'

/** "Sensitive Exposure Details" (inv §3D). */
const props = defineProps<{ row?: AiSensitiveExposure }>()
const open = defineModel<boolean>('open', { required: true })
const { t } = useI18n()

const r = computed(() => props.row)
const label = (map: EnumMap, v: unknown) => {
  const hit = lookupTone(map, v)
  return hit.raw ?? t(hit.labelKey)
}
const risk = computed(() => t('{risk} risk', { risk: label(severityTones, r.value?.risk_level) }))
const confidence = computed(() => confidencePct(r.value?.confidence))
const user = computed(() => [
  { label: t('User'), value: userOf(r.value?.session) },
  { label: t('Device'), value: deviceOf(r.value?.session) },
  { label: t('Domain'), value: r.value?.maindomain },
])
const timeline = computed(() => [
  { label: t('Detected At'), value: fmtTime(r.value?.detected_at, FULL_TIME) },
  { label: t('Created'), value: fmtTime(r.value?.createdAt, MEDIUM_TIME) },
  { label: t('Updated'), value: fmtTime(r.value?.updatedAt, MEDIUM_TIME) },
])
const details = computed(() => [
  { key: 'confidence', label: t('Confidence'), value: confidence.value === null ? t('N/A') : `${Math.round(confidence.value)}%` },
  { key: 'risk', label: t('Risk Level'), value: label(severityTones, r.value?.risk_level) },
  { key: 'type', label: t('Data Type'), value: label(dataTypeTones, r.value?.data_type) },
])
const RECOMMENDATIONS = ['ai-recommendation-1', 'ai-recommendation-2', 'ai-recommendation-3', 'ai-recommendation-4']
</script>

<template>
  <FindingDialog
    v-model:open="open"
    :title="t('Sensitive Exposure Details')"
    :description="r?.ai_service"
    :session-id="r?.session_id"
    data-test="ai-exposure-details"
  >
    <template v-if="r">
      <div class="flex flex-wrap items-center gap-2">
        <ToneBadge
          :map="dataTypeTones"
          :value="r.data_type"
          variant="chip"
          data-test="ai-exposure-details-type"
        />
        <ToneBadge
          :map="severityTones"
          :value="r.risk_level"
          :label="risk"
          variant="chip"
        />
        <ToneBadge
          :map="exposureMethodTones"
          :value="r.exposure_method"
          variant="chip"
        />
        <AiServiceChip :name="r.ai_service" />
      </div>
      <div class="grid gap-5 md:grid-cols-2">
        <DetailSection :title="t('Exposure Information')">
          <dl class="space-y-3 text-sm">
            <div>
              <dt class="text-muted-foreground text-xs">
                {{ t('Detected At') }}
              </dt>
              <dd>{{ fmtTime(r.detected_at, FULL_TIME) || t('N/A') }}</dd>
            </div>
            <div>
              <dt class="text-muted-foreground text-xs">
                {{ t('AI Service') }}
              </dt>
              <dd><AiServiceChip :name="r.ai_service" /></dd>
            </div>
            <div>
              <dt class="text-muted-foreground text-xs">
                {{ t('Session ID') }}
              </dt>
              <dd>
                <SessionLink
                  :id="r.session_id"
                  full
                  data-test="ai-exposure-details-session"
                  @navigate="open = false"
                />
              </dd>
            </div>
            <div>
              <dt class="text-muted-foreground text-xs">
                {{ t('Content Hash') }}
              </dt>
              <dd
                class="font-mono break-all"
                data-test="ai-exposure-details-hash"
              >
                {{ r.content_hash || t('N/A') }}
              </dd>
            </div>
          </dl>
        </DetailSection>
        <DetailSection :title="t('User Information')">
          <DescriptionList :items="user" />
        </DetailSection>
      </div>
      <DetailSection :title="t('Exposure Analysis')">
        <div class="grid gap-4 sm:grid-cols-2">
          <dl class="space-y-3 text-sm">
            <div>
              <dt class="text-muted-foreground text-xs">
                {{ t('Data Type') }}
              </dt>
              <dd>
                <ToneBadge
                  :map="dataTypeTones"
                  :value="r.data_type"
                  variant="chip"
                />
              </dd>
            </div>
            <div>
              <dt class="text-muted-foreground text-xs">
                {{ t('Exposure Method') }}
              </dt>
              <dd>
                <ToneBadge
                  :map="exposureMethodTones"
                  :value="r.exposure_method"
                  variant="chip"
                />
              </dd>
            </div>
            <div>
              <dt class="text-muted-foreground text-xs">
                {{ t('Risk Level') }}
              </dt>
              <dd>
                <ToneBadge
                  :map="severityTones"
                  :value="r.risk_level"
                  variant="chip"
                />
              </dd>
            </div>
          </dl>
          <div>
            <div class="text-muted-foreground mb-2 text-xs">
              {{ t('Detection Confidence') }}
            </div>
            <Meter
              :value="confidence"
              data-test="ai-exposure-details-confidence"
            />
          </div>
        </div>
      </DetailSection>
      <DetailSection :title="t('Timeline')">
        <DescriptionList
          :items="timeline"
          :columns="3"
        />
      </DetailSection>
      <DetailSection :title="t('Mitigation Suggestions')">
        <p
          class="text-sm break-words whitespace-pre-wrap"
          data-test="ai-exposure-details-mitigation"
        >
          {{ r.mitigation_suggested || t('No mitigation suggestions available') }}
        </p>
        <h4 class="mt-4 mb-2 text-xs font-medium">
          {{ t('General Recommendations') }}
        </h4>
        <ul class="text-muted-foreground list-disc space-y-1 ps-5 text-sm">
          <li
            v-for="k in RECOMMENDATIONS"
            :key="k"
          >
            {{ t(k) }}
          </li>
        </ul>
      </DetailSection>
      <DetailSection :title="t('Additional Details')">
        <div class="grid grid-cols-3 gap-4">
          <div
            v-for="d in details"
            :key="d.key"
            class="text-center"
            :data-test="`ai-exposure-details-summary-${d.key}`"
          >
            <div class="text-xl font-semibold">
              {{ d.value }}
            </div>
            <div class="text-muted-foreground text-xs">
              {{ d.label }}
            </div>
          </div>
        </div>
      </DetailSection>
    </template>
  </FindingDialog>
</template>
