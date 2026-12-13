<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import type { ColumnDef } from '@tanstack/vue-table'
import { Button } from '@/components/ui/button'
import DataTable from '@/components/app/DataTable.vue'
import SectionCard from '@/components/app/SectionCard.vue'
import StatusBadge from '@/components/app/StatusBadge.vue'
import { useConfirm } from '@/composables/useConfirm'
import { addDevice, deleteDevice, deviceAction, type DeviceAction } from '@/api/devices'
import { deleteStorage, getStorage } from '@/api/storage'
import type { ProfileDetails } from '@/api/profiles'
import { formatDateTime, formatStorage } from '@/lib/format'
import { useSessionStore } from '@/stores/session'
import { usePageContext } from '@/composables/usePageContext'
import AddDeviceDialog from './AddDeviceDialog.vue'

type Device = NonNullable<ProfileDetails['devices']>[number]
const props = defineProps<{ email: string; devices: Device[] }>()
const emit = defineEmits<{ reload: [] }>()
const { t } = useI18n()
const session = useSessionStore()
const confirm = useConfirm()
const canWrite = computed(() => session.checkPermission('/profiles', 'w'))
const TOAST = { duration: 2000 }
const on = (v: unknown) => v === true || v === 'true' || Number(v) === 1
const ok = (r: { status: string | number }) => Number(r.status) === 1

// Chat context: device count + the first 3 devices, without IMEI (ruling B2).
usePageContext('devices', () => ({
  view: 'details',
  summary: {
    deviceCount: props.devices.length,
    onlineDevices: props.devices.filter((d) => on(d.isOnline)).length,
    canEdit: canWrite.value,
  },
  items: {
    kind: 'device',
    total: props.devices.length,
    sample: props.devices.slice(0, 3).map((d) => ({
      name: d.deviceName,
      isOnline: on(d.isOnline),
      isActive: d.isActive === undefined ? null : on(d.isActive),
      platform: d.platform ?? null,
      storageSize: sizes.value[d.IMEI] || null,
    })),
  },
}))

// Ruling §3.6-3: sizes are fetched when the tab opens and every time the devices reload.
const sizes = ref<Record<string, string>>({})
watch(
  () => props.devices,
  async (devs) => {
    sizes.value = Object.fromEntries(devs.map((d) => [d.IMEI, '']))
    const email = props.email
    const entries = await Promise.all(
      devs.map(async (d): Promise<[string, string]> => {
        try {
          const r = await getStorage(email, d.IMEI)
          return [d.IMEI, ok(r) && r.data ? formatStorage(r.data) : t('N/A')]
        } catch {
          return [d.IMEI, t('Error')]
        }
      }),
    )
    if (props.devices === devs) sizes.value = Object.fromEntries(entries)
  },
  { immediate: true },
)

const columns = computed<ColumnDef<Device>[]>(() => [
  { id: 'deviceName', accessorKey: 'deviceName', header: t('Name') },
  { id: 'IMEI', accessorKey: 'IMEI', header: t('ID') },
  { id: 'insertTime', accessorKey: 'insertTime', header: t('Created'), cell: (c) => formatDateTime(c.row.original.insertTime) },
  { id: 'isOnline', header: t('Online'), accessorFn: (d) => (on(d.isOnline) ? 1 : 0) },
  { id: 'platform', accessorKey: 'platform', header: t('Platform') },
  { id: 'gateway', accessorKey: 'gateway', header: t('Gateway') },
  { id: 'localid', accessorKey: 'localid', header: t('Local ID') },
  { id: 'storage', header: t('Storage Size'), enableSorting: false },
  { id: 'actions', header: t('Actions'), enableSorting: false },
])

async function act(d: Device, action: DeviceAction) {
  try {
    const r = await deviceAction(props.email, d.IMEI, action)
    const s = Number(r.status)
    // Inv §3.6-1 (kept): the old page treats status 0 as success for "disable".
    const success = action === 'disable' ? s === 1 || s === 0 : s === 1
    if (success) {
      toast.success(t({ endSession: 'Session closed', disable: 'Device disabled', enable: 'Device enabled' }[action]), TOAST)
      emit('reload')
    } else {
      toast.error(t('Error'), TOAST)
    }
  } catch {
    toast.error(t('Error'), TOAST)
  }
}

