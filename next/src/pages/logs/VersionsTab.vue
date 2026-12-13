<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useQuery } from '@tanstack/vue-query'
import type { ColumnDef } from '@tanstack/vue-table'
import { CircleAlert } from 'lucide-vue-next'
import { Alert, AlertDescription } from '@/components/ui/alert'
import DataTable from '@/components/app/DataTable.vue'
import { getVersions, type ComponentVersion } from '@/api/versions'
import { formatDateTime } from '@/lib/format'
import { fromTableState, toTableState, type Opts, type TableState } from '@/lib/tableQuery'
import { CLIENT_SIZES, NO_INDEX, componentIcon } from './state'
import { usePageContext } from '@/composables/usePageContext'

const options = defineModel<Opts>('options', { required: true })
const { t } = useI18n()

// Reloaded every time the tab opens; independent of the Files tab (ruling §7.8-20).
const query = useQuery({ queryKey: ['logs', 'versions'], queryFn: getVersions, staleTime: 0, refetchOnMount: 'always' })
const rows = computed<ComponentVersion[]>(() => (Number(query.data.value?.status) === 1 ? query.data.value?.results ?? [] : []))
const error = computed(() => query.isError.value || (!!query.data.value && Number(query.data.value.status) !== 1))

// Chat context: every component version (old payload sent all; the snapshot caps lists at 20).
usePageContext('versions', () => ({
  view: 'logs',
  summary: { total: rows.value.length },
  items: {
    kind: 'componentVersion',
    total: rows.value.length,
    sample: rows.value.map((r) => ({
      name: r.componentName,
      index: NO_INDEX.includes(r.componentName) ? null : (r.componentIndex ?? null),
      version: r.version ?? null,
      buildTime: r.buildTime ?? null,
    })),
  },
  ...(error.value ? { error: 'Error loading versions' } : {}),
}))

const state = computed(() => toTableState(options.value))
function onState(s: TableState | undefined) {
  if (s) options.value = fromTableState(s)
}
const indexOf = (r: ComponentVersion) => (NO_INDEX.includes(r.componentName) ? '' : (r.componentIndex ?? ''))
const columns = computed<ColumnDef<ComponentVersion>[]>(() => [
  { id: 'componentName', accessorKey: 'componentName', header: t('Component Name') },
  { id: 'componentIndex', accessorFn: indexOf, header: t('Component Index') },
  { id: 'version', accessorKey: 'version', header: t('Version') },
  { id: 'buildTime', accessorKey: 'buildTime', header: t('Build Time'), cell: (c) => formatDateTime(c.row.original.buildTime) },
])
const rowKey = (r: ComponentVersion) => `${r.componentName}|${r.componentIndex ?? ''}`
</script>

<template>
  <div data-test="logs-versions-tab">
    <Alert
      v-if="error"
      variant="destructive"
      role="alert"
      data-test="logs-versions-error"
    >
      <CircleAlert />
      <AlertDescription>{{ t('Error loading versions') }}</AlertDescription>
    </Alert>
    <DataTable
      v-else
      :columns="columns"
      :data="rows"
      mode="client"
      :loading="query.isFetching.value && !rows.length"
      :page-size-options="CLIENT_SIZES"
      :row-key="rowKey"
      :state="state"
      data-test="logs-versions"
      @update:state="onState"
    >
      <template #cell-componentName="{ row }">
        <span
          class="inline-flex items-center gap-2"
          data-test="logs-versions-name"
        >
          <component
            :is="componentIcon(row.componentName)"
            class="size-4 text-muted-foreground"
            :data-icon="row.componentName"
          />
          {{ row.componentName }}
        </span>
      </template>
    </DataTable>
  </div>
</template>
