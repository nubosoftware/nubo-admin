<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useForm } from 'vee-validate'
import { toTypedSchema } from '@vee-validate/zod'
import { z } from 'zod'
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Button } from '@/components/ui/button'
import { Eraser, Trash2 } from 'lucide-vue-next'
import SectionCard from '@/components/app/SectionCard.vue'
import { EMAIL_RE, emailSchema, required } from '@/lib/validation'
import { useSessionStore } from '@/stores/session'
import { usePageContext } from '@/composables/usePageContext'
import type { PageContextSection } from '@/stores/pageContext'
import { getExtensions, profileFieldSource } from '@/extensions/registry'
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
const { t, te } = useI18n()
const session = useSessionStore()

const canWrite = computed(() => session.checkPermission('/profiles', 'w'))

// Chat context: the loaded details (props, not the form being typed).
usePageContext('details', (): PageContextSection => {
  if (props.isNew) return { view: 'new', summary: { canEdit: canWrite.value } }
  const a = props.details.isActive
  return {
    view: 'details',
    summary: {
      firstName: String(props.details.firstname ?? ''),
      lastName: String(props.details.lastname ?? ''),
      email: props.email,
      isActive: a === undefined ? true : a === true || a === 'true' || Number(a) === 1,
      storageSize: props.totalSize || null,
      canEdit: canWrite.value,
    },
  }
})
// A plugin field's label: `plugins.<plugin id>.<labelKey>` when the plugin's locales define it (as menu/route
// titleKeys), else `labelKey` as a core message or plain text.
function extLabel(labelKey: string, source: string | undefined): string {
  const own = source ? `plugins.${source}.${labelKey}` : ''
  return own && (te(own) || te(own, 'en')) ? t(own) : t(labelKey)
}
// Only fields of plugins that are active now are shown and saved (an installed but inactive plugin adds nothing).
const extFields = computed(() =>
  getExtensions('profile.fields')
    .map((f) => ({ ...f, source: profileFieldSource(f.key) }))
    .filter((f) => !!f.source && session.activePlugins.includes(f.source))
    .map((f) => ({ ...f, editable: !f.readonly && session.checkPermission(f.permission ?? '/profiles', 'w') })),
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
// Personal information card (two columns) vs the Account card (email, user name, Enabled, extension fields).
const personalFields = computed(() => coreFields.value.slice(0, 6))
const accountFields = computed(() => coreFields.value.slice(6))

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
  // type 'email' (C10): empty or a valid address, checked only when the field is saved (editable).
  for (const f of extFields.value) {
    shape[f.key] =
      f.type === 'email' && f.editable
        ? z.string().optional().refine((v) => !v || EMAIL_RE.test(v), 'Email must be valid')
        : z.string().optional()
  }
  return toTypedSchema(z.object(shape))
})

const { handleSubmit, resetForm } = useForm({ validationSchema: schema, initialValues: initialValues() })
const isActive = ref(props.details.isActive === undefined ? true : !!Number(props.details.isActive) || props.details.isActive === true)

