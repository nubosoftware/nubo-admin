<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useForm } from 'vee-validate'
import { toTypedSchema } from '@vee-validate/zod'
import { z } from 'zod'
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import ReadonlyField from '@/components/app/ReadonlyField.vue'
import { emailSchema, required } from '@/lib/validation'
import { useSessionStore } from '@/stores/session'
import { getExtensions } from '@/extensions/registry'
import type { ProfileBody } from '@/api/profiles'

const props = defineProps<{
  details: Record<string, unknown>
  isNew: boolean
  email: string
  generalSize: string
  totalSize: string
  saving: boolean
  ready: boolean
  sizesLoading: boolean
}>()
const emit = defineEmits<{
  save: [email: string, body: ProfileBody]
  resetGeneral: []
  resetAll: []
}>()
const { t } = useI18n()
const session = useSessionStore()

const canWrite = computed(() => session.checkPermission('/profiles', 'w'))
const extFields = computed(() =>
  getExtensions('profile.fields').map((f) => ({
    ...f,
    editable: !f.readonly && session.checkPermission(f.permission ?? '/profiles', 'w'),
  })),
)

interface CoreField {
  key: string
  label: string
  readonly: boolean
  type?: string
}
const coreFields = computed<CoreField[]>(() => [
  { key: 'firstname', label: t('First Name'), readonly: false },
  { key: 'lastname', label: t('Last Name'), readonly: false },
  { key: 'officePhone', label: t('Office Phone'), readonly: false },
  { key: 'mobilePhone', label: t('Mobile Phone'), readonly: false },
  { key: 'manager', label: t('Manager'), readonly: false },
  { key: 'country', label: t('Country'), readonly: false },
  { key: 'email', label: t('Email'), readonly: !props.isNew },
  { key: 'userName', label: t('User Name'), readonly: true },
])

const str = (v: unknown) => (v === undefined || v === null ? '' : String(v))
function initialValues(): Record<string, string> {
  const out: Record<string, string> = {}
  for (const f of coreFields.value) out[f.key] = str(props.details[f.key])
  out.email = props.isNew ? str(props.details.email) : props.email
  for (const f of extFields.value) out[f.key] = str(props.details[f.key])
  return out
}

const schema = computed(() => {
  const shape: Record<string, z.ZodTypeAny> = {
    firstname: required(),
    lastname: required(),
    officePhone: z.string().optional(),
    mobilePhone: z.string().optional(),
    manager: z.string().optional(),
    country: z.string().optional(),
    email: props.isNew ? emailSchema : z.string(),
    userName: z.string().optional(),
  }
  for (const f of extFields.value) shape[f.key] = z.string().optional()
  return toTypedSchema(z.object(shape))
})

const { handleSubmit, resetForm } = useForm({ validationSchema: schema, initialValues: initialValues() })
const isActive = ref(props.details.isActive === undefined ? true : !!Number(props.details.isActive) || props.details.isActive === true)

watch(
  () => [props.details, props.isNew, props.email],
  () => {
    resetForm({ values: initialValues() })
    const a = props.details.isActive
    isActive.value = a === undefined ? true : a === true || !!Number(a)
  },
)

const onSubmit = handleSubmit((v) => {
  const val = v as Record<string, string>
  const body: Record<string, unknown> = {
    first: val.firstname,
    last: val.lastname,
    manager: val.manager ?? '',
    country: val.country ?? '',
    officePhone: val.officePhone ?? '',
    mobilePhone: val.mobilePhone ?? '',
    isActive: isActive.value,
  }
  for (const f of extFields.value) if (f.editable) body[f.key] = val[f.key] ?? ''
  emit('save', props.isNew ? val.email! : props.email, body as ProfileBody)
})
</script>

<template>
  <form
    class="grid max-w-3xl gap-4"
    novalidate
    @submit.prevent="onSubmit"
  >
    <div class="grid gap-4 sm:grid-cols-2">
      <FormField
        v-for="f in coreFields"
        :key="f.key"
        v-slot="{ componentField }"
        :name="f.key"
      >
        <FormItem>
          <FormLabel>{{ f.label }}</FormLabel>
          <FormControl>
            <Input
              v-bind="componentField"
              :readonly="f.readonly"
              :disabled="!canWrite || !ready"
              :data-test="`profile-field-${f.key}`"
            />
          </FormControl>
          <FormMessage :data-test="`profile-field-${f.key}-error`" />
        </FormItem>
      </FormField>
      <ReadonlyField
        :label="t('General Storage Size')"
        :value="sizesLoading ? t('Loading...') : generalSize"
        data-test="profile-storage-general"
      />
      <ReadonlyField
        :label="t('Total Storage Size')"
        :value="sizesLoading ? t('Loading...') : totalSize"
        data-test="profile-storage-total"
      />
    </div>
    <label class="flex items-center gap-2 text-sm">
      <Checkbox
        v-model="isActive"
        :disabled="!canWrite"
        data-test="profile-enabled"
      />
      {{ t('Enabled') }}
    </label>
    <div
      v-if="extFields.length"
      class="grid gap-4 sm:grid-cols-2"
    >
      <FormField
        v-for="f in extFields"
        :key="f.key"
        v-slot="{ componentField }"
        :name="f.key"
      >
        <FormItem>
          <FormLabel>{{ t(f.labelKey) }}</FormLabel>
          <FormControl>
            <Input
              v-bind="componentField"
              :type="f.type"
              :readonly="!!f.readonly"
              :disabled="!f.readonly && !f.editable"
              :data-test="`profile-field-${f.key}`"
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      </FormField>
    </div>
    <div class="flex flex-wrap gap-2">
      <template v-if="!isNew && canWrite">
        <Button
          type="button"
          variant="outline"
          :disabled="!ready"
          data-test="profile-reset-general"
          @click="emit('resetGeneral')"
        >
          {{ t('Reset General Storage') }}
        </Button>
        <Button
          type="button"
          variant="destructive"
          :disabled="!ready"
          data-test="profile-reset-all"
          @click="emit('resetAll')"
        >
          {{ t('Reset All Storage') }}
        </Button>
      </template>
      <Button
        v-if="canWrite"
        type="submit"
        :disabled="saving || !ready"
        data-test="profile-save"
      >
        {{ t('Save') }}
      </Button>
    </div>
  </form>
</template>
