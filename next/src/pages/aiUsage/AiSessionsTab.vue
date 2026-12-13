<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ColumnDef } from '@tanstack/vue-table'
import { Activity, Download, Eye, RefreshCw } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import DataTable from '@/components/app/DataTable.vue'
import PluginGate from '@/components/app/PluginGate.vue'
import ToneBadge from '@/components/app/ToneBadge.vue'
import { listAiSessions, type AiUsageSession } from '@/api/aiUsage'
import { saveBlob } from '@/lib/download'
import { enumOptions, serviceTypeTones, severityTones } from '@/lib/tones'
import { useSessionStore } from '@/stores/session'
import AiErrorAlert from './AiErrorAlert.vue'
import AiFilterSelect from './AiFilterSelect.vue'
import AiServiceChip from './AiServiceChip.vue'
import AiSessionDialog from './AiSessionDialog.vue'
import SessionLink from './SessionLink.vue'
import { useFindings } from './useFindings'
import {
  FULL_TIME,
  PAGE_SIZES,
  SHORT_TIME,
  durationSeconds,
  exportFileName,
  exportPayload,
  fmtTime,
  formatDuration,
  interactionTone,
  sortableOf,
  userOf,
  deviceOf,
  withCurrent,
  type AiPageData,
} from './state'

const ps = defineModel<AiPageData>({ required: true })
const props = defineProps<{ serviceOptions: { value: string; label: string }[] }>()
const { t } = useI18n()
const session = useSessionStore()

const f = useFindings({
  tab: 'sessions',
  ps,
  errorKey: 'Could not load AI usage sessions',
  fetch: async (q) => {
    const r = await listAiSessions(q)
    return { rows: r.sessions ?? [], count: Number(r.count) || 0 }
  },
  sample: (r: AiUsageSession) => ({
    service: r.ai_service_name, userEmail: userOf(r.session), risk: r.risk_level, type: r.service_type, detected: r.first_detected,
  }),
})
const { query, rows, total, errorText, gateError, filters, setFilter, state, onState } = f

/** A stored value missing from the registry stays selectable, so it can be seen and cleared. */
const services = computed(() => withCurrent(props.serviceOptions, filters.value.ai_service))

const sortable = sortableOf('sessions')
const col = (id: string, header: string, accessorKey?: string): ColumnDef<AiUsageSession> => ({
  id,
  ...(accessorKey ? { accessorKey } : { accessorFn: () => '' }),
  header,
  enableSorting: sortable.includes(id),
})
const columns = computed<ColumnDef<AiUsageSession>[]>(() => [
  col('first_detected', t('Detected'), 'first_detected'),
  col('user', t('User')),
  col('device', t('Device')),
  col('ai_service_name', t('AI Service'), 'ai_service_name'),
  col('service_type', t('Service Type'), 'service_type'),
  col('interaction_count', t('Interactions'), 'interaction_count'),
  col('duration', t('Duration')),
  col('risk_level', t('Risk Level'), 'risk_level'),
  col('session', t('Session')),
  col('actions', t('Actions')),
])

const detail = ref<AiUsageSession>()
const detailOpen = ref(false)
function view(r: AiUsageSession) {
  detail.value = r
  detailOpen.value = true
}

function exportSession(r: AiUsageSession) {
  try {
    const blob = new Blob([JSON.stringify(exportPayload(r, session.email), null, 2)], { type: 'application/json' })
    saveBlob(blob, exportFileName(r))
    toast.success(t('Session data exported successfully'), { duration: 2000 })
  } catch (e) {
    toast.error(t('ai-export-failed', { message: (e as Error)?.message ?? String(e) }), { duration: 2000 })
  }
}
</script>

