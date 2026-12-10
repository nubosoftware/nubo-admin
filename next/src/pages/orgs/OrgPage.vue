<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { useForm } from 'vee-validate'
import { toTypedSchema } from '@vee-validate/zod'
import { z } from 'zod'
import PageHeader from '@/components/app/PageHeader.vue'
import FormField from '@/components/app/FormField.vue'
import { Button } from '@/components/ui/button'
import { getOrg, saveOrg, type OrgDetails } from '@/api/orgs'
import { requiredMsg } from '@/lib/validation'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import { refreshSessionOrgs } from './refreshSessionOrgs'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const session = useSessionStore()

const domain = ref(String(route.params.domain ?? ''))
const isNew = ref(domain.value === '')
const details = ref<OrgDetails>({ maindomain: '' })
const saving = ref(false)

const { handleSubmit, setValues } = useForm({
  validationSchema: toTypedSchema(
    z.object({
      maindomain: z.string({ required_error: requiredMsg }).min(1, requiredMsg),
      orgname: z.string().optional(),
      inviteurl: z.string().optional(),
      watermark: z.string().optional(),
    }),
  ),
  initialValues: { maindomain: domain.value, orgname: '', inviteurl: '', watermark: '' },
})

function crumbs() {
  useUiStore().setBreadcrumbs([
    { title: session.productName, to: '/' },
    { title: t('Organizations'), to: '/Orgs' },
    { title: domain.value, to: `/Org/${encodeURIComponent(domain.value)}` },
  ])
}

async function load() {
  if (!domain.value) return
  let r
  try {
    r = await getOrg(domain.value)
  } catch (e) {
    console.error('getOrg failed', e) // the api client raises the network dialog
    return
  }
  const org = String(r.status) === '1' ? r.orgs?.[0] : undefined
  if (!org) return
  details.value = org
  setValues({
    maindomain: org.maindomain ?? '',
    orgname: org.orgname ?? '',
    inviteurl: org.inviteurl ?? '',
    watermark: org.watermark ?? '',
  })
}

const submit = handleSubmit(async (values) => {
  saving.value = true
  try {
    // The whole loaded object is posted so fields not shown here (recording*) are preserved.
    const body: OrgDetails = { ...details.value, ...values, maindomain: isNew.value ? values.maindomain : domain.value }
    let r
    try {
      r = await saveOrg(body.maindomain, body)
    } catch (e) {
      console.error('saveOrg failed', e)
      return
    }
    if (String(r.status) !== '1') {
      toast.error(t('Error'))
      return
    }
    await refreshSessionOrgs()
    if (isNew.value) {
      toast.success(t('Domain added'))
      isNew.value = false
      domain.value = body.maindomain
      crumbs()
      router.replace(`/Org/${encodeURIComponent(body.maindomain)}`)
    } else {
      toast.success(t('Saved'))
    }
    await load()
  } finally {
    saving.value = false
  }
})

// Navigating /Org/a -> /Org/b keeps this component: reload and re-set the breadcrumbs.
watch(
  () => String(route.params.domain ?? ''),
  (d) => {
    domain.value = d
    isNew.value = d === ''
    crumbs()
    load()
  },
  { immediate: true },
)
</script>

<template>
  <div>
    <PageHeader :title="t('Organization')" />
    <form
      class="max-w-xl space-y-4 rounded-xl border bg-card p-6"
      @submit.prevent
    >
      <FormField
        name="maindomain"
        :label="t('Domain')"
        :readonly="!isNew"
        data-test="org-domain"
      />
      <FormField
        name="orgname"
        :label="t('Organization Name')"
        data-test="org-name"
      />
      <FormField
        name="inviteurl"
        :label="t('Invite Profile URL')"
        data-test="org-inviteurl"
      />
      <FormField
        name="watermark"
        :label="t('Watermark')"
        data-test="org-watermark"
      />
      <Button
        type="submit"
        :disabled="saving"
        data-test="org-save"
        @click.prevent="submit"
      >
        {{ t('Save') }}
      </Button>
    </form>
  </div>
</template>
