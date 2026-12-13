<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ColumnDef } from '@tanstack/vue-table'
import { Eye, EyeOff, RefreshCw, Sparkle } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import DataTable from '@/components/app/DataTable.vue'
import PluginGate from '@/components/app/PluginGate.vue'
import ToneBadge from '@/components/app/ToneBadge.vue'
import TruncateCell from '@/components/app/TruncateCell.vue'
import { listAiPrompts, type AiPromptAnalysis } from '@/api/aiUsage'
import { complianceTones, enumOptions, promptTypeTones, severityTones } from '@/lib/tones'
import AiErrorAlert from './AiErrorAlert.vue'
import AiFilterSelect from './AiFilterSelect.vue'
import AiPromptDialog from './AiPromptDialog.vue'
import AiServiceChip from './AiServiceChip.vue'
import SessionLink from './SessionLink.vue'
import { useFindings } from './useFindings'
import { fmtTime, dbBool } from '@/lib/format'
import { FULL_TIME, PAGE_SIZES, SHORT_TIME, sortableOf, userOf, withCurrent, type AiPageData } from './state'

const ps = defineModel<AiPageData>({ required: true })
const props = defineProps<{ serviceOptions: { value: string; label: string }[] }>()
const { t } = useI18n()

const { query, rows, total, errorText, gateError, filters, setFilter, state, onState } = useFindings({
  tab: 'prompts',
  ps,
  errorKey: 'Could not load prompt analysis',
  fetch: async (q) => {
    const r = await listAiPrompts(q)
    return { rows: r.analyses ?? [], count: Number(r.count) || 0 }
  },
  // No prompt summary or reasoning in the context (user-authored content).
  sample: (r: AiPromptAnalysis) => ({
    service: r.ai_service, userEmail: userOf(r.session), risk: r.risk_level, type: r.prompt_type, detected: r.detected_at,
    compliance: r.policy_compliance,
  }),
})

const services = computed(() => withCurrent(props.serviceOptions, filters.value.ai_service))
type PF = AiPageData['promptFilters']
// Tri-state, sent as 'true'/'false' and omitted when "All" (ruling B9).
const sensitiveOptions = computed(() => [
  { value: 'true', label: t('With sensitive data') },
  { value: 'false', label: t('Without sensitive data') },
])

const sortable = sortableOf('prompts')
const col = (id: string, header: string, accessorKey?: string): ColumnDef<AiPromptAnalysis> => ({
  id,
  ...(accessorKey ? { accessorKey } : { accessorFn: () => '' }),
  header,
  enableSorting: sortable.includes(id),
})
const columns = computed<ColumnDef<AiPromptAnalysis>[]>(() => [
  col('detected_at', t('Detected'), 'detected_at'),
  col('ai_service', t('AI Service'), 'ai_service'),
  col('user', t('User')),
  col('prompt_summary', t('Prompt Summary')),
  col('prompt_type', t('Type'), 'prompt_type'),
  col('risk_level', t('Risk'), 'risk_level'),
  col('policy_compliance', t('Compliance'), 'policy_compliance'),
  col('contains_sensitive_data', t('Sensitive'), 'contains_sensitive_data'),
  col('session', t('Session')),
  col('actions', t('Actions')),
])

const detail = ref<AiPromptAnalysis>()
const detailOpen = ref(false)
function view(r: AiPromptAnalysis) {
  detail.value = r
  detailOpen.value = true
}
</script>

<template>
  <PluginGate
    plugin="session-monitor"
    :display-name="t('Session monitoring')"
    :error="gateError"
    data-test="ai-prompts-gate"
  >
    <div data-test="ai-prompts-tab">
      <DataTable
        :columns="columns"
        :data="rows"
        mode="server"
        :total="total"
        :loading="query.isFetching.value"
        :page-size-options="PAGE_SIZES"
        :row-key="(r) => String(r.id)"
        :state="state"
        :empty-text="errorText ? '' : t('No prompt analysis found')"
        data-test="ai-prompts"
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
              data-test="ai-prompts-filter-service"
              @update:model-value="(v) => setFilter('ai_service', v)"
            />
            <AiFilterSelect
              :model-value="filters.prompt_type"
              :label="t('Prompt Type')"
              :options="enumOptions(promptTypeTones, t)"
              data-test="ai-prompts-filter-type"
              @update:model-value="(v) => setFilter('prompt_type', v as PF['prompt_type'])"
            />
            <AiFilterSelect
              :model-value="filters.policy_compliance"
              :label="t('Compliance')"
              :options="enumOptions(complianceTones, t)"
              data-test="ai-prompts-filter-compliance"
              @update:model-value="(v) => setFilter('policy_compliance', v as PF['policy_compliance'])"
            />
            <AiFilterSelect
              :model-value="filters.contains_sensitive_data"
              :label="t('Sensitive Data')"
              :options="sensitiveOptions"
              data-test="ai-prompts-filter-sensitive"
              @update:model-value="(v) => setFilter('contains_sensitive_data', v as PF['contains_sensitive_data'])"
            />
            <Button
              variant="outline"
              data-test="ai-prompts-refresh"
              @click="query.refetch()"
            >
              <RefreshCw class="size-4" />
              {{ t('Refresh') }}
            </Button>
          </div>
          <AiErrorAlert
            v-if="errorText"
            :text="errorText"
            data-test="ai-prompts-error"
            @retry="query.refetch()"
          />
        </template>

        <template #cell-detected_at="{ row }">
          <span
            :title="fmtTime(row.detected_at, FULL_TIME)"
            class="whitespace-nowrap"
          >{{ fmtTime(row.detected_at, SHORT_TIME) }}</span>
        </template>
        <template #cell-ai_service="{ row }">
          <AiServiceChip :name="row.ai_service" />
        </template>
        <template #cell-user="{ row }">
          {{ userOf(row.session) || t('N/A') }}
        </template>
        <template #cell-prompt_summary="{ row }">
          <TruncateCell
            :text="row.prompt_summary"
            :empty="t('No summary available')"
            data-test="ai-prompts-summary"
          />
        </template>
        <template #cell-prompt_type="{ row }">
          <ToneBadge
            :map="promptTypeTones"
            :value="row.prompt_type"
            variant="chip"
            data-test="ai-prompts-type"
          />
        </template>
        <template #cell-risk_level="{ row }">
          <ToneBadge
            :map="severityTones"
            :value="row.risk_level"
            variant="chip"
            data-test="ai-prompts-risk"
          />
        </template>
        <template #cell-policy_compliance="{ row }">
          <ToneBadge
            :map="complianceTones"
            :value="row.policy_compliance"
            variant="chip"
            data-test="ai-prompts-compliance"
          />
        </template>
        <template #cell-contains_sensitive_data="{ row }">
          <ToneBadge
            :tone="dbBool(row.contains_sensitive_data) ? 'warn' : 'neutral'"
            :icon="dbBool(row.contains_sensitive_data) ? EyeOff : Sparkle"
            :label="dbBool(row.contains_sensitive_data) ? t('Sensitive') : t('Clean')"
            variant="chip"
            data-test="ai-prompts-sensitive"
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
            data-test="ai-prompts-view"
            @click.stop="view(row)"
          >
            <Eye class="size-4" />
          </Button>
        </template>
      </DataTable>

      <AiPromptDialog
        v-model:open="detailOpen"
        :row="detail"
      />
    </div>
  </PluginGate>
</template>
