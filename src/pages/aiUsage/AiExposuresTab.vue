<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ColumnDef } from '@tanstack/vue-table'
import { Eye, RefreshCw } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import DataTable from '@/components/app/DataTable.vue'
import Meter from '@/components/app/Meter.vue'
import PluginGate from '@/components/app/PluginGate.vue'
import RangeSlider from '@/components/app/RangeSlider.vue'
import ToneBadge from '@/components/app/ToneBadge.vue'
import { listAiExposures, type AiSensitiveExposure, confidencePct } from '@/api/aiUsage'
import { dataTypeTones, enumOptions, exposureMethodTones, severityTones } from '@/lib/tones'
import AiErrorAlert from './AiErrorAlert.vue'
import AiExposureDialog from './AiExposureDialog.vue'
import AiFilterSelect from './AiFilterSelect.vue'
import AiServiceChip from './AiServiceChip.vue'
import SessionLink from './SessionLink.vue'
import { useFindings } from './useFindings'
import { fmtTime } from '@/lib/format'
import { FULL_TIME, PAGE_SIZES, SHORT_TIME, sortableOf, userOf, withCurrent, type AiPageData } from './state'

const ps = defineModel<AiPageData>({ required: true })
const props = defineProps<{ serviceOptions: { value: string; label: string }[] }>()
const { t } = useI18n()

const { query, rows, total, errorText, gateError, filters, setFilter, state, onState } = useFindings({
  tab: 'exposures',
  ps,
  errorKey: 'Could not load sensitive exposures',
  fetch: async (q) => {
    const r = await listAiExposures(q)
    return { rows: r.exposures ?? [], count: Number(r.count) || 0 }
  },
  sample: (r: AiSensitiveExposure) => ({
    service: r.ai_service, userEmail: userOf(r.session), risk: r.risk_level, type: r.data_type, detected: r.detected_at,
    method: r.exposure_method,
  }),
})

const services = computed(() => withCurrent(props.serviceOptions, filters.value.ai_service))
type EF = AiPageData['exposureFilters']

const sortable = sortableOf('exposures')
const col = (id: string, header: string, accessorKey?: string): ColumnDef<AiSensitiveExposure> => ({
  id,
  ...(accessorKey ? { accessorKey } : { accessorFn: () => '' }),
  header,
  enableSorting: sortable.includes(id),
})
const columns = computed<ColumnDef<AiSensitiveExposure>[]>(() => [
  col('detected_at', t('Detected'), 'detected_at'),
  col('data_type', t('Data Type'), 'data_type'),
  col('ai_service', t('AI Service'), 'ai_service'),
  col('exposure_method', t('Exposure Method'), 'exposure_method'),
  col('risk_level', t('Risk Level'), 'risk_level'),
  col('confidence', t('Confidence'), 'confidence'),
  col('session', t('Session')),
  col('actions', t('Actions')),
])

const detail = ref<AiSensitiveExposure>()
const detailOpen = ref(false)
function view(r: AiSensitiveExposure) {
  detail.value = r
  detailOpen.value = true
}
</script>

<template>
  <PluginGate
    plugin="session-monitor"
    :display-name="t('Session monitoring')"
    :error="gateError"
    data-test="ai-exposures-gate"
  >
    <div data-test="ai-exposures-tab">
      <DataTable
        :columns="columns"
        :data="rows"
        mode="server"
        :total="total"
        :loading="query.isFetching.value"
        :page-size-options="PAGE_SIZES"
        :row-key="(r) => String(r.id)"
        :state="state"
        :empty-text="errorText ? '' : t('No sensitive exposures found')"
        data-test="ai-exposures"
        @update:state="onState"
        @row-click="view"
      >
        <template #toolbar>
          <div class="mb-3 flex flex-wrap items-end gap-3">
            <AiFilterSelect
              :model-value="filters.data_type"
              :label="t('Data Type')"
              :options="enumOptions(dataTypeTones, t)"
              data-test="ai-exposures-filter-type"
              @update:model-value="(v) => setFilter('data_type', v as EF['data_type'])"
            />
            <AiFilterSelect
              :model-value="filters.ai_service"
              :label="t('AI Service')"
              :options="services"
              :disabled="!services.length"
              data-test="ai-exposures-filter-service"
              @update:model-value="(v) => setFilter('ai_service', v)"
            />
            <AiFilterSelect
              :model-value="filters.exposure_method"
              :label="t('Exposure Method')"
              :options="enumOptions(exposureMethodTones, t)"
              data-test="ai-exposures-filter-method"
              @update:model-value="(v) => setFilter('exposure_method', v as EF['exposure_method'])"
            />
            <div class="flex w-64 flex-col gap-1">
              <span class="text-muted-foreground text-xs font-medium">{{ t('Confidence Range') }}</span>
              <RangeSlider
                :model-value="filters.confidence"
                :min="0"
                :max="100"
                data-test="ai-exposures-filter-confidence"
                class="h-9"
                @update:model-value="(v) => setFilter('confidence', v)"
              />
            </div>
            <Button
              variant="outline"
              data-test="ai-exposures-refresh"
              @click="query.refetch()"
            >
              <RefreshCw class="size-4" />
              {{ t('Refresh') }}
            </Button>
          </div>
          <AiErrorAlert
            v-if="errorText"
            :text="errorText"
            data-test="ai-exposures-error"
            @retry="query.refetch()"
          />
        </template>

        <template #cell-detected_at="{ row }">
          <span
            :title="fmtTime(row.detected_at, FULL_TIME)"
            class="whitespace-nowrap"
          >{{ fmtTime(row.detected_at, SHORT_TIME) }}</span>
        </template>
        <template #cell-data_type="{ row }">
          <ToneBadge
            :map="dataTypeTones"
            :value="row.data_type"
            variant="chip"
            data-test="ai-exposures-type"
          />
        </template>
        <template #cell-ai_service="{ row }">
          <AiServiceChip :name="row.ai_service" />
        </template>
        <template #cell-exposure_method="{ row }">
          <ToneBadge
            :map="exposureMethodTones"
            :value="row.exposure_method"
            variant="chip"
            data-test="ai-exposures-method"
          />
        </template>
        <template #cell-risk_level="{ row }">
          <ToneBadge
            :map="severityTones"
            :value="row.risk_level"
            variant="chip"
            data-test="ai-exposures-risk"
          />
        </template>
        <template #cell-confidence="{ row }">
          <Meter
            :value="confidencePct(row.confidence)"
            data-test="ai-exposures-confidence"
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
            data-test="ai-exposures-view"
            @click.stop="view(row)"
          >
            <Eye class="size-4" />
          </Button>
        </template>
      </DataTable>

      <AiExposureDialog
        v-model:open="detailOpen"
        :row="detail"
      />
    </div>
  </PluginGate>
</template>
