<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDown, Sparkles } from 'lucide-vue-next'
import SectionCard from '@/components/app/SectionCard.vue'
import ToneBadge from '@/components/app/ToneBadge.vue'
import type { MonitorSessionDetail } from '@/api/sessionMonitor'
import { enc } from '@/api/util'
import { dateTimeSeconds } from '@/lib/format'
import { sessionStatusTones, severityTones } from '@/lib/tones'
import FindingList from './FindingList.vue'
import { durationParts, findings, highestSeverity, str, type Analysis } from './sessionView'

/** Side panel (inv §2.3): facts, then the analysis sections (all collapsible; Summary open). */
const props = defineProps<{ detail: MonitorSessionDetail; analysis: Analysis | null }>()
const { t } = useI18n()

const ongoing = computed(() => ['active', 'processing'].includes(String(props.detail.status ?? '').toLowerCase()))
const start = computed(() => props.detail.start_time || props.detail.createdAt)
const duration = computed(() => {
  const p = durationParts(start.value, props.detail.end_time)
  if (!p) return ongoing.value ? t('In progress') : ''
  if (p.h) return t('sm-duration-hms', p)
  if (p.m) return t('sm-duration-ms', p)
  return t('sm-duration-s', p)
})
const email = computed(() => str(props.detail.email))
const device = computed(() => str(props.detail.deviceTitle) || str(props.detail.deviceId))

const summary = computed(() => str(props.analysis?.sessionSummary))
const assessment = computed(() => str(props.analysis?.overallAssessment))
const threats = computed(() => findings(props.analysis?.potentialSecurityThreats))
const issues = computed(() => findings(props.analysis?.potentialItIssues))
const topThreat = computed(() => highestSeverity(threats.value))
const topIssue = computed(() => highestSeverity(issues.value))
const hasAnalysis = computed(
  () => !!(summary.value || assessment.value || threats.value.length || issues.value.length),
)
</script>

<template>
  <div class="flex min-w-0 flex-col gap-4">
    <SectionCard
      :title="t('Session Details')"
      data-test="sv-facts"
    >
      <dl class="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        <div class="min-w-0">
          <dt class="text-xs text-muted-foreground">
            {{ t('User') }}
          </dt>
          <dd class="truncate text-sm">
            <RouterLink
              v-if="email"
              :to="`/Profile/${enc(email)}`"
              :title="t('Open profile')"
              class="text-primary underline-offset-4 hover:underline"
              data-test="sv-user-link"
            >
              {{ email }}
            </RouterLink>
            <span v-else>—</span>
          </dd>
        </div>
        <div class="min-w-0">
          <dt class="text-xs text-muted-foreground">
            {{ t('Device') }}
          </dt>
          <dd
            class="truncate text-sm"
            data-test="sv-device"
          >
            {{ device || '—' }}
          </dd>
        </div>
        <div class="min-w-0">
          <dt class="text-xs text-muted-foreground">
            {{ t('Status') }}
          </dt>
          <dd class="text-sm">
            <ToneBadge
              :map="sessionStatusTones"
              :value="detail.status"
              data-test="sv-status"
            />
          </dd>
        </div>
        <div class="min-w-0">
          <dt class="text-xs text-muted-foreground">
            {{ t('Started') }}
          </dt>
          <dd
            class="truncate text-sm"
            data-test="sv-start"
          >
            {{ dateTimeSeconds(start) || '—' }}
          </dd>
        </div>
        <div class="min-w-0">
          <dt class="text-xs text-muted-foreground">
            {{ t('Duration') }}
          </dt>
          <dd
            class="truncate text-sm"
            data-test="sv-duration"
          >
            {{ duration || '—' }}
          </dd>
        </div>
      </dl>
    </SectionCard>

    <div
      v-if="!hasAnalysis"
      class="flex items-center gap-2 rounded-xl border bg-card px-5 py-4 text-sm text-muted-foreground"
      data-test="sv-no-analysis"
    >
      <Sparkles class="size-4 shrink-0" />
      {{ ongoing ? t('This session is still being processed') : t('No analysis yet') }}
    </div>

    <div
      v-else
      class="flex flex-col divide-y overflow-hidden rounded-xl border bg-card"
      data-test="sv-analysis"
    >
      <details
        v-if="summary"
        open
        class="group"
        data-test="sv-summary"
      >
        <summary class="flex cursor-pointer list-none items-center gap-2 px-5 py-3 text-[15px] font-semibold hover:bg-muted/40">
          {{ t('Session Summary') }}
          <ChevronDown class="ms-auto size-4 transition-transform group-open:rotate-180" />
        </summary>
        <p class="max-h-[500px] overflow-y-auto px-5 pb-4 text-sm whitespace-pre-line">
          {{ summary }}
        </p>
      </details>

      <details
        v-if="threats.length"
        class="group"
        data-test="sv-threats"
      >
        <summary class="flex cursor-pointer list-none items-center gap-2 px-5 py-3 text-[15px] font-semibold hover:bg-muted/40">
          {{ t('Potential Security Threats') }}
          <span class="text-xs font-normal text-muted-foreground">({{ threats.length }})</span>
          <ToneBadge
            :map="severityTones"
            :value="topThreat"
            variant="chip"
            class="ms-auto"
            data-test="sv-threats-top"
          />
          <ChevronDown class="size-4 transition-transform group-open:rotate-180" />
        </summary>
        <div class="max-h-[500px] overflow-y-auto px-5 pb-4">
          <FindingList
            :items="threats"
            mitre
            data-test="sv-threat"
          />
        </div>
      </details>

      <details
        v-if="issues.length"
        class="group"
        data-test="sv-issues"
      >
        <summary class="flex cursor-pointer list-none items-center gap-2 px-5 py-3 text-[15px] font-semibold hover:bg-muted/40">
          {{ t('Potential IT Issues') }}
          <span class="text-xs font-normal text-muted-foreground">({{ issues.length }})</span>
          <ToneBadge
            :map="severityTones"
            :value="topIssue"
            variant="chip"
            class="ms-auto"
            data-test="sv-issues-top"
          />
          <ChevronDown class="size-4 transition-transform group-open:rotate-180" />
        </summary>
        <div class="max-h-[500px] overflow-y-auto px-5 pb-4">
          <FindingList
            :items="issues"
            data-test="sv-issue"
          />
        </div>
      </details>

      <details
        v-if="assessment"
        class="group"
        data-test="sv-assessment"
      >
        <summary class="flex cursor-pointer list-none items-center gap-2 px-5 py-3 text-[15px] font-semibold hover:bg-muted/40">
          {{ t('Overall Assessment') }}
          <ChevronDown class="ms-auto size-4 transition-transform group-open:rotate-180" />
        </summary>
        <p class="max-h-[500px] overflow-y-auto px-5 pb-4 text-sm whitespace-pre-line">
          {{ assessment }}
        </p>
      </details>
    </div>
  </div>
</template>
