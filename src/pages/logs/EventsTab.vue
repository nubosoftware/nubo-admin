<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { keepPreviousData, useQuery } from '@tanstack/vue-query'
import axios from 'axios'
import type { ColumnDef } from '@tanstack/vue-table'
import { CircleAlert, Download, Eye, RefreshCw, Search } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import DataTable from '@/components/app/DataTable.vue'
import DateRangeSelect from '@/components/app/DateRangeSelect.vue'
import EnterpriseGate from '@/components/app/EnterpriseGate.vue'
import MultiSelect from '@/components/app/MultiSelect.vue'
import { queryEvents, type EventLevel, type EventRow, type EventTypeInfo } from '@/api/events'
import { useDebouncedSearch } from '@/composables/useDebouncedSearch'
import { saveBlob } from '@/lib/download'
import { CUSTOM_PRESET, logsPresets, type DateRange } from '@/lib/dateRanges'
import { useSessionStore } from '@/stores/session'
import { usePageContext } from '@/composables/usePageContext'
import EventDetailsDialog from './EventDetailsDialog.vue'
import { fromTableState, toTableState, type TableState } from '@/lib/tableQuery'
import { fmtTime } from '@/lib/format'
import {
  EVENTS_SIZES,
  SHORT_TIME,
  FULL_TIME,
  TONE_CLASS,
  categoryIcon,
  eventsQuery,
  exportFileName,
  exportPayload,
  levelLabelKey,
  levelTone,
  type EventsFilters,
  type LogsPageData,
} from './state'

const ps = defineModel<LogsPageData>({ required: true })
const { t } = useI18n()
const session = useSessionStore()
const TOAST = { duration: 2000 }

const patch = (p: Partial<LogsPageData>) => { ps.value = { ...ps.value, ...p } }
/** Any filter / search / range change starts again at page 1 (ruling §7.8-4), in the same update: one fetch. */
const firstPage = () => ({ eventsOptions: { ...ps.value.eventsOptions, page: 1 } })

// ---- query (one fetch per change, ruling §7.8-3) ----------------------------------------------------------------------
const key = computed(() => {
  const v = ps.value
  return [
    'logs',
    'events',
    session.mainDomain,
    v.eventsOptions,
    v.eventsSelectedDateRange,
    v.eventsSelectedDateRange === CUSTOM_PRESET ? [v.eventsFromDate, v.eventsToDate] : null,
    v.eventsFilters,
    v.eventsSearch,
  ]
})

const typeOptions = ref<{ value: number; label: string }[]>([])
const categoryOptions = ref<{ value: string; label: string }[]>([])
function learnTypes(types: EventTypeInfo[], categories?: { category: string; categoryStr: string }[]) {
  const byText = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label)
  // Event types from the first reply; categories rebuilt from every reply (old refreshEvents): the reply's full
  // `categories` list when it has one, else those of the event types.
  if (!typeOptions.value.length) typeOptions.value = types.map((x) => ({ value: x.eventtype, label: x.eventTypeStr })).sort(byText)
  const cats = new Map<string, string>()
  for (const x of categories?.length ? categories : types) {
    if (x.category && !cats.has(x.category)) cats.set(x.category, x.categoryStr || x.category)
  }
  categoryOptions.value = [...cats].map(([value, label]) => ({ value, label })).sort(byText)
}

const isForbidden = (e: unknown) => axios.isAxiosError(e) && e.response?.status === 403

const query = useQuery({
  queryKey: key,
  placeholderData: keepPreviousData,
  queryFn: async () => {
    // Bounds computed at fetch time, so presets (and Refresh) never use a stale "now".
    const q = eventsQuery(ps.value)
    if (!q) return { status: 1, events: [], total: 0 }
    const r = await queryEvents(q)
    if (Number(r.status) === 1 && (r.eventTypes || r.categories)) learnTypes(r.eventTypes ?? [], r.categories)
    return r
  },
})