<template>
  <PluginGate
    plugin="session-monitor"
    :display-name="t('Session monitoring')"
    :error="gateError"
    data-test="ai-sessions-gate"
  >
    <div data-test="ai-sessions-tab">
      <DataTable
        :columns="columns"
        :data="rows"
        mode="server"
        :total="total"
        :loading="query.isFetching.value"
        :page-size-options="PAGE_SIZES"
        :row-key="(r) => String(r.id)"
        :state="state"
        :empty-text="errorText ? '' : t('No AI usage sessions found')"
        data-test="ai-sessions"
        @update:state="onState"
        @row-click="view"
      >
        <template #toolbar>
          <div class="mb-3 flex flex-wrap items-end gap-3">
            <AiFilterSelect
              :model-value="filters.ai_service"
              :label="t('AI Service')"
              :options="services"
              :disabled="!services.length"
              data-test="ai-sessions-filter-service"
              @update:model-value="(v) => setFilter('ai_service', v)"
            />
            <AiFilterSelect
              :model-value="filters.service_type"
              :label="t('Service Type')"
              :options="enumOptions(serviceTypeTones, t)"
              data-test="ai-sessions-filter-type"
              @update:model-value="(v) => setFilter('service_type', v as AiPageData['sessionFilters']['service_type'])"
            />
            <AiFilterSelect
              :model-value="filters.risk_level"
              :label="t('Risk Level')"
              :options="enumOptions(severityTones, t)"
              data-test="ai-sessions-filter-risk"
              @update:model-value="(v) => setFilter('risk_level', v as AiPageData['sessionFilters']['risk_level'])"
            />
            <Button
              variant="outline"
              data-test="ai-sessions-refresh"
              @click="query.refetch()"
            >
              <RefreshCw class="size-4" />
              {{ t('Refresh') }}
            </Button>
          </div>
          <AiErrorAlert
            v-if="errorText"
            :text="errorText"
            data-test="ai-sessions-error"
            @retry="query.refetch()"
          />
        </template>

        <template #cell-first_detected="{ row }">
          <span
            :title="fmtTime(row.first_detected, FULL_TIME)"
            class="whitespace-nowrap"
          >{{ fmtTime(row.first_detected, SHORT_TIME) }}</span>
        </template>
        <template #cell-user="{ row }">
          {{ userOf(row.session) || t('N/A') }}
        </template>
        <template #cell-device="{ row }">
          {{ deviceOf(row.session) || t('N/A') }}
        </template>
        <template #cell-ai_service_name="{ row }">
          <AiServiceChip
            :name="row.ai_service_name"
            icon
          />
        </template>
        <template #cell-service_type="{ row }">
          <ToneBadge
            :map="serviceTypeTones"
            :value="row.service_type"
            variant="chip"
            data-test="ai-sessions-type"
          />
        </template>
        <template #cell-interaction_count="{ row }">
          <span :title="t('{n} interactions detected', { n: Number(row.interaction_count) || 0 })">
            <ToneBadge
              :tone="interactionTone(row.interaction_count)"
              :icon="Activity"
              :label="String(Number(row.interaction_count) || 0)"
              variant="chip"
              data-test="ai-sessions-interactions"
            />
          </span>
        </template>
        <template #cell-duration="{ row }">
          <span class="whitespace-nowrap">{{ formatDuration(durationSeconds(row.first_detected, row.last_detected), t) }}</span>
        </template>
        <template #cell-risk_level="{ row }">
          <ToneBadge
            :map="severityTones"
            :value="row.risk_level"
            variant="chip"
            data-test="ai-sessions-risk"
          />
        </template>
        <template #cell-session="{ row }">
          <SessionLink :id="row.session_id" />
        </template>
        <template #cell-actions="{ row }">
          <div class="flex gap-1">
            <Button
              variant="ghost"
              size="icon"
              :aria-label="t('View Details')"
              :title="t('View Details')"
              data-test="ai-sessions-view"
              @click.stop="view(row)"
            >
              <Eye class="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              :aria-label="t('Export Session Data')"
              :title="t('Export Session Data')"
              data-test="ai-sessions-export"
              @click.stop="exportSession(row)"
            >
              <Download class="size-4" />
            </Button>
          </div>
        </template>
      </DataTable>

      <AiSessionDialog
        v-model:open="detailOpen"
        :row="detail"
        @export="exportSession"
      />
    </div>
  </PluginGate>
</template>
