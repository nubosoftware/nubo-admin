<script setup lang="ts">
import { computed, h, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ColumnDef } from '@tanstack/vue-table'
import { Check, X } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import DataTable from '@/components/app/DataTable.vue'
import { approve, listApprovals } from '@/api/approvals'
import type { TableState } from '@/lib/tableQuery'
import { useSessionStore } from '@/stores/session'
import { usePageContext } from '@/composables/usePageContext'
import { CLIENT_SIZES, fromTableState, toTableState, type Opts } from './state'

interface ApprovalRow {
  key: string
  profile: string
  email: string
  deviceid: string
  devicetype: string
  type: string
}

const options = defineModel<Opts>('options', { required: true })
const emit = defineEmits<{ count: [n: number] }>()
const { t } = useI18n()
const session = useSessionStore()
const canWrite = computed(() => session.checkPermission('/profiles', 'w'))

const rows = ref<ApprovalRow[]>([])
const loading = ref(false)
const selected = ref<string[]>([])
const state = computed(() => toTableState(options.value))

// Chat context: pending approvals. Device ids (IMEI on Android) stay out (ruling B2); the device type is enough.
usePageContext('approvals', () => ({
  view: 'list',
  summary: { total: rows.value.length, selected: selected.value.length, canApprove: canWrite.value },
  items: {
    kind: 'approval',
    total: rows.value.length,
    sample: rows.value.map((r) => ({ email: r.email, deviceType: r.devicetype, approvalType: r.type })),
  },
  selection: {
    kind: 'profile',
    ids: [...new Set(rows.value.filter((r) => selected.value.includes(r.key)).map((r) => r.email))],
  },
}))

// Other server values render an empty cell (inv §2.3).
const typeLabels: Record<string, string> = {
  activate: 'Activate Device',
  'unlock passcode': 'Unlock Device',
  'reset passcode': 'Reset Password',
  'reset biometric': 'Reset Biometric Key',
  admin: 'Activate Control Panel',
  'admin reset': 'Reset Admin Password',
  'unlock admin': 'Unlock Admin',
  'reset otp': 'Reset OTP Code',
}

onMounted(async () => {
  loading.value = true
  try {
    const d = await listApprovals()
    if (Number(d.status) === 1) {
      rows.value = (d.profiles ?? []).flatMap((p) =>
        (p.devices ?? []).map((dev) => ({
          key: `${p.email}_${dev.deviceid}_${dev.type}`,
          profile: `${p.firstName ?? ''} ${p.lastName ?? ''} ${p.email}`.trim(),
          email: p.email,
          deviceid: dev.deviceid,
          devicetype: dev.devicetype ?? '',
          type: dev.type,
        })),
      )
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
watch(() => rows.value.length, (n) => emit('count', n))
watch(loading, (l) => { if (!l) emit('count', rows.value.length) })

async function decide(row: ApprovalRow, ok: boolean) {
  try {
    const d = await approve(row.email, row.deviceid, row.type, ok)
    if (Number(d.status) !== 1) throw new Error('not approved')
    // Remove exactly this row (email + deviceid + type), not its siblings.
    rows.value = rows.value.filter((r) => r.key !== row.key)
    selected.value = selected.value.filter((k) => k !== row.key)
  } catch {
    toast.error(t('Error'), { duration: 2000 })
  }
}

function decideSelected(ok: boolean) {
  const chosen = rows.value.filter((r) => selected.value.includes(r.key))
  selected.value = []
  for (const r of chosen) void decide(r, ok)
}

const columns = computed<ColumnDef<ApprovalRow>[]>(() => [
  { accessorKey: 'devicetype', header: t('Device Type') },
  {
    accessorKey: 'type',
    header: t('Approval Type'),
    cell: (c) => {
      const key = typeLabels[c.getValue() as string]
      return key ? h(Badge, { variant: 'secondary' }, () => t(key)) : ''
    },
  },
  { id: 'actions', header: '', enableSorting: false },
])
const onState = (s: TableState | undefined) => {
  if (s) options.value = fromTableState(s)
}
</script>

<template>
  <DataTable
    v-model:selected="selected"
    :columns="columns"
    :data="rows"
    mode="client"
    :loading="loading"
    :page-size-options="CLIENT_SIZES"
    :row-key="(r: ApprovalRow) => r.key"
    selectable
    expandable
    :group-by="(r: ApprovalRow) => r.profile"
    :state="state"
    data-test="profiles-approvals"
    @update:state="onState"
  >
    <template
      v-if="selected.length && canWrite"
      #toolbar
    >
      <div class="flex items-center gap-2">
        <Button
          data-test="approvals-approve-selected"
          @click="decideSelected(true)"
        >
          <Check class="size-4" />{{ t('Approve Selected') }}
        </Button>
        <Button
          variant="destructive"
          data-test="approvals-disapprove-selected"
          @click="decideSelected(false)"
        >
          <X class="size-4" />{{ t('Disapprove Selected') }}
        </Button>
      </div>
    </template>
    <template #cell-actions="{ row }">
      <div
        v-if="canWrite"
        class="flex items-center gap-1"
        @click.stop
      >
        <Button
          variant="ghost"
          size="icon"
          class="size-8 text-success"
          :aria-label="t('Approve')"
          data-test="approvals-approve"
          @click="decide(row, true)"
        >
          <Check class="size-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          class="size-8 text-destructive"
          :aria-label="t('Disapprove')"
          data-test="approvals-disapprove"
          @click="decide(row, false)"
        >
          <X class="size-4" />
        </Button>
      </div>
    </template>
    <template #expanded="{ row }">
      {{ t('profiles-device-id', { id: row.deviceid }) }}
    </template>
  </DataTable>
</template>