// An invalid custom range (start after end) sends nothing; the range picker shows its error, so the table says nothing
// (GAP-B25: not "No events found…" under the error).
const rangeInvalid = computed(() => !eventsQuery(ps.value))

// Errors of the current key only (a replaced key never reports): an in-tab line with Retry, and one toast per failure.
const errorText = computed(() => {
  const e = query.error.value
  if (e) return isForbidden(e) ? '' : t('Error loading events', { message: (e as Error)?.message ?? String(e) })
  const d = query.data.value
  if (d && !query.isPlaceholderData.value && Number(d.status) !== 1) return t('Failed to load events', { status: d.status })
  return ''
})
// Only a newer result toasts (switching back to a cached failed key does not).
let lastResult = 0
watch(
  () => Math.max(query.errorUpdatedAt.value, query.dataUpdatedAt.value),
  (at) => {
    if (at < lastResult) return
    lastResult = at
    if (errorText.value) toast.error(errorText.value, TOAST)
  },
)
const reply = computed(() => (query.data.value && Number(query.data.value.status) === 1 ? query.data.value : undefined))
// Events have no id: the position in the page keeps row keys unique.
const rows = computed<(EventRow & { _i: number })[]>(() => (reply.value?.events ?? []).map((e, _i) => ({ ...e, _i })))
const total = computed(() => reply.value?.total ?? 0)

// A restored page past the end (fewer events now) goes to the last page once the total is known.
watch(
  () => (reply.value && !query.isPlaceholderData.value ? total.value : undefined),
  (n) => {
    if (n === undefined) return
    const o = ps.value.eventsOptions
    const last = Math.max(1, Math.ceil(n / o.itemsPerPage))
    if (o.page > last) patch({ eventsOptions: { ...o, page: last } })
  },
)
const forbiddenError = computed(() => (isForbidden(query.error.value) ? query.error.value : undefined))

// Chat context: total, the first 5 events of the shown page and the active filters (no new fetch).
usePageContext('events', () => {
  const v = ps.value
  const custom = v.eventsSelectedDateRange === CUSTOM_PRESET
  return {
    view: 'logs',
    summary: { total: total.value, page: v.eventsOptions.page, itemsPerPage: v.eventsOptions.itemsPerPage },
    items: {
      kind: 'event',
      total: total.value,
      sample: rows.value.slice(0, 5).map((e) => ({
        time: e.time,
        type: e.eventTypeStr,
        category: e.categoryStr || e.category,
        level: e.level,
        actor: e.actor,
        user: e.email,
        info: e.extrainfo,
      })),
    },
    filters: {
      dateRange: v.eventsSelectedDateRange,
      ...(custom ? { from: v.eventsFromDate, to: v.eventsToDate } : {}),
      levels: [...v.eventsFilters.levels],
      eventTypes: [...v.eventsFilters.eventTypes],
      categories: [...v.eventsFilters.categories],
      userEmails: [...v.eventsFilters.userEmails],
      search: v.eventsSearch,
    },
    ...(errorText.value ? { error: errorText.value } : {}),
  }
})

// ---- toolbar ------------------------------------------------------------------------------------------------------------
const levelOptions = computed<{ value: EventLevel; label: string }[]>(() => [
  { value: 'info', label: t('Info') },
  { value: 'warn', label: t('Warning') },
  { value: 'err', label: t('Error') },
])
function setFilter<K extends keyof EventsFilters>(k: K, v: EventsFilters[K]) {
  patch({ eventsFilters: { ...ps.value.eventsFilters, [k]: v }, ...firstPage() })
}

const range = computed<DateRange<string>>(() => ({
  preset: ps.value.eventsSelectedDateRange,
  from: ps.value.eventsFromDate,
  to: ps.value.eventsToDate,
}))
function onRange(r: DateRange<string>) {
  // Only a custom range stores its days; a preset keeps the saved custom days for the next custom pick.
  const custom = r.preset === CUSTOM_PRESET
  patch({
    eventsSelectedDateRange: r.preset,
    ...(custom ? { eventsFromDate: r.from ?? ps.value.eventsFromDate, eventsToDate: r.to ?? ps.value.eventsToDate } : {}),
    ...firstPage(),
  })
}

