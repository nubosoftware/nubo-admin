<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import type { ColumnDef } from '@tanstack/vue-table'
import { Loader2, Phone } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import DataTable from '@/components/app/DataTable.vue'
import DataTableToolbar from '@/components/app/DataTableToolbar.vue'
import EmptyState from '@/components/app/EmptyState.vue'
import PageHeader from '@/components/app/PageHeader.vue'
import { useConfirm } from '@/composables/useConfirm'
import {
  getAvailableNumbers,
  listDevices,
  subscribeToNumber,
  telephonyAction,
  type DeviceRow,
  type TelephonyAction,
} from '@/api/telephony'
import { enc } from '@/api/util'
import { formatDateTime } from '@/lib/format'
import { toServerQuery, type TableState } from '@/lib/tableQuery'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'

const { t } = useI18n()
const router = useRouter()
const session = useSessionStore()
const confirm = useConfirm()
const TOAST = { duration: 2000 }
const SIZES = [10, 25, 50, 100, 1000]

useUiStore().setBreadcrumbs([
  { title: session.productName, to: '/' },
  { title: t('Telephony'), to: '/Telephony' },
])

const enterprise = computed(() => session.isEnterprise)
const rows = ref<DeviceRow[]>([])
const total = ref(0)
const loading = ref(false)
const selected = ref<string[]>([])
// Same default as the old page: connect time, newest first.
const state = ref<TableState>({ pageIndex: 0, pageSize: 10, sorting: [{ id: 'last_login', desc: true }], globalFilter: '' })

const key = (d: DeviceRow) => `${d.email}:${d.imei}`

// The old page ignored a one-character search; only 0 or 2+ characters query the server.
const query = computed(() => {
  const s = state.value
  return toServerQuery({ ...s, globalFilter: s.globalFilter.length > 1 ? s.globalFilter : '' })
})

let seq = 0
async function load() {
  const mine = ++seq
  loading.value = true
  // Selection never outlives a refresh (ruling §3.7-4).
  selected.value = []
  try {
    const d = await listDevices(query.value)
    if (mine !== seq) return
    if (Number(d.status) === 1) {
      rows.value = d.devices
      total.value = d.count
    }
  } catch {
    /* network failures surface through the shell's network dialog */
  } finally {
    if (mine === seq) loading.value = false
  }
}
watch(
  () => (enterprise.value ? JSON.stringify(query.value) : ''),
  (q) => { if (q) void load() },
  { immediate: true },
)

function onSearch(q: string) {
  if (q === state.value.globalFilter) return
  state.value = { ...state.value, globalFilter: q, pageIndex: 0 }
}

const columns = computed<ColumnDef<DeviceRow>[]>(() => [
  { id: 'last_login', accessorFn: (r) => formatDateTime(r.last_login), header: t('Connect Time') },
  { id: 'user.lastname', accessorFn: (r) => r.user?.lastname ?? '', header: t('Last Name') },
  { id: 'user.firstname', accessorFn: (r) => r.user?.firstname ?? '', header: t('First Name') },
  { accessorKey: 'email', header: t('Email') },
  { accessorKey: 'devicename', header: t('Device Name') },
  { accessorKey: 'imei', header: t('Device ID') },
  { id: 'local_extension', accessorFn: (r) => r.local_extension ?? '', header: t('Extension') },
  { id: 'assigned_phone_number', accessorFn: (r) => r.assigned_phone_number ?? '', header: t('External Number') },
])

const open = (r: DeviceRow) => router.push(`/Profile/${enc(r.email)}`)

const picked = computed(() => rows.value.filter((r) => selected.value.includes(key(r))))
const canWrite = computed(() => session.checkPermission('/profiles', 'w'))
const canNumber = computed(() => session.checkPermission('@/', 'rw'))
const single = computed(() => (picked.value.length === 1 ? picked.value[0]! : undefined))
const busy = ref(false)

/** Sequential per-device action (old behaviour); one summary toast, then one refresh. */
async function runLocal(action: TelephonyAction) {
  const devices = [...picked.value]
  busy.value = true
  let ok = 0
  for (const d of devices) {
    try {
      const r = await telephonyAction(d.email, d.imei, action)
      if (Number(r.status) === 1) ok++
    } catch {
      /* counted as a failure */
    }
  }
  busy.value = false
  if (ok === devices.length) toast.success(t('Saved'), TOAST)
  else toast.error(t('telephony-partial', { ok, total: devices.length }), TOAST)
  await load()
}

async function removeLocal() {
  if (!(await confirm({ title: t('Remove Local Extension'), description: t('Are you sure you want to remove local extensions?'), destructive: true }))) return
  await runLocal('removeLocalExtension')
}

