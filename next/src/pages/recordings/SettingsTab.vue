<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ColumnDef } from '@tanstack/vue-table'
import { Plus, Trash2 } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import DataTable from '@/components/app/DataTable.vue'
import PickProfilesDialog from '@/components/app/PickProfilesDialog.vue'
import SectionCard from '@/components/app/SectionCard.vue'
import { getOrg, saveOrg, type OrgDetails } from '@/api/orgs'
import { addRecordingProfiles, listRecordingProfiles, removeRecordingProfiles, type RecordingProfile } from '@/api/recordings'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const session = useSessionStore()
const TOAST = { duration: 2000 }

const details = ref<OrgDetails>({ maindomain: '' })
// Save stays off until the org loaded, so a failed load never posts a blank org.
const loaded = ref(false)
const recordAll = ref(false)
const retention = ref('')
const saving = ref(false)
const profiles = ref<RecordingProfile[]>([])
const pickerOpen = ref(false)

// Old rule: `!isNaN(v)`; empty passes (the server then ignores it).
const retentionError = computed(() => (retention.value.trim() !== '' && Number.isNaN(Number(retention.value)) ? t('Please enter a valid number') : ''))

async function loadOrg() {
  try {
    const d = await getOrg(session.mainDomain)
    if (Number(d.status) !== 1) return
    const org = d.orgs?.length === 1 ? d.orgs[0] : undefined
    details.value = org ?? { maindomain: session.mainDomain }
    recordAll.value = Number(org?.recordingall) === 1
    retention.value = org?.recordingretentiondays == null ? '' : String(org.recordingretentiondays)
    loaded.value = !!org
  } catch {
    /* network failures surface through the shell's network dialog */
  }
}
async function loadProfiles() {
  try {
    const d = await listRecordingProfiles()
    if (Number(d.status) === 1) profiles.value = d.results
  } catch {
    /* as above */
  }
}
onMounted(() => Promise.all([loadOrg(), loadProfiles()]))

async function save() {
  if (!loaded.value || retentionError.value) return
  saving.value = true
  try {
    const body = { ...details.value, recordingall: recordAll.value ? '1' : '0', recordingretentiondays: retention.value }
    const r = await saveOrg(session.mainDomain, body as unknown as OrgDetails)
    if (Number(r.status) === 1) {
      toast.success(t('Saved'), TOAST)
      await loadOrg()
    } else {
      toast.error(t('Error'), TOAST)
    }
  } catch {
    toast.error(t('Error'), TOAST)
  } finally {
    saving.value = false
  }
}

async function remove(p: RecordingProfile) {
  try {
    const r = await removeRecordingProfiles([p.email])
    if (Number(r.status) === 1) {
      toast.success(t('Deleted'), TOAST)
      await loadProfiles()
    } else toast.error(t('Error'), TOAST)
  } catch {
    toast.error(t('Error'), TOAST)
  }
}

async function assign(emails: string[]): Promise<boolean> {
  try {
    const r = await addRecordingProfiles(emails)
    if (Number(r.status) === 1) {
      toast.success(t('Added'), TOAST)
      await loadProfiles()
      return true
    }
  } catch {
    /* falls through to the error toast */
  }
  toast.error(t('Error'), TOAST)
  return false
}

const columns = computed<ColumnDef<RecordingProfile>[]>(() => [
  { accessorKey: 'lastname', header: t('Last Name') },
  { accessorKey: 'firstname', header: t('First Name') },
  { accessorKey: 'email', header: t('Email') },
  { id: 'actions', header: () => t('Actions'), enableSorting: false },
])
const recorded = computed(() => new Set(profiles.value.map((p) => p.email)))
</script>

<template>
  <div
    class="space-y-5"
    data-test="rec-settings"
  >
    <SectionCard :title="t('Settings')">
      <form
        class="max-w-md space-y-4"
        @submit.prevent="save"
      >
        <div class="flex items-center gap-2">
          <Checkbox
            id="rec-all"
            :model-value="recordAll"
            data-test="rec-all"
            @update:model-value="(v) => (recordAll = v === true)"
          />
          <Label for="rec-all">{{ t('Record all users') }}</Label>
        </div>
        <div class="space-y-1.5">
          <Label for="rec-retention">{{ t('Retention days') }}</Label>
          <Input
            id="rec-retention"
            v-model="retention"
            inputmode="numeric"
            data-test="rec-retention"
          />
          <p
            v-if="retentionError"
            class="text-sm text-destructive"
            data-test="rec-retention-error"
          >
            {{ retentionError }}
          </p>
        </div>
        <Button
          type="submit"
          :disabled="saving || !loaded"
          data-test="rec-save"
        >
          {{ t('Save') }}
        </Button>
      </form>
    </SectionCard>

    <SectionCard
      v-if="!recordAll"
      :title="t('Profiles')"
      data-test="rec-profiles"
    >
      <template #actions>
        <Button
          data-test="rec-profile-add"
          @click="pickerOpen = true"
        >
          <Plus class="size-4" />{{ t('Add Profiles') }}
        </Button>
      </template>
      <DataTable
        :columns="columns"
        :data="profiles"
        mode="client"
        :row-key="(p: RecordingProfile) => p.email"
        data-test="rec-profiles-table"
      >
        <template #cell-actions="{ row }">
          <Button
            variant="ghost"
            size="icon"
            :aria-label="t('Delete')"
            data-test="rec-profile-remove"
            @click.stop="remove(row)"
          >
            <Trash2 class="size-4" />
          </Button>
        </template>
      </DataTable>
    </SectionCard>

    <PickProfilesDialog
      v-model:open="pickerOpen"
      :title="t('Add Profiles')"
      :exclude="recorded"
      :assign="assign"
    />
  </div>
</template>
