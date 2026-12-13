<script setup lang="ts">
import { computed, ref, watch, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useQuery } from '@tanstack/vue-query'
import { CircleAlert, ImageOff, RefreshCw, SearchX, ShieldOff } from 'lucide-vue-next'
import EmptyState from '@/components/app/EmptyState.vue'
import PageHeader from '@/components/app/PageHeader.vue'
import PluginGate from '@/components/app/PluginGate.vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { getSession } from '@/api/sessionMonitor'
import { usePageContext } from '@/composables/usePageContext'
import { errText, httpStatus } from '@/lib/httpError'
import type { PageContextSection } from '@/stores/pageContext'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import FramePlayer from './FramePlayer.vue'
import ProcessingResults from './ProcessingResults.vue'
import SessionAnalysisPanel from './SessionAnalysisPanel.vue'
import {
  extractFrames,
  extractProcessing,
  findings,
  formatFrameTime,
  parseAnalysis,
  sessionTitle,
  sortBySeverity,
  str,
  visibleProcessing,
} from './sessionView'

// Session View (inv §2): replay of a monitored session's recorded screenshots + the AI analysis. Not live.
const PLUGIN = 'session-monitor'
const { t } = useI18n()
const route = useRoute()
const session = useSessionStore()
const ui = useUiStore()

const id = computed(() => {
  const p = route.params.id
  return String((Array.isArray(p) ? p[0] : p) ?? '')
})
const pluginOn = computed(() => session.activePlugins.includes(PLUGIN))
// Same predicate as PluginGate's `require-site-admin`: nothing is fetched or shown for a non-site-admin.
const canView = computed(() => pluginOn.value && session.checkPermission('@/', 'rw'))

const query = useQuery({
  queryKey: computed(() => ['memsy-session', session.mainDomain, id.value]),
  queryFn: () => getSession(id.value),
  // PluginGate contract: never runs without the plugin (or for a non-site-admin).
  enabled: computed(() => canView.value && !!id.value),
})
const detail = computed(() => query.data.value ?? null)

// ---- errors (ruling §2.8-2) ---------------------------------------------------------------------------------
// The detail error never goes to PluginGate: the plugin's own 404 is `{error:'Session not found'}`, so every status is
// handled here (the gate only checks that the plugin is active).
const status = computed(() => httpStatus(query.error.value))
const errorKind = computed<'notFound' | 'otherOrg' | 'other' | null>(() => {
  if (!query.error.value) return null
  if (status.value === 404) return 'notFound'
  if (status.value === 401) return 'otherOrg'
  return 'other'
})
const errorMessage = computed(() => errText(query.error.value, t('Could not load the session')))

// ---- data -------------------------------------------------------------------------------------------------
const analysis = computed(() => parseAnalysis(detail.value?.metadata))
const frames = computed(() => extractFrames(detail.value?.actions))
const processing = computed(() => extractProcessing(detail.value?.processing_results))
const title = computed(() => (canView.value && detail.value ? sessionTitle(detail.value, analysis.value) || t('Session') : t('Session')))
const ongoing = computed(() => ['active', 'processing'].includes(String(detail.value?.status ?? '').toLowerCase()))

const index = ref(0)
const playing = ref(false)
watch(id, () => {
  index.value = 0
  playing.value = false
})
const currentTs = computed(() => (frames.value.length ? (frames.value[index.value]?.ts ?? null) : null))

// "Session" while loading (ruling §2.8-13), then the title.
watchEffect(() =>
  ui.setBreadcrumbs([
    { title: session.productName, to: '/' },
    { title: t('Session Monitor'), to: '/SessionMonitor' },
    { title: title.value },
  ]),
)

// ---- chat context (inv §2.7): the detail stays during playback; playback is its own section ----------------
const threats = computed(() => findings(analysis.value?.potentialSecurityThreats))
const issues = computed(() => findings(analysis.value?.potentialItIssues))
const sev = (v: unknown) => str(v).toLowerCase() || 'unknown'

