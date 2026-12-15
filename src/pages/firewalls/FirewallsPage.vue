<script setup lang="ts">
import { computed, ref, watch, watchEffect } from 'vue'
import type { ColumnDef } from '@tanstack/vue-table'
import { Plus, ShieldCheck, Trash2 } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import DataTable from '@/components/app/DataTable.vue'
import DataTableToolbar from '@/components/app/DataTableToolbar.vue'
import EmptyState from '@/components/app/EmptyState.vue'
import PageHeader from '@/components/app/PageHeader.vue'
import { addFirewall, deleteFirewall, listFirewalls, type FirewallListItem } from '@/api/firewalls'
import { useConfirm } from '@/composables/useConfirm'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import type { TableState } from '@/lib/tableQuery'

const { t } = useI18n()
const router = useRouter()
const session = useSessionStore()
const ui = useUiStore()
const confirm = useConfirm()
const TOAST = { duration: 2000 }

const rows = ref<FirewallListItem[]>([])
const loading = ref(true)
const loadFailed = ref(false)
const state = ref<TableState>({ pageIndex: 0, pageSize: 10, sorting: [], globalFilter: '' })
const addOpen = ref(false)
const newName = ref('')
const nameError = ref(false)
const adding = ref(false)

watchEffect(() => ui.setBreadcrumbs([{ title: session.productName, to: '/' }, { title: t('Firewalls'), to: '/Firewalls' }]))

const columns = computed<ColumnDef<FirewallListItem>[]>(() => [
  { accessorKey: 'firewall_name', header: t('Name') },
  { id: 'actions', header: t('Actions'), enableSorting: false, cell: () => '' },
])

async function load() {
  loading.value = true
  loadFailed.value = false
  try {
    const d = await listFirewalls()
    if (d.status == 1) rows.value = d.results
    else loadFailed.value = true
  } catch {
    loadFailed.value = true
  } finally {
    loading.value = false
  }
}
// The enterprise flag may arrive after the page mounted (session refresh): load as soon as it turns true.
watch(
  () => session.isEnterprise,
  (enterprise) => {
    if (enterprise) void load()
  },
  { immediate: true },
)

function openAdd() {
  newName.value = ''
  nameError.value = false
  addOpen.value = true
}

async function add() {
  const name = newName.value.trim()
  nameError.value = !name
  if (!name || adding.value) return
  adding.value = true
  try {
    const d = await addFirewall(name)
    const fid = d.firewall?.firewall_id
    if (d.status == 1 && fid !== undefined && fid !== null && String(fid) !== '') {
      toast.success(t('Firewall Added'), TOAST)
      addOpen.value = false
      router.push(`/Firewall/${encodeURIComponent(String(fid))}`)
    } else if (d.status == 1) {
      // Success without an id: never open /Firewall/undefined; show the list (the firewall may exist now).
      toast.error(t('Error'), TOAST)
      addOpen.value = false
      void load()
    } else toast.error(t('Error'), TOAST)
  } catch {
    toast.error(t('Error'), TOAST)
  } finally {
    adding.value = false
  }
}

async function remove(f: FirewallListItem) {
  const yes = await confirm({
    title: t('Remove Firewall'),
    description: t('Are you sure you want to remove the selected firewall? All rules will be deleted.'),
    confirmText: t('Remove Firewall'),
    destructive: true,
  })
  if (!yes) return
  try {
    const d = await deleteFirewall(f.firewall_id)
    if (d.status == 1) {
      toast.success(t('Firewall removed'), TOAST)
      await load()
    } else toast.error(t('Error'), TOAST)
  } catch {
    toast.error(t('Error'), TOAST)
  }
}
</script>

<template>
  <div data-test="firewalls-page">
    <PageHeader :title="t('Firewalls')">
      <template
        v-if="session.isEnterprise"
        #actions
      >
        <Button
          data-test="firewalls-new"
          @click="openAdd"
        >
          <Plus class="size-4" />{{ t('New Firewall') }}
        </Button>
      </template>
    </PageHeader>
    <EmptyState
      v-if="!session.isEnterprise"
      :icon="ShieldCheck"
      :title="t('Available in the Enterprise edition')"
      :description="t('Firewalls are part of the Enterprise edition.')"
      data-test="firewalls-gate"
    />
    <EmptyState
      v-else-if="loadFailed"
      :icon="ShieldCheck"
      :title="t('Could not load the firewalls')"
      data-test="firewalls-error"
    >
      <template #action>
        <Button
          variant="outline"
          data-test="firewalls-retry"
          @click="load"
        >
          {{ t('Retry') }}
        </Button>
      </template>
    </EmptyState>
    <DataTable
      v-else
      v-model:state="state"
      :columns="columns"
      :data="rows"
      mode="client"
      :loading="loading"
      :row-key="(f: FirewallListItem) => String(f.firewall_id)"
      data-test="firewalls-table"
      @row-click="(f: FirewallListItem) => router.push(`/Firewall/${encodeURIComponent(String(f.firewall_id))}`)"
    >
      <template #toolbar>
        <DataTableToolbar
          :model-value="state.globalFilter"
          data-test="firewalls"
          @update:model-value="(v) => (state = { ...state, globalFilter: v, pageIndex: 0 })"
        />
      </template>
      <template #cell-actions="{ row }">
        <Button
          variant="ghost"
          size="icon"
          :data-test="`firewalls-delete-${row.firewall_id}`"
          :aria-label="t('Remove Firewall')"
          @click.stop="remove(row)"
        >
          <Trash2 class="size-4" />
        </Button>
      </template>
    </DataTable>

    <Dialog v-model:open="addOpen">
      <DialogContent data-test="firewalls-add-dialog">
        <DialogHeader>
          <DialogTitle>{{ t('New Firewall') }}</DialogTitle>
          <DialogDescription class="sr-only">
            {{ t('New Firewall') }}
          </DialogDescription>
        </DialogHeader>
        <form
          class="grid gap-2"
          novalidate
          @submit.prevent="add"
        >
          <Label for="firewalls-add-name">{{ t('Firewall Name') }}</Label>
          <Input
            id="firewalls-add-name"
            v-model="newName"
            data-test="firewalls-add-name"
            :aria-invalid="nameError || undefined"
          />
          <p
            v-if="nameError"
            class="text-destructive text-sm"
            data-test="firewalls-add-name-error"
          >
            {{ t('Field is required') }}
          </p>
          <DialogFooter class="pt-2">
            <Button
              type="button"
              variant="outline"
              data-test="firewalls-add-cancel"
              @click="addOpen = false"
            >
              {{ t('Cancel') }}
            </Button>
            <Button
              type="submit"
              :disabled="adding"
              data-test="firewalls-add-save"
            >
              {{ t('Add Firewall') }}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </div>
</template>