async function remove(d: Device) {
  if (!(await confirm({ title: t('Are you sure you want to delete device?'), confirmText: t('OK'), destructive: true }))) return
  try {
    await deleteDevice(props.email, d.IMEI)
    // Inv §3.6-4 (kept): the old page does not look at the response status.
    toast.success(t('Deleted'), TOAST)
    emit('reload')
  } catch {
    toast.error(t('Error'), TOAST)
  }
}

async function resetData(d: Device) {
  const yes = await confirm({
    title: t('Are you sure you want to reset data for this device?'),
    description: t('This will permanently delete all data stored for this device.'),
    confirmText: t('Reset Data'),
    destructive: true,
  })
  if (!yes) return
  try {
    const r = await deleteStorage(props.email, d.IMEI)
    if (ok(r)) {
      toast.success(t('Device data reset successfully'), TOAST)
      emit('reload')
    } else {
      toast.error(t('Error resetting device data'), TOAST)
    }
  } catch {
    toast.error(t('Error resetting device data'), TOAST)
  }
}

const addOpen = ref(false)
async function onAdd(name: string, uid: string) {
  addOpen.value = false
  try {
    await addDevice(props.email, uid, name)
    // Inv §3.6-4 (kept): no status check.
    toast.success(t('Added'), TOAST)
    emit('reload')
  } catch {
    toast.error(t('Error'), TOAST)
  }
}
</script>

<template>
  <SectionCard
    :title="t('Devices')"
    data-test="devices-card"
  >
    <template
      v-if="canWrite"
      #actions
    >
      <Button
        size="sm"
        data-test="devices-add"
        @click="addOpen = true"
      >
        {{ t('Add Device') }}
      </Button>
    </template>
    <DataTable
      :columns="columns"
      :data="devices"
      mode="client"
      :row-key="(d) => d.IMEI"
      data-test="devices-table"
    >
      <template #cell-isOnline="{ row }">
        <div class="flex flex-wrap gap-2">
          <StatusBadge
            v-if="on(row.isOnline)"
            tone="ok"
            :label="t('Online')"
          />
          <StatusBadge
            v-else-if="on(row.isActive)"
            tone="neutral"
            :label="t('Offline')"
          />
          <StatusBadge
            v-if="!on(row.isActive)"
            tone="bad"
            :label="t('Disabled')"
          />
        </div>
      </template>
      <template #cell-storage="{ row }">
        <span v-if="sizes[row.IMEI] === ''">{{ t('Loading...') }}</span>
        <span v-else>{{ sizes[row.IMEI] ?? t('N/A') }}</span>
      </template>
      <template #cell-actions="{ row }">
        <div
          v-if="canWrite"
          class="flex flex-wrap gap-1"
        >
          <Button
            v-if="on(row.isOnline)"
            size="sm"
            variant="outline"
            data-test="devices-end-session"
            @click.stop="act(row, 'endSession')"
          >
            {{ t('End Session') }}
          </Button>
          <Button
            v-else-if="on(row.isActive)"
            size="sm"
            variant="outline"
            data-test="devices-disable"
            @click.stop="act(row, 'disable')"
          >
            {{ t('Disable') }}
          </Button>
          <Button
            v-else
            size="sm"
            variant="outline"
            data-test="devices-enable"
            @click.stop="act(row, 'enable')"
          >
            {{ t('Enable') }}
          </Button>
          <Button
            v-if="!on(row.isOnline)"
            size="sm"
            variant="outline"
            class="text-destructive"
            data-test="devices-delete"
            @click.stop="remove(row)"
          >
            {{ t('Delete') }}
          </Button>
          <Button
            size="sm"
            variant="outline"
            data-test="devices-reset"
            @click.stop="resetData(row)"
          >
            {{ t('Data Reset') }}
          </Button>
        </div>
      </template>
    </DataTable>
    <AddDeviceDialog
      v-model:open="addOpen"
      @save="onAdd"
    />
  </SectionCard>
</template>
