<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import type { ColumnDef } from '@tanstack/vue-table'
import { Button } from '@/components/ui/button'
import DataTable from '@/components/app/DataTable.vue'
import ReadonlyField from '@/components/app/ReadonlyField.vue'
import SectionCard from '@/components/app/SectionCard.vue'
import { getLogs, type LogRow } from '@/api/logs'
import { sendTestNotification } from '@/api/notifications'
import { formatDateTime } from '@/lib/format'
import { useSessionStore } from '@/stores/session'
import { usePageContext } from '@/composables/usePageContext'
import type { TableState } from '@/lib/tableQuery'

const props = defineProps<{ email: string; details: Record<string, unknown> }>()
const { t } = useI18n()
const session = useSessionStore()
const canWrite = computed(() => session.checkPermission('/profiles', 'w'))

const rows = ref<LogRow[]>([])
const loading = ref(true)
const state = ref<TableState>({ pageIndex: 0, pageSize: 20, sorting: [{ id: 'Time', desc: true }], globalFilter: '' })

const columns = computed<ColumnDef<LogRow>[]>(() => [
  { id: 'Time', accessorKey: 'Time', header: t('Time'), cell: (c) => formatDateTime(c.row.original.Time) },
  { id: 'ComponentType', accessorKey: 'ComponentType', header: t('Component') },
  { id: 'Message', accessorKey: 'Message', header: t('Message') },
])

const text = (k: string) => String(props.details[k] ?? '')
const when = (k: string) => formatDateTime(props.details[k] as string | undefined)

// Chat context: activity facts + the 3 most recent important logs already loaded by this tab.
usePageContext('activity', () => ({
  view: 'details',
  summary: {
    lastActivity: when('lastActivityTime') || null,
    dataCenter: text('dataCenter') || null,
    storageUsage: text('storageUsage') || null,
  },
  items: {
    kind: 'log',
    total: rows.value.length,
    sample: [...rows.value]
      .sort((a, b) => String(b.Time ?? '').localeCompare(String(a.Time ?? '')))
      .slice(0, 3)
      .map((l) => ({ time: l.Time, component: l.ComponentType, message: l.Message })),
  },
}))

// Fetched every time the tab opens (inv §3.2 #19): last 5 days, important, 200 rows.
onMounted(async () => {
  try {
    const r = await getLogs({ u: props.email, mtype: 'important', limit: 200, s: Math.floor(Date.now() / 1000) - 5 * 86400 })
    if (Number(r.status) === 1) rows.value = r.logs ?? []
    else toast.error(t('Error'), { duration: 2000 })
  } catch {
    /* old page: table stops loading */
  } finally {
    loading.value = false
  }
})

async function notify() {
  try {
    const r = await sendTestNotification(props.email)
    if (Number(r.status) === 1) toast.success(t('Notification Sent'), { duration: 2000 })
    else toast.error(t('Notification Error'), { duration: 2000 })
  } catch {
    toast.error(t('Notification Error'), { duration: 2000 })
  }
}
</script>

<template>
  <div class="grid gap-4">
    <SectionCard
      :title="t('Activity')"
      data-test="activity-card"
    >
      <template
        v-if="canWrite"
        #actions
      >
        <Button
          variant="outline"
          size="sm"
          data-test="activity-notify"
          @click="notify"
        >
          {{ t('Notification Test') }}
        </Button>
      </template>
      <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <ReadonlyField
          :label="t('Last Login')"
          :value="when('lastActivityTime')"
          data-test="activity-lastActivityTime"
        />
        <ReadonlyField
          :label="t('Data Center')"
          :value="text('dataCenter')"
          data-test="activity-dataCenter"
        />
        <ReadonlyField
          :label="t('Storage Usage')"
          :value="text('storageUsage')"
          data-test="activity-storageUsage"
        />
        <ReadonlyField
          :label="t('EWS Subscription')"
          :value="when('subscriptionUpdateDate')"
          data-test="activity-subscriptionUpdateDate"
        />
      </div>
    </SectionCard>
    <SectionCard
      :title="t('Activity Log')"
      data-test="activity-log-card"
    >
      <DataTable
        v-model:state="state"
        :columns="columns"
        :data="rows"
        mode="client"
        :loading="loading"
        :page-size-options="[20, 50, 100]"
        :row-key="(r) => `${r.Time}|${r.ComponentType}|${r.Message}`"
        data-test="activity-logs"
      />
    </SectionCard>
  </div>
</template>
