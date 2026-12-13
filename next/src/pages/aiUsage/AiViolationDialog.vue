<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { CircleCheck, CircleX } from 'lucide-vue-next'
import DescriptionList from '@/components/app/DescriptionList.vue'
import ToneBadge from '@/components/app/ToneBadge.vue'
import type { AiPolicyViolation } from '@/api/aiUsage'
import { lookupTone, severityTones, violationTypeTones } from '@/lib/tones'
import AiServiceChip from './AiServiceChip.vue'
import DetailSection from './DetailSection.vue'
import FindingDialog from './FindingDialog.vue'
import SessionLink from './SessionLink.vue'
import { fmtTime, dbBool } from '@/lib/format'
import { FULL_TIME, MEDIUM_TIME, deviceOf, listOf, userOf } from './state'

/** "Policy Violation Details" (inv §3B). */
const props = defineProps<{ row?: AiPolicyViolation }>()
const open = defineModel<boolean>('open', { required: true })
const { t } = useI18n()

const r = computed(() => props.row)
const risk = computed(() => {
  const hit = lookupTone(severityTones, r.value?.risk_level)
  return t('{risk} risk', { risk: hit.raw ?? t(hit.labelKey) })
})
const evidence = computed(() => listOf(r.value?.evidence))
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
</script>

<template>
  <FindingDialog
    v-model:open="open"
    :title="t('Policy Violation Details')"
    :description="r?.service_name"
    :session-id="r?.session_id"
    data-test="ai-violation-details"
  >
    <template v-if="r">
      <div class="flex flex-wrap items-center gap-2">
        <ToneBadge
          :map="violationTypeTones"
          :value="r.violation_type"
          variant="chip"
          data-test="ai-violation-details-type"
        />
        <ToneBadge
          :map="severityTones"
          :value="r.risk_level"
          :label="risk"
          variant="chip"
        />
        <ToneBadge
          v-if="r.is_authorized != null"
          :tone="dbBool(r.is_authorized) ? 'ok' : 'bad'"
          :icon="dbBool(r.is_authorized) ? CircleCheck : CircleX"
          :label="dbBool(r.is_authorized) ? t('Authorized') : t('Unauthorized')"
          variant="chip"
        />
        <AiServiceChip :name="r.service_name" />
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
                {{ t('Service Name') }}
              </dt>
              <dd><AiServiceChip :name="r.service_name" /></dd>
            </div>
            <div>
              <dt class="text-muted-foreground text-xs">
                {{ t('Session ID') }}
              </dt>
              <dd>
                <SessionLink
                  :id="r.session_id"
                  full
                  data-test="ai-violation-details-session"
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
      <DetailSection :title="t('Policy Violation Details')">
        <p
          class="text-sm break-words whitespace-pre-wrap"
          data-test="ai-violation-details-text"
        >
          {{ r.policy_violation_details || t('No detailed policy violation information available') }}
        </p>
      </DetailSection>
      <DetailSection
        :title="`${t('Evidence')} (${evidence.length})`"
        data-test="ai-violation-details-evidence"
      >
        <ul
          v-if="evidence.length"
          class="list-disc space-y-1 ps-5 text-sm"
        >
          <li
            v-for="(x, i) in evidence"
            :key="i"
            class="break-words"
          >
            {{ x }}
          </li>
        </ul>
        <p
          v-else
          class="text-muted-foreground text-sm"
        >
          {{ t('No evidence available') }}
        </p>
      </DetailSection>
      <DetailSection :title="t('Timeline')">
        <DescriptionList
          :items="timeline"
          :columns="3"
        />
      </DetailSection>
    </template>
  </FindingDialog>
</template>
