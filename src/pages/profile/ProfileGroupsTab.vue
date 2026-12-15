<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import type { ColumnDef } from '@tanstack/vue-table'
import DataTable from '@/components/app/DataTable.vue'
import SectionCard from '@/components/app/SectionCard.vue'
import { enc } from '@/api/util'
import type { ProfileDetails } from '@/api/profiles'
import { usePageContext } from '@/composables/usePageContext'

type Group = NonNullable<ProfileDetails['groups']>[number]
const props = defineProps<{ groups: Group[] }>()
const router = useRouter()
const { t } = useI18n()

// Chat context: the profile's groups (name + type, English type codes like the old payload).
const typeCode = (g: Group) => (g.groupName === 'All' ? 'Automatic' : g.adDomain ? 'Active Directory' : 'Manual')
usePageContext('groups', () => ({
  view: 'details',
  summary: { groupCount: props.groups.length },
  items: { kind: 'group', total: props.groups.length, sample: props.groups.map((g) => ({ name: g.groupName, type: typeCode(g) })) },
}))

// Inv §3.3: name All = Automatic, empty domain = Manual, else Active Directory.
function groupType(g: Group): string {
  if (g.groupName === 'All') return t('Automatic')
  if (!g.adDomain) return t('Manual')
  return t('Active Directory')
}

const columns = computed<ColumnDef<Group>[]>(() => [
  { id: 'groupName', accessorKey: 'groupName', header: t('Group Name') },
  { id: 'adDomain', header: t('Group Type'), accessorFn: groupType },
])

// Addition over the old page: rows open the Group page.
function open(g: Group) {
  router.push(g.adDomain ? `/Group/${enc(g.groupName)}/${enc(g.adDomain)}` : `/Group/${enc(g.groupName)}`)
}
</script>

<template>
  <SectionCard
    :title="t('Groups')"
    data-test="groups-card"
  >
    <DataTable
      :columns="columns"
      :data="groups"
      mode="client"
      :row-key="(g) => `${g.groupName}|${g.adDomain ?? ''}`"
      data-test="groups-table"
      @row-click="open"
    />
  </SectionCard>
</template>