// 500 ms debounce, length > 1 or 0 (old eventsSearch watcher).
const text = ref(ps.value.eventsSearch)
useDebouncedSearch(
  text,
  (q) => { if (q !== ps.value.eventsSearch) patch({ eventsSearch: q, ...firstPage() }) },
  { ms: 500, minLength: 2 },
)

// ---- table --------------------------------------------------------------------------------------------------------------
const state = computed(() => toTableState(ps.value.eventsOptions))
function onState(s: TableState | undefined) {
  // The server honours one sort column (ruling §7.8-6): keep only the latest.
  if (s) patch({ eventsOptions: fromTableState({ ...s, sorting: s.sorting.slice(-1) }) })
}

const columns = computed<ColumnDef<EventRow & { _i: number }>[]>(() => [
  { id: 'time', accessorKey: 'time', header: t('Time') },
  { id: 'eventTypeStr', accessorKey: 'eventTypeStr', header: t('Event Type'), enableSorting: false },
  { id: 'categoryStr', accessorKey: 'categoryStr', header: t('Category'), enableSorting: false },
  { id: 'level', accessorKey: 'level', header: t('Level') },
  { id: 'actor', accessorKey: 'actor', header: t('Performed by') },
  { id: 'email', accessorKey: 'email', header: t('Subject') },
  { id: 'extrainfo', accessorKey: 'extrainfo', header: t('Information'), enableSorting: false },
  { id: 'actions', header: () => t('Actions'), enableSorting: false },
])
const rowKey = (r: EventRow & { _i: number }) => String(r._i)

// ---- details / export -----------------------------------------------------------------------------------------------------
const detail = ref<EventRow>()
const detailOpen = ref(false)
function view(r: EventRow & { _i?: number }) {
  const { _i, ...e } = r
  void _i
  detail.value = e
  detailOpen.value = true
}

function exportEvent(r: EventRow) {
  try {
    const blob = new Blob([JSON.stringify(exportPayload(r, session.email), null, 2)], { type: 'application/json' })
    saveBlob(blob, exportFileName(r))
    toast.success(t('Event data exported successfully'), TOAST)
  } catch (e) {
    toast.error(t('Export failed', { message: (e as Error)?.message ?? String(e) }), TOAST)
  }
}
</script>

