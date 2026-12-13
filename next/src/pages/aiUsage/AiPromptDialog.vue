<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { EyeOff } from 'lucide-vue-next'
import DescriptionList from '@/components/app/DescriptionList.vue'
import ToneBadge from '@/components/app/ToneBadge.vue'
import type { AiPromptAnalysis } from '@/api/aiUsage'
import { complianceTones, lookupTone, promptTypeTones, severityTones } from '@/lib/tones'
import AiServiceChip from './AiServiceChip.vue'
import DetailSection from './DetailSection.vue'
import FindingDialog from './FindingDialog.vue'
import SessionLink from './SessionLink.vue'
import { fmtTime, dbBool } from '@/lib/format'
import { FULL_TIME, MEDIUM_TIME, deviceOf, listOf, userOf } from './state'

/** "Prompt Analysis Details" (inv §3C). */
const props = defineProps<{ row?: AiPromptAnalysis }>()
const open = defineModel<boolean>('open', { required: true })
const { t } = useI18n()

const r = computed(() => props.row)
const risk = computed(() => {
  const hit = lookupTone(severityTones, r.value?.risk_level)
  return t('{risk} risk', { risk: hit.raw ?? t(hit.labelKey) })
})
const factors = computed(() => listOf(r.value?.risk_factors))
const user = computed(() => [
  { label: t('User'), value: userOf(r.value?.session) },
  { label: t('Device'), value: deviceOf(r.value?.session) },
  { label: t('Domain'), value: r.value?.maindomain },
])
const timeline = computed(() => [
  { label: t('Created'), value: fmtTime(r.value?.createdAt, MEDIUM_TIME) },
  { label: t('Updated'), value: fmtTime(r.value?.updatedAt, MEDIUM_TIME) },
])
</script>

<template>
  <FindingDialog
    v-model:open="open"
    :title="t('Prompt Analysis Details')"
    :description="r?.ai_service"
    :session-id="r?.session_id"
    data-test="ai-prompt-details"
  >
    <template v-if="r">
      <div class="flex flex-wrap items-center gap-2">
        <ToneBadge
          :map="severityTones"
          :value="r.risk_level"
          :label="risk"
          variant="chip"
        />
        <ToneBadge
          :map="complianceTones"
          :value="r.policy_compliance"
          variant="chip"
          data-test="ai-prompt-details-compliance"
        />
        <ToneBadge
          v-if="dbBool(r.contains_sensitive_data)"
          tone="warn"
          :icon="EyeOff"
          :label="t('Contains Sensitive Data')"
          variant="chip"
          data-test="ai-prompt-details-sensitive"
        />
        <AiServiceChip :name="r.ai_service" />
      </div>
      <div class="grid gap-5 md:grid-cols-2">
        <DetailSection :title="t('Basic Information')">
          <dl class="space-y-3 text-sm">
            <div>
              <dt class="text-muted-foreground text-xs">
                {{ t('Detected At') }}
              </dt>
              <dd>{{ fmtTime(r.detected_at, FULL_TIME) || t('N/A') }}</dd>
            </div>
            <div>
              <dt class="text-muted-foreground text-xs">
                {{ t('Prompt Type') }}
              </dt>
              <dd>
                <ToneBadge
                  :map="promptTypeTones"
                  :value="r.prompt_type"
                  variant="chip"
                />
              </dd>
            </div>
            <div>
              <dt class="text-muted-foreground text-xs">
                {{ t('Session ID') }}
              </dt>
              <dd>
                <SessionLink
                  :id="r.session_id"
                  full
                  data-test="ai-prompt-details-session"
                  @navigate="open = false"
                />
              </dd>
            </div>
          </dl>
        </DetailSection>
        <DetailSection :title="t('User Information')">
          <DescriptionList :items="user" />
        </DetailSection>
      </div>
      <DetailSection :title="t('Prompt Summary')">
        <p
          class="text-sm break-words whitespace-pre-wrap"
          data-test="ai-prompt-details-summary"
        >
          {{ r.prompt_summary || t('No summary available') }}
        </p>
      </DetailSection>
      <DetailSection
        :title="t('Risk Factors')"
        data-test="ai-prompt-details-factors"
      >
        <div
          v-if="factors.length"
          class="flex flex-wrap gap-2"
        >
          <ToneBadge
            v-for="(x, i) in factors"
            :key="i"
            tone="alert"
            :label="x"
            variant="chip"
            hide-icon
          />
        </div>
        <p
          v-else
          class="text-muted-foreground text-sm"
        >
          {{ t('No specific risk factors identified') }}
        </p>
      </DetailSection>
      <DetailSection :title="t('Timeline')">
        <DescriptionList :items="timeline" />
      </DetailSection>
      <DetailSection :title="t('AI Analysis Reasoning')">
        <p
          class="text-sm break-words whitespace-pre-wrap"
          data-test="ai-prompt-details-reasoning"
        >
          {{ r.reasoning || t('No detailed reasoning available') }}
        </p>
      </DetailSection>
    </template>
  </FindingDialog>
</template>
