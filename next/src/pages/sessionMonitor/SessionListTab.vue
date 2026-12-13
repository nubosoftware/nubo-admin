<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { keepPreviousData, useQuery } from '@tanstack/vue-query'
import type { ColumnDef } from '@tanstack/vue-table'
import { CircleAlert, RefreshCw, Search } from 'lucide-vue-next'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import DataTable from '@/components/app/DataTable.vue'
import DateRangeSelect from '@/components/app/DateRangeSelect.vue'
import ToneBadge from '@/components/app/ToneBadge.vue'
import TruncateCell from '@/components/app/TruncateCell.vue'
import { listSessions, type MonitorSessionList, type MonitorSessionRow } from '@/api/sessionMonitor'
import { useDebouncedSearch } from '@/composables/useDebouncedSearch'
import { usePageContext } from '@/composables/usePageContext'
import { CUSTOM_PRESET, monitorPresets, type DateRange } from '@/lib/dateRanges'
import { errText } from '@/lib/httpError'
import { sessionStatusTones, severityTones } from '@/lib/tones'
import { useSessionStore } from '@/stores/session'
import { fromTableState, toTableState, type TableState } from '@/lib/tableQuery'
import { durationSecondsBetween, fmtTime, formatDuration } from '@/lib/format'
import { SESSION_SIZES, isGateError, rangeBounds, sessionSort, sessionsQuery, type MonitorPageData } from './state'

const ps = defineModel<MonitorPageData>({ required: true })
const emit = defineEmits<{ 'gate-error': [e: unknown] }>()
const { t } = useI18n()
const router = useRouter()
const session = useSessionStore()

const patch = (p: Partial<MonitorPageData>) => {
  ps.value = { ...ps.value, ...p }
}
/** Filter, search and range changes start again at page 1 (ruling §1.8-6), in the same update: one fetch. */
const firstPage = () => ({ options: { ...ps.value.options, page: 1 } })

// ---- query: one fetch per change (ruling §1.8-5); bounds computed at fetch time --------------------------------------
const key = computed(() => {
  const v = ps.value
  return [
    'sessionMonitor',
    'sessions',
    session.mainDomain,
    v.options,
    v.selectedDateRange,
    v.selectedDateRange === CUSTOM_PRESET ? [v.fromDate, v.toDate] : null,
    v.search,
  ]
})
const empty: MonitorSessionList = { status: 1, count: 0, sessions: [] }
const query = useQuery({
  queryKey: key,
  placeholderData: keepPreviousData,
  queryFn: async () => {
    const q = sessionsQuery(ps.value)
    return q ? listSessions(q) : empty
  },
})

watch(
  () => query.error.value,
  (e) => {
    if (e && isGateError(e)) emit('gate-error', e)
  },
)
const errorText = computed(() => {
  const e = query.error.value
  return e && !isGateError(e) ? errText(e, t('Could not load sessions')) : ''
})
const rows = computed<MonitorSessionRow[]>(() => (query.error.value ? [] : (query.data.value?.sessions ?? [])))
const total = computed(() => (query.error.value ? 0 : Number(query.data.value?.count ?? 0)))

// ---- toolbar ------------------------------------------------------------------------------------------------------------
const range = computed<DateRange<string>>(() => ({ preset: ps.value.selectedDateRange, from: ps.value.fromDate, to: ps.value.toDate }))
function onRange(r: DateRange<string>) {
  const custom = r.preset === CUSTOM_PRESET
  patch({
    selectedDateRange: r.preset,
    ...(custom ? { fromDate: r.from ?? ps.value.fromDate, toDate: r.to ?? ps.value.toDate } : {}),
    ...firstPage(),
  })
}

// 300 ms debounce, length 0 or > 1 (old search watcher).
const text = ref(ps.value.search)
useDebouncedSearch(
  text,
  (q) => {
    if (q !== ps.value.search) patch({ search: q, ...firstPage() })
  },
  { ms: 300, minLength: 2 },
)

// ---- table --------------------------------------------------------------------------------------------------------------
const state = computed(() => toTableState(ps.value.options))
function onState(s: TableState | undefined) {
  if (!s) return
  // Only real columns sort (ruling §1.8-3), never unsorted; a sort change also returns to page 1 (DataTable resets it).
  const o = fromTableState(s)
  patch({ options: { ...o, ...sessionSort(s.sorting, ps.value.options) } })
}

const columns = computed<ColumnDef<MonitorSessionRow>[]>(() => [
  { id: 'start_time', accessorKey: 'start_time', header: t('Time') },
  { id: 'duration', header: () => t('Duration'), enableSorting: false },
  { id: 'email', accessorKey: 'email', header: t('User') },
  { id: 'sessionTitle', accessorKey: 'sessionTitle', header: t('Summary') },
  { id: 'deviceTitle', accessorKey: 'deviceTitle', header: t('Device') },
  { id: 'status', accessorKey: 'status', header: t('Status') },
  { id: 'security_threat_severity', accessorKey: 'security_threat_severity', header: t('Security Threat') },
  { id: 'it_issues_severity', accessorKey: 'it_issues_severity', header: t('IT Issues') },
])