async function removeNumber() {
  const d = single.value
  if (!d) return
  if (!(await confirm({ title: t('Remove External Number'), description: t('Are you sure you want to remove external number?'), destructive: true }))) return
  busy.value = true
  try {
    const r = await telephonyAction(d.email, d.imei, 'removeNumber')
    if (Number(r.status) === 1) toast.success(t('Number Removed'), TOAST)
    else toast.error(t('Error'), TOAST)
  } catch {
    toast.error(t('Error'), TOAST)
  } finally {
    busy.value = false
  }
  await load()
}

// Number dialog
const numbersOpen = ref(false)
const numbersLoading = ref(false)
const numbers = ref<string[]>([])
const numberTarget = ref<DeviceRow>()

async function openNumbers() {
  const d = single.value
  if (!d) return
  numberTarget.value = d
  numbers.value = []
  numbersOpen.value = true
  numbersLoading.value = true
  try {
    const r = await getAvailableNumbers(d.email, d.imei)
    if (Number(r.status) !== 1) throw new Error('status')
    numbers.value = (r.availablePhoneNumbers ?? []).map((n) => n.phoneNumber)
  } catch {
    // Spinner always cleared: the dialog closes with an error (ruling §3.7-3).
    numbersOpen.value = false
    toast.error(t('Error'), TOAST)
  } finally {
    numbersLoading.value = false
  }
}

async function pick(phone: string) {
  const d = numberTarget.value
  if (!d) return
  numbersOpen.value = false
  try {
    const r = await subscribeToNumber(d.email, d.imei, phone)
    if (Number(r.status) === 1) toast.success(t('Number Added'), TOAST)
    else toast.error(t('Error'), TOAST)
  } catch {
    toast.error(t('Error'), TOAST)
  }
  await load()
}
</script>

<template>
  <div data-test="telephony-page">
    <PageHeader :title="t('Telephony')" />
    <EmptyState
      v-if="!enterprise"
      :icon="Phone"
      :title="t('Available in the Enterprise edition')"
      :description="t('telephony-enterprise-only')"
      data-test="telephony-enterprise-only"
    />
    <template v-else>
      <DataTable
        v-model:state="state"
        v-model:selected="selected"
        :columns="columns"
        :data="rows"
        mode="server"
        :total="total"
        :loading="loading"
        :page-size-options="SIZES"
        :row-key="key"
        selectable
        data-test="telephony"
        @row-click="open"
      >
        <template #toolbar>
          <DataTableToolbar
            :model-value="state.globalFilter"
            data-test="telephony"
            @update:model-value="onSearch"
          >
            <template v-if="canWrite && picked.length > 0">
              <Button
                :disabled="busy"
                data-test="telephony-add-ext"
                @click="runLocal('assignLocalExtension')"
              >
                {{ t('Add Local Extension') }}
              </Button>
              <Button
                variant="outline"
                :disabled="busy"
                data-test="telephony-remove-ext"
                @click="removeLocal"
              >
                {{ t('Remove Local Extension') }}
              </Button>
            </template>
            <Button
              v-if="canNumber && single && !single.assigned_phone_number"
              :disabled="busy"
              data-test="telephony-add-number"
              @click="openNumbers"
            >
              {{ t('Add External Number') }}
            </Button>
            <Button
              v-if="canNumber && single && single.assigned_phone_number"
              variant="outline"
              :disabled="busy"
              data-test="telephony-remove-number"
              @click="removeNumber"
            >
              {{ t('Remove External Number') }}
            </Button>
          </DataTableToolbar>
        </template>
      </DataTable>
      <Dialog v-model:open="numbersOpen">
        <DialogContent
          class="max-w-lg"
          data-test="telephony-numbers-dialog"
        >
          <DialogHeader>
            <DialogTitle>{{ t('Select Number') }}</DialogTitle>
          </DialogHeader>
          <div
            v-if="numbersLoading"
            class="flex justify-center py-8"
            data-test="telephony-numbers-loading"
          >
            <Loader2 class="size-6 animate-spin text-muted-foreground" />
          </div>
          <p
            v-else-if="numbers.length === 0"
            class="py-6 text-center text-sm text-muted-foreground"
          >
            {{ t('No results') }}
          </p>
          <ul
            v-else
            class="max-h-80 divide-y overflow-auto rounded-md border"
          >
            <li
              v-for="n in numbers"
              :key="n"
            >
              <button
                type="button"
                class="w-full px-3 py-2 text-start hover:bg-muted"
                :data-test="`telephony-number-${n}`"
                @click="pick(n)"
              >
                {{ n }}
              </button>
            </li>
          </ul>
        </DialogContent>
      </Dialog>
    </template>
  </div>
</template>
