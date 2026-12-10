<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { ColumnDef } from '@tanstack/vue-table'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import DataTable from '@/components/app/DataTable.vue'
import DataTableToolbar from '@/components/app/DataTableToolbar.vue'
import { listProfiles, type ProfileRow } from '@/api/profiles'
import { toServerQuery, type TableState } from '@/lib/tableQuery'

/**
 * Selection is kept by email across pages and searches (until the dialog reopens).
 * Server-paged profile picker (inv §5.3, §6.3). `mode="select"`: checkboxes (no select-all; rows in `exclude`
 * disabled) and a confirm button emitting `confirm(emails)`. `mode="navigate"`: a row click emits `navigate(email)`.
 */
const props = withDefaults(
  defineProps<{
    title: string
    exclude?: Set<string>
    adminFilter?: 'Y' | 'N'
    confirmLabel?: string
    mode?: 'select' | 'navigate'
    saving?: boolean
    /** Runs the assignment itself; resolving `false` keeps the dialog open, anything else closes it. */
    assign?: (emails: string[]) => Promise<boolean | void>
  }>(),
  { exclude: () => new Set<string>(), adminFilter: undefined, confirmLabel: undefined, mode: 'select', saving: false, assign: undefined },
)
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ confirm: [emails: string[]]; navigate: [email: string] }>()
const { t } = useI18n()

const rows = ref<ProfileRow[]>([])
const total = ref(0)
const loading = ref(false)
const selected = ref<string[]>([])
const state = ref<TableState>({ pageIndex: 0, pageSize: 5, sorting: [], globalFilter: '' })

const columns = computed<ColumnDef<ProfileRow>[]>(() => [
  { accessorKey: 'lastName', header: t('Last Name') },
  { accessorKey: 'firstName', header: t('First Name') },
  { accessorKey: 'email', header: t('Email') },
])

let seq = 0
async function load() {
  const mine = ++seq
  loading.value = true
  try {
    const q = toServerQuery(state.value)
    const d = await listProfiles(props.adminFilter ? { ...q, adminFilter: props.adminFilter } : q)
    if (mine !== seq) return
    if (d.status == 1) {
      rows.value = d.profiles
      total.value = d.totalItems
    }
  } catch {
    /* network errors are surfaced by the shared client */
  } finally {
    if (mine === seq) loading.value = false
  }
}

// One request per open: on later opens the state reassignment triggers the state watcher below;
// the immediate first run happens before that watcher exists, so it loads explicitly.
watch(open, (v, old) => {
  if (v) {
    selected.value = []
    state.value = { pageIndex: 0, pageSize: state.value.pageSize, sorting: [], globalFilter: '' }
    if (old === undefined) load()
  }
}, { immediate: true })
watch(state, () => { if (open.value) load() }, { deep: true })

const selectable = (r: ProfileRow) => !props.exclude.has(r.email)
const busy = ref(false)
async function onConfirm() {
  const emails = [...selected.value]
  if (!props.assign) return emit('confirm', emails)
  busy.value = true
  try {
    if ((await props.assign(emails)) !== false) open.value = false
  } finally {
    busy.value = false
  }
}
const onRowClick = (r: ProfileRow) => { if (props.mode === 'navigate') emit('navigate', r.email) }
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent
      class="max-w-3xl"
      data-test="addprofiles-dialog"
    >
      <DialogHeader>
        <DialogTitle>{{ title }}</DialogTitle>
        <DialogDescription class="sr-only">
          {{ title }}
        </DialogDescription>
      </DialogHeader>
      <DataTable
        v-model:state="state"
        v-model:selected="selected"
        :columns="columns"
        :data="rows"
        mode="server"
        :total="total"
        :loading="loading"
        :page-size-options="[5, 10, 15, 25]"
        :row-key="(r: ProfileRow) => r.email"
        :selectable="mode === 'select' ? selectable : false"
        :select-all="false"
        data-test="addprofiles-table"
        @row-click="onRowClick"
      >
        <template #toolbar>
          <DataTableToolbar
            :model-value="state.globalFilter"
            data-test="addprofiles"
            @update:model-value="(v) => (state = { ...state, globalFilter: v, pageIndex: 0 })"
          />
        </template>
      </DataTable>
      <DialogFooter v-if="mode === 'select'">
        <Button
          data-test="addprofiles-assign"
          :disabled="selected.length === 0 || saving || busy"
          @click="onConfirm"
        >
          {{ confirmLabel ?? t('Assign Selected Profiles') }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
