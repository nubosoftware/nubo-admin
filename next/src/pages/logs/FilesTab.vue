<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useQuery } from '@tanstack/vue-query'
import type { ColumnDef } from '@tanstack/vue-table'
import { CircleAlert, Download, TriangleAlert } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import DataTable from '@/components/app/DataTable.vue'
import { errText } from '@/lib/httpError'
import { downloadLogFile, listLogFiles, type LogFile } from '@/api/logs'
import { downloadBlob } from '@/lib/download'
import { formatDateTime } from '@/lib/format'
import { fromTableState, toTableState, type Opts, type TableState } from '@/lib/tableQuery'
import { CLIENT_SIZES } from './state'
import { usePageContext } from '@/composables/usePageContext'

const options = defineModel<Opts>('options', { required: true })
const { t } = useI18n()

// Reloaded every time the tab opens (old refreshFiles on tab select); its own error state (ruling §7.8-18/20).
const query = useQuery({ queryKey: ['logs', 'files'], queryFn: listLogFiles, staleTime: 0, refetchOnMount: 'always' })
const ok = computed(() => (query.data.value && Number(query.data.value.status) === 1 ? query.data.value : undefined))
const files = computed<LogFile[]>(() => ok.value?.files ?? [])
const disabled = computed(() => !query.isError.value && Number(query.data.value?.status) === 2)
const error = computed(() => {
  if (query.isError.value) return t('Error loading log files')
  const d = query.data.value
  if (!d || Number(d.status) === 1 || Number(d.status) === 2) return ''
  return d.message || `${t('Error')}: ${d.status}`
})

// Chat context: file count and the 5 most recently modified files (no new fetch).
usePageContext('files', () => ({
  view: 'logs',
  summary: { total: files.value.length, downloadDisabled: disabled.value },
  items: {
    kind: 'logFile',
    total: files.value.length,
    sample: [...files.value]
      .sort((a, b) => String(b.lastModified ?? '').localeCompare(String(a.lastModified ?? '')))
      .slice(0, 5)
      .map((f) => ({ path: f.path, size: f.sizeStr, lastModified: f.lastModified })),
  },
  ...(error.value ? { error: error.value } : {}),
}))

async function download(f: LogFile) {
  try {
    await downloadBlob(await downloadLogFile(f.path), f.path.split('/').pop() || f.path)
  } catch (e) {
    // A JSON error reply is not saved as the file (ruling §7.8-17); its message is shown when it has one.
    // An HTTP error shows the server's message from its JSON body, never axios's English text.
    const raw = errText(e, '')
    const msg = raw !== 'Error' ? raw : ''
    toast.error(msg ? `${t('Download failed')}: ${msg}` : t('Download failed'), { duration: 2000 })
  }
}

const state = computed(() => toTableState(options.value))
function onState(s: TableState | undefined) {
  if (s) options.value = fromTableState(s)
}
const columns = computed<ColumnDef<LogFile>[]>(() => [
  { id: 'path', accessorKey: 'path', header: t('File') },
  // Shows sizeStr, sorts by bytes.
  { id: 'size', accessorKey: 'size', header: t('Size'), cell: (c) => c.row.original.sizeStr },
  { id: 'lastModified', accessorKey: 'lastModified', header: t('Last Modified'), cell: (c) => formatDateTime(c.row.original.lastModified) },
  { id: 'actions', header: () => t('Download'), enableSorting: false },
])
</script>

<template>
  <div data-test="logs-files-tab">
    <Alert
      v-if="disabled"
      data-test="logs-files-warning"
    >
      <TriangleAlert class="text-warning" />
      <AlertDescription>{{ t('Logs download is disabled') }}</AlertDescription>
    </Alert>
    <Alert
      v-else-if="error"
      variant="destructive"
      role="alert"
      data-test="logs-files-error"
    >
      <CircleAlert />
      <AlertDescription>{{ error }}</AlertDescription>
    </Alert>
    <DataTable
      v-else
      :columns="columns"
      :data="files"
      mode="client"
      :loading="query.isFetching.value && !files.length"
      :page-size-options="CLIENT_SIZES"
      :row-key="(f: LogFile) => f.path"
      :state="state"
      data-test="logs-files"
      @update:state="onState"
      @row-click="download"
    >
      <template #cell-actions="{ row }">
        <Button
          variant="ghost"
          size="icon"
          :aria-label="t('Download')"
          :title="t('Download')"
          data-test="logs-files-download"
          @click.stop="download(row)"
        >
          <Download class="size-4" />
        </Button>
      </template>
    </DataTable>
  </div>
</template>
