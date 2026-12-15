<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { ColumnDef } from '@tanstack/vue-table'
import { toast } from 'vue-sonner'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import DataTable from '@/components/app/DataTable.vue'
import DataTableToolbar from '@/components/app/DataTableToolbar.vue'
import PageHeader from '@/components/app/PageHeader.vue'
import {
  addGroupProfiles,
  createGroup,
  getGroupMembers,
  groupParam,
  listGroups,
  removeGroupProfiles,
  type GroupMember,
} from '@/api/groups'
import { useConfirm } from '@/composables/useConfirm'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import { usePageContext } from '@/composables/usePageContext'
import { isHttpError, withMessage } from '@/lib/httpError'
import type { TableState } from '@/lib/tableQuery'
import PickProfilesDialog from '@/components/app/PickProfilesDialog.vue'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const session = useSessionStore()
const ui = useUiStore()
const confirm = useConfirm()

const isNew = ref(true)
const groupName = ref('')
const adDomain = ref('')
const members = ref<GroupMember[]>([])
const loading = ref(false)
const selected = ref<string[]>([])
const state = ref<TableState>({ pageIndex: 0, pageSize: 10, sorting: [], globalFilter: '' })
const dialogOpen = ref(false)
const saving = ref(false)
const groupNames = ref<Set<string>>(new Set())

const canWrite = computed(() => session.checkPermission('/groups', 'w'))
const readonly = computed(() => groupName.value === 'All')
const param = computed(() => groupParam(groupName.value, adDomain.value))
const nameError = computed(() => {
  if (!isNew.value) return ''
  if (!groupName.value) return t('Enter group name')
  return groupNames.value.has(groupName.value) ? t('Group name already exists') : ''
})
const existing = computed(() => new Set(members.value.map((m) => m.email)))

// Chat context (inv §4.8-D): the group and its loaded members; the picker as section `dialog` while it is open
// (the dialog is shared by other pages, so the Group page describes it; its own search/selection are not sent).
usePageContext('page', () => ({
  view: isNew.value ? 'new' : 'details',
  summary: {
    groupName: groupName.value,
    adDomain: adDomain.value || null,
    type: groupName.value === 'All' ? 'Automatic' : adDomain.value ? 'Active Directory' : 'Manual',
    isReadOnly: readonly.value,
    memberCount: members.value.length,
    canModify: canWrite.value,
  },
  items: {
    kind: 'member',
    total: members.value.length,
    sample: members.value.map((m) => ({ email: m.email, firstName: m.firstName, lastName: m.lastName })),
  },
  selection: { kind: 'member', ids: [...selected.value] },
}))
usePageContext('dialog', () =>
  dialogOpen.value
    ? { view: 'addProfiles', summary: { groupName: groupName.value, isNewGroup: isNew.value, existingMembers: members.value.length, saving: saving.value } }
    : undefined,
)

const columns = computed<ColumnDef<GroupMember>[]>(() => [
  { accessorKey: 'firstName', header: t('First Name') },
  { accessorKey: 'lastName', header: t('Last Name') },
  { accessorKey: 'email', header: t('Email') },
])

function crumbs() {
  ui.setBreadcrumbs([
    { title: session.productName, to: '/' },
    { title: t('Groups'), to: '/Groups' },
    {
      title: isNew.value ? t('New Group') : groupName.value,
      to: `/Group/${encodeURIComponent(groupName.value)}` + (adDomain.value ? `/${encodeURIComponent(adDomain.value)}` : ''),
    },
  ])
}

let loadSeq = 0
async function loadMembers() {
  const mine = ++loadSeq // a slow response for a previous group must not overwrite the current one
  loading.value = true
  try {
    const d = await getGroupMembers(param.value)
    if (mine !== loadSeq) return
    if (d.status == 1) members.value = d.profiles ?? []
    else router.push('/Login')
  } catch {
    /* network errors are surfaced by the shared client */
  } finally {
    if (mine === loadSeq) loading.value = false
  }
}

async function loadGroupNames() {
  try {
    const d = await listGroups()
    groupNames.value = new Set((d.groups ?? []).map((g) => g.groupName))
  } catch {
    /* log only, as old */
  }
}

