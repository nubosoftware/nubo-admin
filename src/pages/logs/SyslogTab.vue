<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { keepPreviousData, useQuery } from '@tanstack/vue-query'
import axios from 'axios'
import type { ColumnDef } from '@tanstack/vue-table'
import { CircleAlert, Search } from 'lucide-vue-next'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import DataTable from '@/components/app/DataTable.vue'
import { useDebouncedSearch } from '@/composables/useDebouncedSearch'
import { getLogFilters, querySyslog, type LogRow } from '@/api/logs'
import { formatDateTime } from '@/lib/format'
import FilterSelect from './FilterSelect.vue'
import { usePageContext } from '@/composables/usePageContext'
import { fromTableState, toTableState, type TableState } from '@/lib/tableQuery'
import {
  SYSLOG_ALL,
  SYSLOG_LEVELS,
  SYSLOG_SIZES,
  TONE_CLASS,
  syslogLevel,
  type LogsPageData,
  type SyslogLevel,
} from './state'

const ps = defineModel<LogsPageData>({ required: true })
const { t } = useI18n()
const FIVE_DAYS = 5 * 24 * 60 * 60

const patch = (p: Partial<LogsPageData>) => { ps.value = { ...ps.value, ...p } }
const firstPage = () => ({ options: { ...ps.value.options, page: 1 } })

// Filter values: loaded once, when the tab first opens (ruling §7.8-2).
const filters = useQuery({ queryKey: ['logs', 'syslog-filters'], queryFn: getLogFilters, staleTime: Infinity })
// A restored value missing from the last-5-days list is still listed, so the select shows what is sent.
const optionsOf = (xs: string[], current: string) =>
  [...new Set([...xs, current].filter((x) => x !== ''))].map((x) => ({ value: x, label: x }))
const filterOk = computed(() => Number(filters.data.value?.status) === 1)
const compOptions = computed(() =>
  optionsOf(filterOk.value ? (filters.data.value?.ComponentType ?? []).map((x) => x.ComponentType) : [], ps.value.comp),
)
const serverOptions = computed(() =>
  optionsOf(filterOk.value ? (filters.data.value?.ServerName ?? []).map((x) => x.ServerName) : [], ps.value.serverName),
)
const levelOptions = computed(() => SYSLOG_LEVELS.map((l) => ({ value: l.value, label: t(l.labelKey) })))

const key = computed(() => {
  const v = ps.value
  return ['logs', 'syslog', v.options, v.search, v.logLevel, v.comp, v.serverName]
})
const query = useQuery({
  queryKey: key,
  placeholderData: keepPreviousData,
  queryFn: () => {
    const v = ps.value
    const o = v.options
    return querySyslog({
      // Fixed window, as the old page (ruling §7.8-8): the last 5 days, no end.
      s: Math.round(Date.now() / 1000 - FIVE_DAYS),
      offset: (o.page - 1) * o.itemsPerPage,
      limit: o.itemsPerPage,
      sortBy: o.sortBy,
      sortDesc: o.sortBy.map((_, i) => !!o.sortDesc[i]),
      search: v.search,
      level: v.logLevel || 1000,
      ...(v.comp ? { comp: v.comp } : {}),
      ...(v.serverName ? { serverName: v.serverName } : {}),
    })
  },
})
const ok = computed(() => (query.data.value && Number(query.data.value.status) === 1 ? query.data.value : undefined))
const rows = computed<LogRow[]>(() => (query.isError.value ? [] : ok.value?.logs ?? []))
const total = computed(() => (query.isError.value ? 0 : ok.value?.count ?? 0))

// Errors are shown (ruling §7.8-5); the handler can hang, the client gives up after 60 s.
const error = computed(() => {
  const e = query.error.value
  if (e) {
    if (axios.isAxiosError(e) && (e.code === 'ECONNABORTED' || e.code === 'ETIMEDOUT')) return t('The log server did not answer')
    if (axios.isAxiosError(e) && e.response?.status === 403) return t("You don't have permission to view this page")
    return t('Error loading logs', { message: (e as Error)?.message ?? String(e) })
  }
  const d = query.data.value
  if (d && Number(d.status) !== 1) return t('Failed to load logs', { status: d.status })
  return ''
})

