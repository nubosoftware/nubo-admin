<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ColumnDef } from '@tanstack/vue-table'
import { Plus, Trash2 } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import DataTable from '@/components/app/DataTable.vue'
import DataTableToolbar from '@/components/app/DataTableToolbar.vue'
import SectionCard from '@/components/app/SectionCard.vue'
import { listGroups, type GroupRef } from '@/api/groups'
import type { TableState } from '@/lib/tableQuery'
import { usePageContext } from '@/composables/usePageContext'

const props = defineProps<{ groups: GroupRef[]; canInstall: boolean; readOnly?: boolean }>()
const emit = defineEmits<{ pick: [g: GroupRef]; remove: [g: GroupRef] }>()
const { t } = useI18n()

// Chat context: groups the app is installed for (the add-group list is not sent).
const typeCode = (g: GroupRef) => (g.groupName === 'All' ? 'Automatic' : !g.adDomain ? 'Manual' : 'Active Directory')
usePageContext('groups', () => ({
  view: 'details',
  summary: { count: props.groups.length, canInstall: props.canInstall },
  items: {
    kind: 'group',
    total: props.groups.length,
    sample: props.groups.map((g) => ({ name: g.groupName, adDomain: g.adDomain || null, type: typeCode(g) })),
  },
}))

// Inv §2.3: name All = Automatic, empty domain = Manual, else Active Directory.
function groupType(g: GroupRef): string {
  if (g.groupName === 'All') return t('Automatic')
  if (!g.adDomain) return t('Manual')
  return t('Active Directory')
}
const key = (g: GroupRef) => `${g.groupName}|${g.adDomain ?? ''}`
const typeCol = { id: 'adDomain', header: '', accessorFn: groupType }

const columns = computed<ColumnDef<GroupRef>[]>(() => [
  { id: 'groupName', accessorKey: 'groupName', header: t('Group Name') },
  { ...typeCol, header: t('Group Type') },
  { id: 'actions', header: t('Actions'), enableSorting: false },
])
const pickColumns = computed<ColumnDef<GroupRef>[]>(() => columns.value.slice(0, 2))
const state = ref<TableState>({ pageIndex: 0, pageSize: 10, sorting: [], globalFilter: '' })

const addOpen = ref(false)
const all = ref<GroupRef[]>([])
const loading = ref(false)
const pickState = ref<TableState>({ pageIndex: 0, pageSize: 10, sorting: [], globalFilter: '' })
let seq = 0
async function openAdd() {
  addOpen.value = true
  pickState.value = { pageIndex: 0, pageSize: 10, sorting: [], globalFilter: '' }
  all.value = []
  const mine = ++seq
  loading.value = true
  try {
    const r = await listGroups()
    if (mine === seq && Number(r.status) === 1) all.value = r.groups ?? []
  } catch {
    /* shell shows the network dialog */
  } finally {
    if (mine === seq) loading.value = false
  }
}
// A row click goes straight to the install confirmation (old page), opened over this list; the page closes the list
// only after Install / Add to Appstore (Cancel returns here).
function pick(g: GroupRef) {
  emit('pick', g)
}
defineExpose({ closeAdd: () => { addOpen.value = false } })
</script>

<template>
  <SectionCard
    :title="t('Groups')"
    data-test="app-card-groups"
  >
    <template
      v-if="canInstall && !readOnly"
      #actions
    >
      <Button
        data-test="app-add-groups"
        @click="openAdd"
      >
        <Plus class="size-4" />{{ t('Add Groups') }}
      </Button>
    </template>
    <p
      v-if="readOnly"
      class="mb-3 text-sm text-muted-foreground"
      data-test="app-managed-note"
    >
      {{ t('Managed by App Builder — use the Deployments tab') }}
    </p>
    <DataTable
      v-model:state="state"
      :columns="columns"
      :data="groups"
      mode="client"
      :row-key="key"
      data-test="app-groups"
    >
      <template #cell-actions="{ row }">
        <Button
          v-if="canInstall && !readOnly"
          variant="ghost"
          size="icon"
          class="text-destructive"
          :aria-label="t('Delete')"
          data-test="app-group-remove"
          @click.stop="emit('remove', row)"
        >
          <Trash2 class="size-4" />
        </Button>
      </template>
    </DataTable>
    <Dialog v-model:open="addOpen">
      <DialogContent
        class="max-w-3xl"
        data-test="app-addgroups-dialog"
      >
        <DialogHeader>
          <DialogTitle>{{ t('Add Groups') }}</DialogTitle>
          <DialogDescription class="sr-only">
            {{ t('Add Groups') }}
          </DialogDescription>
        </DialogHeader>
        <DataTable
          v-model:state="pickState"
          :columns="pickColumns"
          :data="all"
          mode="client"
          :loading="loading"
          :row-key="key"
          data-test="app-addgroups-table"
          @row-click="pick"
        >
          <template #toolbar>
            <DataTableToolbar
              :model-value="pickState.globalFilter"
              data-test="app-addgroups"
              @update:model-value="(v) => (pickState = { ...pickState, globalFilter: v, pageIndex: 0 })"
            />
          </template>
        </DataTable>
      </DialogContent>
    </Dialog>
  </SectionCard>
</template>
