<script setup lang="ts">
import { computed, h, ref, watch } from 'vue'
import type { ColumnDef } from '@tanstack/vue-table'
import { useQuery } from '@tanstack/vue-query'
import axios from 'axios'
import { format } from 'date-fns'
import { AlertCircle, FileSpreadsheet, Info } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import BarChart from '@/components/app/BarChart.vue'
import DataTable from '@/components/app/DataTable.vue'
import DataTableToolbar from '@/components/app/DataTableToolbar.vue'
import DateRangeSelect from '@/components/app/DateRangeSelect.vue'
import EmptyState from '@/components/app/EmptyState.vue'
import EnterpriseGate from '@/components/app/EnterpriseGate.vue'
import { getReport, type ReportRange } from '@/api/reports'
import { usePageState } from '@/composables/usePageState'
import { downloadCsv, toCsv } from '@/lib/csv'
import { CUSTOM_PRESET, presetRange, reportsPresets, resolveRange, type DateRange } from '@/lib/dateRanges'
import type { TableState } from '@/lib/tableQuery'
import { useSessionStore } from '@/stores/session'
import { headerLabel, type ReportDef } from './catalogue'
import {
  CAPPED_REPORTS,
  ROW_CAP,
  SIZES,
  buildRows,
  colKey,
  defaultState,
  filterRows,
  formatCell,
  fromLegacy,
  sanitizeState,
  sortRows,
  toLegacy,
  type ReportRow,
  type ReportState,
} from './report'

const props = defineProps<{ report: ReportDef }>()
const { t } = useI18n()
const session = useSessionStore()
const code = props.report.code // the parent keys this view by code

// ---- page state: page_data_report_<code>, per report, sanitised (§6.8-15) ----------------------------------
const ps = usePageState<ReportState>(
  `report_${code}`,
  defaultState(),
  ['options', 'search', 'selectedDateRange', 'fromDate', 'toDate'],
  sanitizeState,
)

// ---- range ------------------------------------------------------------------------------------------------
// The model keeps day strings for display; the request bounds are resolved per fetch (§6.8-4: no staleness).
const range = computed<DateRange<string>>({
  get: () => {
    const keep = { from: ps.value.fromDate || undefined, to: ps.value.toDate || undefined }
    return presetRange(fromLegacy(ps.value.selectedDateRange), reportsPresets, new Date(), keep)
  },
  set: (v) => {
    ps.value.selectedDateRange = toLegacy(v.preset)
    ps.value.fromDate = v.from ?? ''
    ps.value.toDate = v.to ?? ''
  },
})
const rangeKey = computed(() => {
  if (!props.report.hasDateRange) return null
  const preset = fromLegacy(ps.value.selectedDateRange)
  return preset === CUSTOM_PRESET ? `custom:${ps.value.fromDate}:${ps.value.toDate}` : preset
})
// §6.8-5: an incomplete or inverted custom range sends nothing.
const rangeOk = computed(() => !props.report.hasDateRange || resolveRange(range.value, reportsPresets) !== null)

// ---- query ------------------------------------------------------------------------------------------------
class ReportError extends Error {}
/** The server sometimes sends an Error object as `message` (serialised as `{}`): only a non-empty string is shown. */
const textOf = (m: unknown): string => (typeof m === 'string' && m.trim() ? m : '')
const day = (d: Date) => format(d, 'yyyy-MM-dd')

const query = useQuery({
  queryKey: ['report', code, rangeKey],
  queryFn: async () => {
    let params: ReportRange | undefined
    if (props.report.hasDateRange) {
      const b = resolveRange(range.value, reportsPresets)
      if (!b) throw new ReportError(t('Error'))
      params = { from: day(b.from), to: day(b.to) }
    }
    const d = await getReport(code, params)
    if (Number(d.status) !== 1) throw new ReportError(textOf(d.message) || t('Error'))
    return d
  },
  // The parent's gate already keeps this view out on a non-enterprise server; the check here keeps the query safe anyway.
  enabled: computed(() => session.isEnterprise && rangeOk.value),
})

const httpStatus = computed(() => (axios.isAxiosError(query.error.value) ? query.error.value.response?.status : undefined))
// Only a 403 goes to the gate (permission state). Reports is a core API, so a 404 is an ordinary error, shown here
// with the server message and Retry like any other failure (§6.8-1; never /Login).
const gateError = computed(() => (httpStatus.value === 403 ? query.error.value : undefined))
const errorMessage = computed(() => {
  const e = query.error.value
  if (!e || httpStatus.value === 403) return ''
  if (axios.isAxiosError(e)) {
    const data = e.response?.data as unknown
    const m = data && typeof data === 'object' ? textOf((data as { message?: unknown }).message) : textOf(data)
    return m || t('Error')
  }
  return textOf(e.message) || t('Error')
})

// ---- rows -------------------------------------------------------------------------------------------------
const data = computed(() => query.data.value)
const headers = computed(() => data.value?.headers ?? [])
const keys = computed(() => headers.value.map(colKey))
const rows = computed(() => buildRows(code, headers.value, data.value?.values ?? []))
const rowIds = computed(() => new WeakMap(rows.value.map((r, i) => [r, String(i)])))
const capped = computed(() => CAPPED_REPORTS.includes(code) && (data.value?.values?.length ?? 0) === ROW_CAP)