const open = (r: MonitorSessionRow) => router.push({ name: 'SessionView', params: { id: String(r.id) } })

// ---- chat context (inv §1.7: list view, range, search, counts, the page's sessions) ----------------------------------
usePageContext('sessionList', () => {
  const b = rangeBounds(ps.value)
  const base = {
    tab: 'list',
    dateRange: b ? { from: b.from.toISOString(), to: b.to.toISOString() } : null,
    searchTerm: ps.value.search,
    filters: { preset: ps.value.selectedDateRange },
  }
  if (errorText.value) return { ...base, view: 'error', error: errorText.value }
  if (query.isPending.value) return { ...base, view: 'loading' }
  return {
    ...base,
    view: 'list',
    summary: { sessionCount: rows.value.length, totalSessions: total.value },
    items: {
      kind: 'session',
      total: total.value,
      sample: rows.value.map((r) => ({
        id: r.id,
        email: r.email,
        start_time: r.start_time,
        deviceTitle: r.deviceTitle,
        status: r.status,
        sessionTitle: r.sessionTitle,
        security_threat_severity: r.security_threat_severity,
        it_issues_severity: r.it_issues_severity,
      })),
    },
  }
})
</script>

<template>
  <div data-test="sm-list-tab">
    <DataTable
      :columns="columns"
      :data="rows"
      mode="server"
      :total="total"
      :loading="query.isFetching.value"
      :page-size-options="SESSION_SIZES"
      :row-key="(r: MonitorSessionRow) => String(r.id)"
      :state="state"
      :empty-text="errorText ? '' : t('No sessions found')"
      data-test="sm-sessions"
      @update:state="onState"
      @row-click="open"
    >
      <template #toolbar>
        <div class="mb-1 flex flex-wrap items-end gap-3">
          <DateRangeSelect
            :model-value="range"
            :presets="monitorPresets"
            data-test="sm-range"
            @update:model-value="onRange"
          />
          <div class="relative w-64 max-w-full">
            <Search class="pointer-events-none absolute start-2.5 top-2.5 size-4 text-muted-foreground" />
            <Input
              v-model="text"
              :placeholder="t('Search by user or device')"
              :aria-label="t('Search by user or device')"
              class="ps-8"
              data-test="sm-search"
            />
          </div>
          <Button
            variant="outline"
            data-test="sm-refresh"
            @click="query.refetch()"
          >
            <RefreshCw class="size-4" />
            {{ t('Refresh') }}
          </Button>
        </div>
        <p
          class="mb-3 text-[12.5px] text-muted-foreground"
          data-test="sm-range-caption"
        >
          {{ t('Sessions still in progress appear when they end') }}
        </p>
        <Alert
          v-if="errorText"
          variant="destructive"
          role="alert"
          class="mb-3"
          data-test="sm-sessions-error"
        >
          <CircleAlert />
          <AlertDescription class="flex flex-wrap items-center justify-between gap-2">
            <span>{{ errorText }}</span>
            <Button
              variant="outline"
              size="sm"
              data-test="sm-sessions-retry"
              @click="query.refetch()"
            >
              {{ t('Retry') }}
            </Button>
          </AlertDescription>
        </Alert>
      </template>

      <template #cell-start_time="{ row }">
        <span
          class="whitespace-nowrap"
          data-test="sm-sessions-time"
        >{{ fmtTime(row.start_time ?? row.createdAt) }}</span>
      </template>
      <template #cell-duration="{ row }">
        <span
          class="whitespace-nowrap"
          data-test="sm-sessions-duration"
        >{{ formatDuration(durationSecondsBetween(row.start_time, row.end_time), t, { missing: t('In progress') }) }}</span>
      </template>
      <template #cell-sessionTitle="{ row }">
        <TruncateCell
          :text="row.sessionTitle ?? ''"
          max-width="300px"
          data-test="sm-sessions-summary"
        />
      </template>
      <template #cell-status="{ row }">
        <ToneBadge
          :map="sessionStatusTones"
          :value="row.status"
          data-test="sm-sessions-status"
        />
      </template>
      <template #cell-security_threat_severity="{ row }">
        <ToneBadge
          v-if="row.security_threat_severity"
          :map="severityTones"
          :value="row.security_threat_severity"
          variant="chip"
          data-test="sm-sessions-security"
        />
      </template>
      <template #cell-it_issues_severity="{ row }">
        <ToneBadge
          v-if="row.it_issues_severity"
          :map="severityTones"
          :value="row.it_issues_severity"
          variant="chip"
          data-test="sm-sessions-it"
        />
      </template>
    </DataTable>
  </div>
</template>
