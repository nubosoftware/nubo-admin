<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import type { ColumnDef } from '@tanstack/vue-table'
import DataTable from '@/components/app/DataTable.vue'
import SectionCard from '@/components/app/SectionCard.vue'
import { enc } from '@/api/util'
import type { ProfileDetails } from '@/api/profiles'

type Group = NonNullable<ProfileDetails['groups']>[number]
defineProps<{ groups: Group[] }>()
const router = useRouter()
const { t } = useI18n()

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