<template>
  <EnterpriseGate
    :error="forbiddenError"
    data-test="logs-events-gate"
  >
    <div data-test="logs-events-tab">
      <DataTable
        :columns="columns"
        :data="rows"
        mode="server"
        :total="total"
        :loading="query.isFetching.value"
        :page-size-options="EVENTS_SIZES"
        :row-key="rowKey"
        :state="state"
        :empty-text="errorText || rangeInvalid ? '' : t('No events found for the selected criteria')"
        first-last
        data-test="logs-events"
        @update:state="onState"
      >
        <template #toolbar>
          <div class="mb-3 flex flex-wrap items-end gap-3">
            <div class="flex w-52 flex-col gap-1">
              <span class="text-xs font-medium text-muted-foreground">{{ t('Event Type') }}</span>
              <MultiSelect
                :model-value="ps.eventsFilters.eventTypes"
                :options="typeOptions"
                :aria-label="t('Event Type')"
                data-test="logs-events-type"
                @update:model-value="(v) => setFilter('eventTypes', v as number[])"
              />
            </div>
            <div class="flex w-40 flex-col gap-1">
              <span class="text-xs font-medium text-muted-foreground">{{ t('Level') }}</span>
              <MultiSelect
                :model-value="ps.eventsFilters.levels"
                :options="levelOptions"
                :aria-label="t('Level')"
                data-test="logs-events-level"
                @update:model-value="(v) => setFilter('levels', v as EventLevel[])"
              />
            </div>
            <div class="flex w-52 flex-col gap-1">
              <span class="text-xs font-medium text-muted-foreground">{{ t('Category') }}</span>
              <MultiSelect
                :model-value="ps.eventsFilters.categories"
                :options="categoryOptions"
                :aria-label="t('Category')"
                data-test="logs-events-category"
                @update:model-value="(v) => setFilter('categories', v as string[])"
              />
            </div>
            <div class="flex w-52 flex-col gap-1">
              <!-- The server matches the subject of the event (ruling §7.8-10). -->
              <span class="text-xs font-medium text-muted-foreground">{{ t('Subject') }}</span>
              <MultiSelect
                :model-value="ps.eventsFilters.userEmails"
                :options="[]"
                free-text
                :aria-label="t('Subject')"
                data-test="logs-events-subject"
                @update:model-value="(v) => setFilter('userEmails', v as string[])"
              />
            </div>
            <DateRangeSelect
              :model-value="range"
              :presets="logsPresets"
              data-test="logs-events-range"
              @update:model-value="onRange"
            />
            <div class="relative w-64 max-w-full">
              <Search class="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
              <Input
                v-model="text"
                :placeholder="t('Search in event details')"
                :aria-label="t('Search in event details')"
                class="pl-8"
                data-test="logs-events-search"
              />
            </div>
            <Button
              variant="outline"
              data-test="logs-events-refresh"
              @click="query.refetch()"
            >
              <RefreshCw class="size-4" />
              {{ t('Refresh') }}
            </Button>
          </div>
          <Alert
            v-if="errorText"
            variant="destructive"
            role="alert"
            class="mb-3"
            data-test="logs-events-error"
          >
            <CircleAlert />
            <AlertDescription class="flex flex-wrap items-center justify-between gap-2">
              <span>{{ errorText }}</span>
              <Button
                variant="outline"
                size="sm"
                data-test="logs-events-retry"
                @click="query.refetch()"
              >
                {{ t('Retry') }}
              </Button>
            </AlertDescription>
          </Alert>
        </template>

        <template #cell-time="{ row }">
          <span
            :title="fmtTime(row.time, FULL_TIME)"
            class="whitespace-nowrap"
            data-test="logs-events-time"
          >{{ fmtTime(row.time, SHORT_TIME) }}</span>
        </template>
        <template #cell-eventTypeStr="{ row }">
          <Badge
            variant="outline"
            data-test="logs-events-type-chip"
          >
            {{ row.eventTypeStr }}
          </Badge>
        </template>
        <template #cell-categoryStr="{ row }">
          <Badge
            variant="secondary"
            data-test="logs-events-category-chip"
          >
            <component :is="categoryIcon(row.category)" />
            {{ row.categoryStr || t('N/A') }}
          </Badge>
        </template>
        <template #cell-level="{ row }">
          <Badge
            :class="TONE_CLASS[levelTone(row.level)]"
            :data-level="levelTone(row.level)"
            data-test="logs-events-level-badge"
          >
            {{ t(levelLabelKey(row.level)) }}
          </Badge>
        </template>
        <template #cell-email="{ row }">
          {{ row.email || t('N/A') }}
        </template>
        <template #cell-extrainfo="{ row }">
          <span
            class="inline-block max-w-[220px] truncate align-middle"
            :title="row.extrainfo || t('No additional information')"
            data-test="logs-events-info"
          >{{ row.extrainfo || t('No additional information') }}</span>
        </template>
        <template #cell-actions="{ row }">
          <div class="flex gap-1">
            <Button
              variant="ghost"
              size="icon"
              :aria-label="t('View Details')"
              :title="t('View Details')"
              data-test="logs-events-view"
              @click.stop="view(row)"
            >
              <Eye class="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              :aria-label="t('Export Event Data')"
              :title="t('Export Event Data')"
              data-test="logs-events-export"
              @click.stop="exportEvent(row)"
            >
              <Download class="size-4" />
            </Button>
          </div>
        </template>
      </DataTable>

      <EventDetailsDialog
        v-model:open="detailOpen"
        :event="detail"
        @export="(e) => exportEvent(e)"
      />
    </div>
  </EnterpriseGate>
</template>
