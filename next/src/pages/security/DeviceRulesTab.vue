<script setup lang="ts">
import { computed, ref } from 'vue'
import type { ColumnDef } from '@tanstack/vue-table'
import { Plus, Trash2 } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { withMessage } from '@/lib/httpError'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import DataTable from '@/components/app/DataTable.vue'
import DataTableToolbar from '@/components/app/DataTableToolbar.vue'
import SectionCard from '@/components/app/SectionCard.vue'
import { addDeviceRule, deleteDeviceRule, type DeviceRule } from '@/api/security'
import type { StatusReply } from '@/api/util'
import { useConfirm } from '@/composables/useConfirm'
import type { TableState } from '@/lib/tableQuery'
import LoadError from './LoadError.vue'
import type { Loaded } from './useLoad'

const props = defineProps<{ res: Loaded<StatusReply & { blockedDevices?: DeviceRule[] }> }>()
const { t } = useI18n()
const confirm = useConfirm()
const TOAST = { duration: 2000 }

const rows = computed(() => props.res.data.value?.blockedDevices ?? [])
const state = ref<TableState>({ pageIndex: 0, pageSize: 10, sorting: [], globalFilter: '' })
const columns = computed<ColumnDef<DeviceRule>[]>(() => [
  { accessorKey: 'ruleName', header: t('Title') },
  { accessorKey: 'filterName', header: t('Filter') },
  { id: 'actions', header: t('Actions'), enableSorting: false, cell: () => '' },
])

const open = ref(false)
const title = ref('')
const filter = ref('')
const tried = ref(false)
const adding = ref(false)
const deleting = ref(false)
const titleError = computed(() => (tried.value && !title.value.trim() ? t('Field is required') : ''))
const filterError = computed(() => (tried.value && !filter.value.trim() ? t('Field is required') : ''))

function openAdd() {
  title.value = ''
  filter.value = ''
  tried.value = false
  open.value = true
}

async function add() {
  tried.value = true
  if (titleError.value || filterError.value || adding.value) return
  adding.value = true
  try {
    const r = await addDeviceRule({ ruleName: title.value, filterName: filter.value })
    if (Number(r.status) === 1) {
      toast.success(t('Device rule was added'), TOAST)
      open.value = false
      await props.res.load()
    } else toast.error(withMessage(t('Error'), r.message), TOAST)
  } catch {
    toast.error(t('Error'), TOAST)
  } finally {
    adding.value = false
  }
}

// Ruling §5.8-14: delete asks first.
async function remove(rule: DeviceRule) {
  const yes = await confirm({
    title: t('Delete rule'),
    description: t('Delete the device rule "{name}"?', { name: rule.ruleName }),
    confirmText: t('Delete'),
    destructive: true,
  })
  if (!yes || deleting.value) return
  deleting.value = true
  try {
    const r = await deleteDeviceRule(rule)
    if (Number(r.status) === 1) {
      toast.success(t('Device rule was deleted'), TOAST)
      await props.res.load()
    } else toast.error(withMessage(t('Error'), r.message), TOAST)
  } catch {
    toast.error(t('Error'), TOAST)
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <SectionCard
    :title="t('Rules List')"
    data-test="security-rules"
  >
    <template #actions>
      <Button
        :disabled="!res.loaded.value"
        data-test="security-rules-new"
        @click="openAdd"
      >
        <Plus class="size-4" />{{ t('New rule') }}
      </Button>
    </template>
    <LoadError
      v-if="res.failed.value"
      data-test="security-rules"
      @retry="res.load"
    />
    <div class="pb-4">
      <DataTable
        v-model:state="state"
        :columns="columns"
        :data="rows"
        mode="client"
        :loading="!res.loaded.value && !res.failed.value"
        :row-key="(r: DeviceRule) => String(r.ruleId)"
        data-test="security-rules-table"
      >
        <template #toolbar>
          <DataTableToolbar
            :model-value="state.globalFilter"
            data-test="security-rules"
            @update:model-value="(v) => (state = { ...state, globalFilter: v, pageIndex: 0 })"
          />
        </template>
        <template #cell-actions="{ row }">
          <Button
            variant="ghost"
            size="icon"
            :aria-label="t('Delete')"
            :disabled="deleting"
            data-test="security-rules-delete"
            @click.stop="remove(row)"
          >
            <Trash2 class="size-4" />
          </Button>
        </template>
      </DataTable>
    </div>

    <Dialog v-model:open="open">
      <DialogContent data-test="security-rules-dialog">
        <DialogHeader>
          <DialogTitle>{{ t('Add Rule') }}</DialogTitle>
          <DialogDescription class="sr-only">
            {{ t('Add Rule') }}
          </DialogDescription>
        </DialogHeader>
        <form
          class="grid gap-3"
          novalidate
          @submit.prevent="add"
        >
          <div class="grid gap-1.5">
            <Label for="security-rules-title">{{ t('Rule title') }}</Label>
            <Input
              id="security-rules-title"
              v-model="title"
              :aria-invalid="!!titleError || undefined"
              data-test="security-rules-title"
            />
            <p
              v-if="titleError"
              class="text-sm text-destructive"
              data-test="security-rules-title-error"
            >
              {{ titleError }}
            </p>
          </div>
          <div class="grid gap-1.5">
            <Label for="security-rules-filter">{{ t('Filter') }}</Label>
            <Input
              id="security-rules-filter"
              v-model="filter"
              :aria-invalid="!!filterError || undefined"
              data-test="security-rules-filter"
            />
            <p
              class="text-[12.5px] text-muted-foreground"
              data-test="security-rules-filter-hint"
            >
              {{ t('Blocks devices whose name or IMEI contains this text (case-insensitive)') }}
            </p>
            <p
              v-if="filterError"
              class="text-sm text-destructive"
              data-test="security-rules-filter-error"
            >
              {{ filterError }}
            </p>
          </div>
          <DialogFooter class="pt-2">
            <Button
              type="button"
              variant="outline"
              data-test="security-rules-cancel"
              @click="open = false"
            >
              {{ t('Cancel') }}
            </Button>
            <Button
              type="submit"
              :disabled="adding"
              data-test="security-rules-save"
            >
              {{ t('Save') }}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </SectionCard>
</template>