function resetToLoaded() {
  resetForm({ values: initialValues() })
  const a = props.details.isActive
  isActive.value = a === undefined ? true : a === true || !!Number(a)
}
watch(() => [props.details, props.isNew, props.email], resetToLoaded)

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
    class="grid items-start gap-4 lg:grid-cols-3"
    novalidate
    @submit.prevent="onSubmit"
  >
    <SectionCard
      class="lg:col-span-2"
      :title="t('Personal information')"
      :description="t('Name and contact details shown to administrators')"
      data-test="profile-card-personal"
    >
      <div class="grid gap-x-4 gap-y-3.5 sm:grid-cols-2">
        <FormField
          v-for="f in personalFields"
          :key="f.key"
          v-slot="{ componentField }"
          :name="f.key"
        >
          <FormItem>
            <FormLabel>{{ f.label }}</FormLabel>
            <FormControl>
              <Input
                v-bind="componentField"
                :disabled="!canWrite || !ready"
                :data-test="`profile-field-${f.key}`"
              />
            </FormControl>
            <FormMessage :data-test="`profile-field-${f.key}-error`" />
          </FormItem>
        </FormField>
      </div>
      <template
        v-if="canWrite"
        #footer
      >
        <Button
          type="button"
          variant="outline"
          :disabled="saving || !ready"
          data-test="profile-cancel"
          @click="resetToLoaded"
        >
          {{ t('Cancel') }}
        </Button>
        <Button
          type="submit"
          :disabled="saving || !ready"
          data-test="profile-save"
        >
          {{ t('Save changes') }}
        </Button>
      </template>
    </SectionCard>

    <div class="flex min-w-0 flex-col gap-4">
      <SectionCard
        :title="t('Account')"
        data-test="profile-card-account"
      >
        <div class="grid gap-3.5">
          <FormField
            v-for="f in accountFields"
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
                  :class="f.readonly ? 'bg-muted text-muted-foreground' : ''"
                  :disabled="!canWrite || !ready"
                  :data-test="`profile-field-${f.key}`"
                />
              </FormControl>
              <FormMessage :data-test="`profile-field-${f.key}-error`" />
            </FormItem>
          </FormField>
          <label class="flex items-center justify-between gap-4 border-t pt-3.5">
            <span class="grid">
              <span class="text-sm font-medium">{{ t('Enabled') }}</span>
              <span class="text-[12.5px] text-muted-foreground">{{ t('Disabled profiles cannot sign in') }}</span>
            </span>
            <Switch
              v-model="isActive"
              :disabled="!canWrite"
              data-test="profile-enabled"
            />
          </label>
          <FormField
            v-for="f in extFields"
            :key="f.key"
            v-slot="{ componentField }"
            :name="f.key"
          >
            <FormItem>
              <FormLabel>{{ extLabel(f.labelKey, f.source) }}</FormLabel>
              <FormControl>
                <Input
                  v-bind="componentField"
                  :type="f.type"
                  :readonly="!!f.readonly"
                  :disabled="!f.readonly && !f.editable"
                  :data-test="`profile-field-${f.key}`"
                />
              </FormControl>
              <FormMessage :data-test="`profile-field-${f.key}-error`" />
            </FormItem>
          </FormField>
        </div>
      </SectionCard>

      <SectionCard
        v-if="!isNew"
        :title="t('Storage')"
        :description="t('Data stored for this user on the platform')"
        tone="danger"
        data-test="profile-card-storage"
      >
        <div class="divide-y">
          <div class="flex items-center justify-between gap-3 pb-3">
            <div class="min-w-0">
              <div class="text-[12.5px] text-muted-foreground">
                {{ t('General Storage Size') }}
              </div>
              <div
                class="text-[15px] font-semibold tabular-nums"
                data-test="profile-storage-general"
              >
                {{ sizesLoading ? t('Loading...') : generalSize }}
              </div>
            </div>
            <Button
              v-if="canWrite"
              type="button"
              variant="outline"
              size="sm"
              class="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
              :disabled="!ready"
              data-test="profile-reset-general"
              @click="emit('resetGeneral')"
            >
              <Eraser class="size-4" />{{ t('Reset') }}
            </Button>
          </div>
          <div class="flex items-center justify-between gap-3 pt-3">
            <div class="min-w-0">
              <div class="text-[12.5px] text-muted-foreground">
                {{ t('Total (incl. devices)') }}
              </div>
              <div
                class="text-[15px] font-semibold tabular-nums"
                data-test="profile-storage-total"
              >
                {{ sizesLoading ? t('Loading...') : totalSize }}
              </div>
            </div>
            <Button
              v-if="canWrite"
              type="button"
              variant="outline"
              size="sm"
              class="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
              :disabled="!ready"
              data-test="profile-reset-all"
              @click="emit('resetAll')"
            >
              <Trash2 class="size-4" />{{ t('Reset all') }}
            </Button>
          </div>
        </div>
      </SectionCard>
    </div>
  </form>
</template>
