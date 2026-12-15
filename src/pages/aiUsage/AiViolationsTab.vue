<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ColumnDef } from '@tanstack/vue-table'
import { CircleCheck, CircleX, Eye, FileSearch, RefreshCw } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import DataTable from '@/components/app/DataTable.vue'
import PluginGate from '@/components/app/PluginGate.vue'
import ToneBadge from '@/components/app/ToneBadge.vue'
import TruncateCell from '@/components/app/TruncateCell.vue'
import { listAiViolations, type AiPolicyViolation } from '@/api/aiUsage'
import { enumOptions, severityTones, violationTypeTones } from '@/lib/tones'
import AiErrorAlert from './AiErrorAlert.vue'
import AiFilterSelect from './AiFilterSelect.vue'
import AiServiceChip from './AiServiceChip.vue'
import AiViolationDialog from './AiViolationDialog.vue'
import SessionLink from './SessionLink.vue'
import { useFindings } from './useFindings'
import { fmtTime, dbBool } from '@/lib/format'
import { FULL_TIME, PAGE_SIZES, SHORT_TIME, listOf, sortableOf, userOf, withCurrent, type AiPageData } from './state'

const ps = defineModel<AiPageData>({ required: true })
const props = defineProps<{ serviceOptions: { value: string; label: string }[] }>()
const { t } = useI18n()

const { query, rows, total, errorText, gateError, filters, setFilter, state, onState } = useFindings({
  tab: 'violations',
  ps,
  errorKey: 'Could not load policy violations',
  fetch: async (q) => {
    const r = await listAiViolations(q)
    return { rows: r.violations ?? [], count: Number(r.count) || 0 }
  },
  sample: (r: AiPolicyViolation) => ({
    service: r.service_name, userEmail: userOf(r.session), risk: r.risk_level, type: r.violation_type, detected: r.detected_at,
  }),
})

const services = computed(() => withCurrent(props.serviceOptions, filters.value.service_name))
type VF = AiPageData['violationFilters']

const sortable = sortableOf('violations')
const col = (id: string, header: string, accessorKey?: string): ColumnDef<AiPolicyViolation> => ({
  id,
  ...(accessorKey ? { accessorKey } : { accessorFn: () => '' }),
  header,
  enableSorting: sortable.includes(id),
})
// The Authorization column stays; its filter is dropped (ruling 3.8-5).
const columns = computed<ColumnDef<AiPolicyViolation>[]>(() => [
  col('detected_at', t('Detected'), 'detected_at'),
  col('violation_type', t('Violation Type'), 'violation_type'),
  col('service_name', t('Service Name'), 'service_name'),
  col('user', t('User')),
  col('risk_level', t('Risk Level'), 'risk_level'),
  col('is_authorized', t('Authorization')),
  col('evidence', t('Evidence')),
  col('policy_violation_details', t('Policy Details')),
  col('session', t('Session')),
  col('actions', t('Actions')),
])

const detail = ref<AiPolicyViolation>()
const detailOpen = ref(false)
function view(r: AiPolicyViolation) {
  detail.value = r
  detailOpen.value = true
}
</script>

<template>
  <PluginGate
    plugin="session-monitor"
    :display-name="t('Session monitoring')"
    :error="gateError"
    data-test="ai-violations-gate"
  >
    <div data-test="ai-violations-tab">
      <DataTable
        :columns="columns"
        :data="rows"
        mode="server"
        :total="total"
        :loading="query.isFetching.value"
        :page-size-options="PAGE_SIZES"
        :row-key="(r) => String(r.id)"
        :state="state"
        :empty-text="errorText ? '' : t('No policy violations found')"
        data-test="ai-violations"
        @update:state="onState"
        @row-click="view"
      >
        <template #toolbar>
          <div class="mb-3 flex flex-wrap items-end gap-3">
            <AiFilterSelect
              :model-value="filters.violation_type"
              :label="t('Violation Type')"
              :options="enumOptions(violationTypeTones, t)"
              data-test="ai-violations-filter-type"
              @update:model-value="(v) => setFilter('violation_type', v as VF['violation_type'])"
            />
            <AiFilterSelect
              :model-value="filters.service_name"
              :label="t('Service Name')"
              :options="services"
              :disabled="!services.length"
              data-test="ai-violations-filter-service"
              @update:model-value="(v) => setFilter('service_name', v)"
            />
            <AiFilterSelect
              :model-value="filters.risk_level"
              :label="t('Risk Level')"
              :options="enumOptions(severityTones, t)"
              data-test="ai-violations-filter-risk"
              @update:model-value="(v) => setFilter('risk_level', v as VF['risk_level'])"
            />
            <Button
              variant="outline"
              data-test="ai-violations-refresh"
              @click="query.refetch()"
            >
              <RefreshCw class="size-4" />
              {{ t('Refresh') }}
            </Button>
          </div>
          <AiErrorAlert
            v-if="errorText"
            :text="errorText"
            data-test="ai-violations-error"
            @retry="query.refetch()"
          />
        </template>

        <template #cell-detected_at="{ row }">
          <span
            :title="fmtTime(row.detected_at, FULL_TIME)"
            class="whitespace-nowrap"
          >{{ fmtTime(row.detected_at, SHORT_TIME) }}</span>
        </template>
        <template #cell-violation_type="{ row }">
          <ToneBadge
            :map="violationTypeTones"
            :value="row.violation_type"
            variant="chip"
            data-test="ai-violations-type"
          />
        </template>
        <template #cell-service_name="{ row }">
          <AiServiceChip :name="row.service_name" />
        </template>
        <template #cell-user="{ row }">
          {{ userOf(row.session) || t('N/A') }}
        </template>
        <template #cell-risk_level="{ row }">
          <ToneBadge
            :map="severityTones"
            :value="row.risk_level"
            variant="chip"
            data-test="ai-violations-risk"
          />
        </template>
        <template #cell-is_authorized="{ row }">
          <ToneBadge
            v-if="row.is_authorized != null"
            :tone="dbBool(row.is_authorized) ? 'ok' : 'bad'"
            :icon="dbBool(row.is_authorized) ? CircleCheck : CircleX"
            :label="dbBool(row.is_authorized) ? t('Authorized') : t('Unauthorized')"
            variant="chip"
            data-test="ai-violations-auth"
          />
          <span
            v-else
            class="text-muted-foreground"
          >{{ t('N/A') }}</span>
        </template>
        <template #cell-evidence="{ row }">
          <span :title="listOf(row.evidence).map((x) => `• ${x}`).join('\n') || undefined">
            <ToneBadge
              tone="info"
              :icon="FileSearch"
              :label="t('{n} evidence items', { n: listOf(row.evidence).length })"
              variant="chip"
              data-test="ai-violations-evidence"
            />
          </span>
        </template>
        <template #cell-policy_violation_details="{ row }">
          <TruncateCell
            :text="row.policy_violation_details"
            :empty="t('No details available')"
            data-test="ai-violations-details"
          />
        </template>
        <template #cell-session="{ row }">
          <SessionLink :id="row.session_id" />
        </template>
        <template #cell-actions="{ row }">
          <Button
            variant="ghost"
            size="icon"
            :aria-label="t('View Details')"
            :title="t('View Details')"
            data-test="ai-violations-view"
            @click.stop="view(row)"
          >
            <Eye class="size-4" />
          </Button>
        </template>
      </DataTable>

      <AiViolationDialog
        v-model:open="detailOpen"
        :row="detail"
      />
    </div>
  </PluginGate>
</template>