// Chat context: total, the first 5 rows of the shown page and the filters (no new fetch).
usePageContext('syslog', () => {
  const v = ps.value
  return {
    view: 'logs',
    summary: { total: total.value, page: v.options.page, itemsPerPage: v.options.itemsPerPage },
    items: {
      kind: 'log',
      total: total.value,
      sample: rows.value.slice(0, 5).map((l) => ({ time: l.Time, level: syslogLevel(l.LogLevel).labelKey, component: l.ComponentType, message: l.Message })),
    },
    filters: { search: v.search, level: v.logLevel, component: v.comp, serverName: v.serverName },
    ...(error.value ? { error: error.value } : {}),
  }
})

function setFilter(p: Partial<Pick<LogsPageData, 'logLevel' | 'comp' | 'serverName'>>) {
  patch({ ...p, ...firstPage() })
}
// Server search fires for an empty box or 2+ characters, never for one (old page; GAP-B23), debounced.
const text = ref(ps.value.search)
useDebouncedSearch(text, (q) => { if (q !== ps.value.search) patch({ search: q, ...firstPage() }) }, { minLength: 2 })

// A restored page past the end goes to the last page once the total is known.
watch(
  () => (ok.value && !query.isPlaceholderData.value ? total.value : undefined),
  (n) => {
    if (n === undefined) return
    const o = ps.value.options
    const last = Math.max(1, Math.ceil(n / o.itemsPerPage))
    if (o.page > last) patch({ options: { ...o, page: last } })
  },
)
const state = computed(() => toTableState(ps.value.options, ps.value.search))
function onState(s: TableState | undefined) {
  if (s) patch({ options: fromTableState(s) })
}

const columns = computed<ColumnDef<LogRow>[]>(() => [
  { id: 'Time', accessorKey: 'Time', header: t('Time'), cell: (c) => formatDateTime(c.row.original.Time) },
  { id: 'LogLevel', accessorKey: 'LogLevel', header: t('Log Level') },
  { id: 'ServerName', accessorKey: 'ServerName', header: t('Server Name') },
  { id: 'ComponentType', accessorKey: 'ComponentType', header: t('Component Type') },
  { id: 'Message', accessorKey: 'Message', header: t('Message') },
])
const rowKey = (r: LogRow) => (r.ID !== undefined ? String(r.ID) : `${r.Time}|${r.ServerName}|${r.ComponentType}|${r.Message}`)
</script>

<template>
  <div data-test="logs-syslog-tab">
    <DataTable
      :columns="columns"
      :data="rows"
      mode="server"
      :total="total"
      :loading="query.isFetching.value"
      :page-size-options="[...SYSLOG_SIZES, SYSLOG_ALL]"
      :row-key="rowKey"
      :state="state"
      data-test="logs-syslog"
      @update:state="onState"
    >
      <template #toolbar>
        <div class="mb-3 space-y-3">
          <div class="flex flex-wrap items-end gap-3">
            <FilterSelect
              :model-value="ps.logLevel"
              :label="t('Log Level')"
              :options="levelOptions"
              data-test="logs-syslog-level"
              @update:model-value="(v) => setFilter({ logLevel: v as SyslogLevel })"
            />
            <FilterSelect
              :model-value="ps.comp"
              :label="t('Component Type')"
              :options="compOptions"
              data-test="logs-syslog-comp"
              @update:model-value="(v) => setFilter({ comp: v })"
            />
            <FilterSelect
              :model-value="ps.serverName"
              :label="t('Server Name')"
              :options="serverOptions"
              data-test="logs-syslog-server"
              @update:model-value="(v) => setFilter({ serverName: v })"
            />
            <div class="ms-auto">
              <div class="relative w-64 max-w-full">
                <Search class="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                <Input
                  v-model="text"
                  :placeholder="t('Search')"
                  :aria-label="t('Search')"
                  class="pl-8"
                  data-test="logs-syslog-search"
                />
              </div>
            </div>
          </div>
          <p
            class="text-sm text-muted-foreground"
            data-test="logs-syslog-caption"
          >
            {{ t('Last 5 days') }}
          </p>
          <Alert
            v-if="error"
            variant="destructive"
            role="alert"
            data-test="logs-syslog-error"
          >
            <CircleAlert />
            <AlertDescription>{{ error }}</AlertDescription>
          </Alert>
        </div>
      </template>
      <template #cell-LogLevel="{ row }">
        <Badge
          :class="TONE_CLASS[syslogLevel(row.LogLevel).tone]"
          data-test="logs-syslog-level-badge"
        >
          {{ t(syslogLevel(row.LogLevel).labelKey) }}
        </Badge>
      </template>
    </DataTable>
  </div>
</template>
