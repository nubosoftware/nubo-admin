<script setup lang="ts">
import { computed, ref, watch, watchEffect } from 'vue'
import axios from 'axios'
import type { ColumnDef } from '@tanstack/vue-table'
import { Network, Pencil, Plus, Trash2 } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { Button } from '@/components/ui/button'
import DataTable from '@/components/app/DataTable.vue'
import EmptyState from '@/components/app/EmptyState.vue'
import EnterpriseGate from '@/components/app/EnterpriseGate.vue'
import PageHeader from '@/components/app/PageHeader.vue'
import SectionCard from '@/components/app/SectionCard.vue'
import { deleteLdapDomain, listLdapDomains, type LdapDomainRow } from '@/api/ldap'
import { enc } from '@/api/util'
import { useConfirm } from '@/composables/useConfirm'
import type { TableState } from '@/lib/tableQuery'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import { errText, replyError } from '@/lib/httpError'

const { t } = useI18n()
const router = useRouter()
const session = useSessionStore()
const ui = useUiStore()
const confirm = useConfirm()
const TOAST = { duration: 2000 }

watchEffect(() => ui.setBreadcrumbs([{ title: session.productName, to: '/' }, { title: t('LDAP'), to: '/LDAP' }]))

const rows = ref<LdapDomainRow[]>([])
const loading = ref(false)
/** 403/404 go to the gate; anything else is the page's own error state. */
const gateError = ref<unknown>()
const failed = ref(false)
const deleting = ref(false)
const state = ref<TableState>({ pageIndex: 0, pageSize: 20, sorting: [], globalFilter: '' })

const columns = computed<ColumnDef<LdapDomainRow>[]>(() => [
  { accessorKey: 'addomain', header: t('LDAP Domain') },
  { accessorKey: 'connectionurl', header: t('URL') },
  { accessorKey: 'basedn', header: t('Base DN') },
  { id: 'actions', header: t('Actions'), enableSorting: false, cell: () => '' },
])

let seq = 0
async function load() {
  const mine = ++seq
  loading.value = true
  failed.value = false
  try {
    const d = await listLdapDomains()
    if (mine !== seq) return
    gateError.value = undefined
    // Status 0 = "does not exist in database": no LDAP domain yet.
    rows.value = d.status == 1 ? d.ldapDomains ?? [] : []
  } catch (e) {
    if (mine !== seq) return
    const status = axios.isAxiosError(e) ? e.response?.status : undefined
    if (status === 403 || status === 404) gateError.value = e
    else failed.value = true
  } finally {
    if (mine === seq) loading.value = false
  }
}
// Never call the enterprise API on a standard server (the gate shows the edition state).
watch(() => session.isEnterprise, (on) => { if (on) void load() }, { immediate: true })

const edit = (r: LdapDomainRow) => router.push(`/LDAP/${enc(r.addomain)}`)

async function remove(r: LdapDomainRow) {
  const yes = await confirm({
    title: t('Delete {addomain} LDAP Domain?', { addomain: r.addomain }),
    description: t('Synced users and groups are kept.'),
    confirmText: t('Delete'),
    destructive: true,
  })
  if (!yes) return
  deleting.value = true
  try {
    const d = await deleteLdapDomain(r.addomain)
    if (d.status == 1) {
      toast.success(t('Deleted'), TOAST)
      await load()
    } else toast.error(replyError(d, t), TOAST)
  } catch (e) {
    // An HTTP error reply keeps the server's message (GAP-B19).
    toast.error(errText(e, t('Error')), TOAST)
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <div data-test="ldap-page">
    <PageHeader :title="t('LDAP Domains')">
      <template
        v-if="session.isEnterprise && !gateError"
        #actions
      >
        <Button
          data-test="ldap-add"
          @click="router.push('/LDAP/CREATELDAP')"
        >
          <Plus class="size-4" />{{ t('Add LDAP Domain') }}
        </Button>
      </template>
    </PageHeader>
    <EnterpriseGate
      require-enterprise
      :error="gateError"
      data-test="ldap-gate"
    >
      <EmptyState
        v-if="failed"
        :icon="Network"
        :title="t('Could not load the LDAP domains')"
        data-test="ldap-error"
      >
        <template #action>
          <Button
            variant="outline"
            data-test="ldap-retry"
            @click="load"
          >
            {{ t('Retry') }}
          </Button>
        </template>
      </EmptyState>
      <SectionCard
        v-else
        :title="t('LDAP Domains')"
      >
        <DataTable
          v-model:state="state"
          :columns="columns"
          :data="rows"
          mode="client"
          :loading="loading"
          :page-size-options="[20, 50, 100]"
          :row-key="(r: LdapDomainRow) => r.addomain"
          data-test="ldap-table"
        >
          <template #cell-actions="{ row }">
            <div class="flex justify-end gap-1">
              <Button
                variant="ghost"
                size="icon"
                :aria-label="t('Edit')"
                data-test="ldap-edit"
                @click.stop="edit(row)"
              >
                <Pencil class="size-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                :aria-label="t('Delete')"
                :disabled="deleting"
                data-test="ldap-delete"
                @click.stop="remove(row)"
              >
                <Trash2 class="size-4" />
              </Button>
            </div>
          </template>
        </DataTable>
      </SectionCard>
    </EnterpriseGate>
  </div>
</template>