const sorting = computed(() => ps.value.options.sortBy.map((id, i) => ({ id, desc: !!ps.value.options.sortDesc[i] })))
/** The filtered + sorted set: what the table pages through and what the CSV exports (§6.8-2). */
const processed = computed(() => sortRows(filterRows(rows.value, keys.value, ps.value.search), sorting.value))

// Client paging over `processed` (the DataTable runs in "server" mode so the table and the CSV share one order).
const pageIndex = ref(0)
const pageSize = computed(() => ps.value.options.itemsPerPage)
const pageRows = computed(() => processed.value.slice(pageIndex.value * pageSize.value, (pageIndex.value + 1) * pageSize.value))
watch(
  () => processed.value.length,
  (n) => {
    const last = Math.max(0, Math.ceil(n / pageSize.value) - 1)
    if (pageIndex.value > last) pageIndex.value = last
  },
)
const tableState = computed<TableState>(() => ({
  pageIndex: pageIndex.value,
  pageSize: pageSize.value,
  sorting: sorting.value,
  globalFilter: ps.value.search,
}))
function onState(s: TableState | undefined) {
  if (!s) return
  ps.value.options = {
    sortBy: s.sorting.map((x) => x.id),
    sortDesc: s.sorting.map((x) => x.desc),
    itemsPerPage: SIZES.includes(s.pageSize) ? s.pageSize : 10,
  }
  pageIndex.value = s.pageIndex
}
function onSearch(q: string) {
  if (q === ps.value.search) return
  ps.value.search = q
  pageIndex.value = 0
}

const columns = computed<ColumnDef<ReportRow>[]>(() =>
  keys.value.map((k, i) => ({
    id: k,
    accessorFn: (r: ReportRow) => r[k],
    header: headerLabel(headers.value[i] ?? k, t),
    sortDescFirst: false, // every column sorts ascending on the first click, as the old table
    cell: (c) => h('span', String(formatCell(k, c.getValue<string | number | null>()))),
  })),
)

// ---- chart (reports 6, 7: column 1 by column 0, by date ascending, §6.8-7) ------------------------------
const chart = computed(() => {
  const [k0, k1] = keys.value
  if (!props.report.hasChart || !data.value || !k0 || !k1) return null
  return {
    labels: rows.value.map((r) => String(r[k0] ?? '')),
    values: rows.value.map((r) => Number(r[k1]) || 0),
    seriesLabel: headerLabel(headers.value[1]!, t),
  }
})

// ---- CSV (§6.8-2) -----------------------------------------------------------------------------------------
function exportCsv() {
  if (!data.value) return
  const csv = toCsv(
    headers.value.map((x) => headerLabel(x, t)),
    processed.value.map((r) => keys.value.map((k) => formatCell(k, r[k]))),
  )
  downloadCsv(`${t(props.report.labelKey)}.csv`, csv)
}
</script>

<template>
  <EnterpriseGate
    :error="gateError"
    data-test="report-view-gate"
  >
    <div
      class="space-y-4"
      data-test="report-view"
    >
      <DateRangeSelect
        v-if="report.hasDateRange"
        v-model="range"
        :presets="reportsPresets"
        data-test="report-range"
      />
      <EmptyState
        v-if="errorMessage"
        :icon="AlertCircle"
        :title="t('Could not load the report')"
        :description="errorMessage"
        data-test="report-error"
      >
        <template #action>
          <Button
            variant="outline"
            data-test="report-retry"
            @click="query.refetch()"
          >
            {{ t('Retry') }}
          </Button>
        </template>
      </EmptyState>
      <template v-else>
        <p
          v-if="capped"
          class="flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm text-muted-foreground"
          role="status"
          data-test="report-capped"
        >
          <Info class="size-4 shrink-0" />{{ t('Showing the first 10,000 rows') }}
        </p>
        <div
          v-if="chart"
          class="rounded-xl border bg-card p-4"
        >
          <BarChart
            :labels="chart.labels"
            :values="chart.values"
            :series-label="chart.seriesLabel"
            data-test="report-chart"
          />
        </div>
        <DataTable
          :columns="columns"
          :data="pageRows"
          mode="server"
          :total="processed.length"
          :loading="query.isFetching.value"
          :page-size-options="SIZES"
          :row-key="(r: ReportRow) => rowIds.get(r) ?? ''"
          :state="tableState"
          data-test="report-table"
          @update:state="onState"
        >
          <template #toolbar>
            <DataTableToolbar
              :model-value="ps.search"
              data-test="report"
              @update:model-value="onSearch"
            >
              <Button
                variant="outline"
                :disabled="!data"
                data-test="report-csv"
                @click="exportCsv"
              >
                <FileSpreadsheet class="size-4" />{{ t('Download CSV') }}
              </Button>
            </DataTableToolbar>
          </template>
        </DataTable>
      </template>
    </div>
  </EnterpriseGate>
</template>