// Breadcrumbs are cleared only on route NAME changes, so (re)load and re-set them whenever the params change.
let loadedKey: string | null = null
watch(
  () => [route.params.groupName, route.params.adDomain] as const,
  ([name, domain]) => {
    const n = (Array.isArray(name) ? name[0] : name) ?? ''
    const d = (Array.isArray(domain) ? domain[0] : domain) ?? ''
    const key = `${n}\u0000${d}`
    groupName.value = n
    adDomain.value = d
    isNew.value = n === ''
    crumbs()
    if (key === loadedKey) return
    loadedKey = key
    selected.value = []
    members.value = []
    if (isNew.value) {
      loadGroupNames() // a new group has no members to load (inv §5.6-1)
    } else loadMembers()
  },
  { immediate: true },
)

// "Error - <message>" only for a non-empty string message, else just "Error" (GAP-A24).
const fail = (message?: unknown) => toast.error(withMessage(t('Error'), message), { duration: 2000 })

async function assign(emails: string[]) {
  saving.value = true
  try {
    if (isNew.value) {
      // A group is created by PUT with its first members (inv §5.2).
      const d = await createGroup(groupName.value, emails)
      if (d.status == 1) {
        dialogOpen.value = false
        isNew.value = false
        loadedKey = `${groupName.value}\u0000`
        crumbs()
        toast.success(t('Group Added'), { duration: 2000 })
        router.replace(`/Group/${encodeURIComponent(groupName.value)}`)
        await loadMembers()
      } else fail(d.message)
    } else {
      const d = await addGroupProfiles(param.value, emails)
      if (d.status == 1) {
        dialogOpen.value = false
        toast.success(t('Profiles Added'), { duration: 2000 })
        await loadMembers()
      } else fail(d.message)
    }
  } catch (e) {
    // No-response failures raise the shared network dialog; HTTP 403/500 get "Error".
    if (isHttpError(e)) toast.error(t('Error'), { duration: 2000 })
  } finally {
    saving.value = false
  }
}

async function removeSelected() {
  const yes = await confirm({
    title: t('Remove Selected Profiles'),
    description: t('Are you sure you want to remove the selected profiles?'),
    confirmText: t('Remove Profiles'),
    destructive: true,
  })
  if (!yes) return
  try {
    const d = await removeGroupProfiles(param.value, selected.value)
    if (d.status == 1) {
      selected.value = []
      await loadMembers() // no toast, as old
    }
  } catch (e) {
    if (isHttpError(e)) toast.error(t('Error'), { duration: 2000 })
  }
}
</script>

<template>
  <div data-test="group-page">
    <PageHeader :title="isNew ? t('New Group') : groupName">
      <template
        v-if="canWrite"
        #actions
      >
        <Button
          variant="outline"
          data-test="group-remove-selected"
          :disabled="selected.length === 0 || readonly"
          @click="removeSelected"
        >
          {{ t('Remove Selected Profiles') }}
        </Button>
        <Button
          data-test="group-add-profiles"
          :disabled="readonly || (isNew && !!nameError)"
          @click="dialogOpen = true"
        >
          {{ t('Add Profiles') }}
        </Button>
      </template>
    </PageHeader>
    <div class="mb-4 max-w-sm space-y-1">
      <label
        for="group-name"
        class="text-sm font-medium"
      >{{ t('Group Name') }}</label>
      <Input
        id="group-name"
        v-model="groupName"
        data-test="group-name"
        :readonly="!isNew"
      />
      <p
        v-if="nameError"
        class="text-sm text-destructive"
        data-test="group-name-error"
      >
        {{ nameError }}
      </p>
    </div>
    <DataTable
      v-model:state="state"
      v-model:selected="selected"
      :columns="columns"
      :data="members"
      mode="client"
      :loading="loading"
      :selectable="canWrite && !readonly"
      :row-key="(m: GroupMember) => m.email"
      data-test="group-members"
      @row-click="(m: GroupMember) => router.push(`/Profile/${encodeURIComponent(m.email)}`)"
    >
      <template #toolbar>
        <DataTableToolbar
          :model-value="state.globalFilter"
          data-test="group"
          @update:model-value="(v) => (state = { ...state, globalFilter: v, pageIndex: 0 })"
        />
      </template>
    </DataTable>
    <PickProfilesDialog
      v-model:open="dialogOpen"
      :title="t('Add Profiles')"
      :exclude="existing"
      :saving="saving"
      @confirm="assign"
    />
  </div>
</template>
