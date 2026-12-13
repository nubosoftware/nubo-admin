<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import type { ColumnDef } from '@tanstack/vue-table'
import DataTable from '@/components/app/DataTable.vue'
import { listOnlineProfiles, type OnlineProfile } from '@/api/profiles'
import type { TableState } from '@/lib/tableQuery'
import { usePageContext } from '@/composables/usePageContext'
import { CLIENT_SIZES, fromTableState, toTableState, type Opts } from './state'

type Device = NonNullable<OnlineProfile['user_devices']>[number]

const options = defineModel<Opts>('options', { required: true })
const emit = defineEmits<{ count: [n: number] }>()
const { t } = useI18n()
const router = useRouter()

const rows = ref<OnlineProfile[]>([])
const loading = ref(false)
const state = computed(() => toTableState(options.value))

// Chat context: who is online (name, email, device count; no device ids).
usePageContext('online', () => ({
  view: 'list',
  summary: { total: rows.value.length },
  items: {
    kind: 'onlineProfile',
    total: rows.value.length,
    sample: rows.value.map((r) => ({
      name: `${r.firstname ?? ''} ${r.lastname ?? ''}`.trim(),
      email: r.email,
      deviceCount: r.user_devices?.length ?? 0,
    })),
  },
}))

// Loaded when the tab is selected (it is mounted then); no auto-refresh (inv §2.3).
onMounted(async () => {
  loading.value = true
  try {
    const d = await listOnlineProfiles()
    if (Number(d.status) === 1) {
      rows.value = d.profiles ?? []
      emit('count', rows.value.length)
      // A restored page beyond the data would show an empty table.
      if (options.value.page > 1 && (options.value.page - 1) * options.value.itemsPerPage >= rows.value.length) {
        options.value = { ...options.value, page: 1 }
      }
    }
  } catch {
    /* network failures surface through the shell's network dialog */
  } finally {
    loading.value = false
  }
})

const columns = computed<ColumnDef<OnlineProfile>[]>(() => [
  { accessorKey: 'lastname', header: t('Last Name') },
  { accessorKey: 'firstname', header: t('First Name') },
  { accessorKey: 'email', header: t('Email') },
])
const deviceColumns = computed<ColumnDef<Device>[]>(() => [
  { accessorKey: 'devicename', header: t('Device Name'), enableSorting: false },
  { accessorKey: 'imei', header: t('Device ID'), enableSorting: false },
  { accessorKey: 'gateway', header: t('Gateway'), enableSorting: false },
  { accessorKey: 'platform', header: t('Platform'), enableSorting: false },
  { accessorKey: 'localid', header: t('Local ID'), enableSorting: false },
])
const onState = (s: TableState | undefined) => {
  if (s) options.value = fromTableState(s)
}
</script>

<template>
  <DataTable
    :columns="columns"
    :data="rows"
    mode="client"
    :loading="loading"
    :page-size-options="CLIENT_SIZES"
    :row-key="(r: OnlineProfile) => r.email"
    expandable
    :state="state"
    data-test="profiles-online"
    @update:state="onState"
    @row-click="(r: OnlineProfile) => router.push(`/Profile/${encodeURIComponent(r.email)}`)"
  >
    <template #expanded="{ row }">
      <DataTable
        :columns="deviceColumns"
        :data="row.user_devices ?? []"
        mode="client"
        :page-size-options="CLIENT_SIZES"
        :row-key="(d: Device) => d.imei"
        :data-test="`profiles-online-devices-${row.email}`"
      />
    </template>
  </DataTable>
</template>