usePageContext(
  'session',
  (): PageContextSection | undefined => {
    if (!canView.value) return undefined
    if (errorKind.value) {
      const error = errorKind.value === 'other' ? errorMessage.value : errorKind.value
      return { view: 'error', summary: { id: id.value }, error }
    }
    const d = detail.value
    if (!d) return { view: 'loading', summary: { id: id.value } }
    return {
      view: 'detail',
      summary: {
        id: d.id ?? id.value,
        email: d.email ?? null,
        status: d.status ?? null,
        title: title.value,
        summary: str(analysis.value?.sessionSummary) || null,
        assessment: str(analysis.value?.overallAssessment) || null,
        threatCount: threats.value.length,
        issueCount: issues.value.length,
        screenshotCount: frames.value.length,
      },
      items: {
        kind: 'securityThreat',
        total: threats.value.length,
        sample: sortBySeverity(threats.value)
          .slice(0, 10)
          .map((f) => ({ severity: sev(f.severity), description: str(f.description) })),
      },
    }
  },
  { priority: 2 },
)
usePageContext(
  'playback',
  (): PageContextSection | undefined => {
    if (!canView.value || !frames.value.length) return undefined
    const active = visibleProcessing(processing.value, currentTs.value)
      .filter((r) => r.active)
      .slice(0, 5)
      .map((r) => ({ action: r.item.action, timestamp: formatFrameTime(r.item.ts), intent: r.item.intent || null }))
    return {
      view: 'playback',
      summary: {
        index: index.value,
        frame: index.value + 1,
        total: frames.value.length,
        timestamp: currentTs.value === null ? null : formatFrameTime(currentTs.value),
        playing: playing.value,
      },
      items: { kind: 'activeProcessingResult', total: active.length, sample: active },
    }
  },
  { priority: 1 },
)
</script>

<template>
  <div data-test="sv-page">
    <PageHeader :title="title">
      <template #actions>
        <Button
          v-if="canView && detail && ongoing"
          variant="outline"
          size="sm"
          :disabled="query.isFetching.value"
          data-test="sv-refresh"
          @click="query.refetch()"
        >
          <RefreshCw :class="query.isFetching.value && 'animate-spin'" />
          {{ t('Refresh') }}
        </Button>
      </template>
    </PageHeader>
    <PluginGate
      :plugin="PLUGIN"
      require-site-admin
      :display-name="t('Session monitoring')"
      data-test="sv-gate"
    >
      <EmptyState
        v-if="errorKind === 'notFound'"
        :icon="SearchX"
        :title="t('Session not found')"
        data-test="sv-not-found"
      />
      <EmptyState
        v-else-if="errorKind === 'otherOrg'"
        :icon="ShieldOff"
        :title="t('This session belongs to another organization')"
        data-test="sv-other-org"
      />
      <EmptyState
        v-else-if="errorKind === 'other'"
        :icon="CircleAlert"
        :title="t('Could not load the session')"
        :description="errorMessage"
        data-test="sv-error"
      >
        <template #action>
          <Button
            variant="outline"
            :disabled="query.isFetching.value"
            data-test="sv-retry"
            @click="query.refetch()"
          >
            {{ t('Retry') }}
          </Button>
        </template>
      </EmptyState>

      <div
        v-else-if="!detail"
        class="grid gap-4 lg:grid-cols-3"
        data-test="sv-loading-page"
      >
        <Skeleton class="h-96 rounded-xl lg:col-span-2" />
        <div class="flex flex-col gap-4">
          <Skeleton class="h-40 rounded-xl" />
          <Skeleton class="h-52 rounded-xl" />
        </div>
      </div>

      <div
        v-else
        class="grid items-start gap-4 lg:grid-cols-3"
        data-test="sv-layout"
      >
        <div class="flex min-w-0 flex-col gap-4 lg:col-span-2">
          <FramePlayer
            v-if="frames.length"
            :key="id"
            v-model:index="index"
            v-model:playing="playing"
            :frames="frames"
          />
          <div
            v-else
            class="rounded-xl border bg-card"
            data-test="sv-no-frames"
          >
            <EmptyState
              :icon="ImageOff"
              :title="t('No screenshots recorded for this session')"
            />
          </div>
        </div>
        <div class="flex min-w-0 flex-col gap-4">
          <SessionAnalysisPanel
            :detail="detail"
            :analysis="analysis"
          />
          <ProcessingResults
            :items="processing"
            :current-ts="currentTs"
          />
        </div>
      </div>
    </PluginGate>
  </div>
</template>
