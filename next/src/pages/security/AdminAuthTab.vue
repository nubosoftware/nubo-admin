<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { withMessage } from '@/lib/httpError'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import SectionCard from '@/components/app/SectionCard.vue'
import { saveAdminAuthentication, type AuthenticationReply } from '@/api/security'
import LoadError from './LoadError.vue'
import { ADMIN_RANGES, adminBody, adminForm, intInRange, type AdminForm, type AdminNumberField } from './rules'
import type { Loaded } from './useLoad'

const props = defineProps<{ res: Loaded<AuthenticationReply> }>()
const { t } = useI18n()
const TOAST = { duration: 2000 }

const form = ref<AdminForm>(adminForm({}))
const saving = ref(false)
let snapshot = ''
// Ruling §5.8-9: always the server's values; without them nothing can be saved.
const hasConfig = computed(() => !!props.res.data.value?.adminSecurityConfig)
const ready = computed(() => props.res.loaded.value && hasConfig.value)

watch(
  () => props.res.data.value,
  (d) => {
    if (!d?.adminSecurityConfig) return
    // Shared GET with Authentication: rebuild only when the admin config changed (or on the first load).
    const next = adminForm(d.adminSecurityConfig)
    const key = JSON.stringify(next)
    if (key !== snapshot) form.value = next
    snapshot = key
  },
  { immediate: true },
)

const numberFields = computed<{ key: AdminNumberField; label: string }[]>(() => [
  { key: 'passwordHistoryMonths', label: t('Password history (months)') },
  { key: 'maxLoginAttempts', label: t('Maximum login attempts before lockout') },
  { key: 'expireSeconds', label: t('Admin console session timeout (seconds)') },
])
const testIds: Record<AdminNumberField, string> = {
  minLength: 'security-admin-minlength',
  passwordHistoryMonths: 'security-admin-history',
  maxLoginAttempts: 'security-admin-maxattempts',
  expireSeconds: 'security-admin-expire',
}

const errors = computed(() => {
  const out: Partial<Record<AdminNumberField, string>> = {}
  for (const key of Object.keys(ADMIN_RANGES) as AdminNumberField[]) {
    const [min, max] = ADMIN_RANGES[key]
    if (!intInRange(form.value[key], min, max)) out[key] = t('Enter a whole number from {min} to {max}', { min, max })
  }
  return out
})
const invalid = computed(() => Object.keys(errors.value).length > 0)

const charTypes = computed(() => [
  { value: 'uppercase', label: t('Uppercase letters') },
  { value: 'lowercase', label: t('Lowercase letters') },
  { value: 'number', label: t('Numbers') },
  { value: 'special', label: t('Special characters') },
])
function toggleType(v: string, on: boolean) {
  const cur = form.value.requiredCharacterTypes.filter((x) => x !== v)
  form.value.requiredCharacterTypes = on ? [...cur, v] : cur
}
const flags = computed<{ key: 'avoidUserId' | 'noRepeatedChars' | 'noSequentialChars'; label: string; test: string }[]>(() => [
  { key: 'avoidUserId', label: t('Prevent password from containing username'), test: 'security-admin-avoiduserid' },
  { key: 'noRepeatedChars', label: t('Prevent repeated characters'), test: 'security-admin-norepeated' },
  { key: 'noSequentialChars', label: t('Prevent sequential characters'), test: 'security-admin-nosequential' },
])

async function save() {
  if (!ready.value || saving.value || invalid.value) return
  saving.value = true
  try {
    const r = await saveAdminAuthentication(adminBody(form.value))
    if (Number(r.status) === 1) {
      toast.success(t('Admin authentication settings updated'), TOAST)
      await props.res.load()
    } else toast.error(withMessage(t('Error'), r.message), TOAST)
  } catch {
    toast.error(t('Error'), TOAST)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <SectionCard
    :title="t('Admin Password Requirements')"
    data-test="security-admin"
  >
    <LoadError
      v-if="res.failed.value || (res.loaded.value && !hasConfig)"
      data-test="security-admin"
      @retry="res.load"
    />
    <form
      class="max-w-xl space-y-5 pb-4"
      novalidate
      @submit.prevent="save"
    >
      <div class="max-w-xs space-y-1.5">
        <Label for="security-admin-minlength">{{ t('Minimum password length') }}</Label>
        <Input
          id="security-admin-minlength"
          v-model="form.minLength"
          inputmode="numeric"
          :aria-invalid="(ready && !!errors.minLength) || undefined"
          data-test="security-admin-minlength"
        />
        <p
          v-if="ready && errors.minLength"
          class="text-sm text-destructive"
          data-test="security-admin-minlength-error"
        >
          {{ errors.minLength }}
        </p>
      </div>

      <fieldset class="space-y-2.5">
        <legend class="mb-2 text-sm font-medium">
          {{ t('Required Character Types') }}
        </legend>
        <div
          v-for="c in charTypes"
          :key="c.value"
          class="flex items-center gap-2"
        >
          <Checkbox
            :id="`security-admin-chartype-${c.value}`"
            :model-value="form.requiredCharacterTypes.includes(c.value)"
            :data-test="`security-admin-chartype-${c.value}`"
            @update:model-value="(v) => toggleType(c.value, v === true)"
          />
          <Label :for="`security-admin-chartype-${c.value}`">{{ c.label }}</Label>
        </div>
      </fieldset>

      <div class="space-y-2.5 border-t pt-4">
        <div
          v-for="f in flags"
          :key="f.key"
          class="flex items-center gap-2"
        >
          <Checkbox
            :id="f.test"
            :model-value="form[f.key]"
            :data-test="f.test"
            @update:model-value="(v) => (form[f.key] = v === true)"
          />
          <Label :for="f.test">{{ f.label }}</Label>
        </div>
      </div>

      <div
        v-for="f in numberFields"
        :key="f.key"
        class="max-w-xs space-y-1.5"
      >
        <Label :for="testIds[f.key]">{{ f.label }}</Label>
        <Input
          :id="testIds[f.key]"
          v-model="form[f.key]"
          inputmode="numeric"
          :aria-invalid="(ready && !!errors[f.key]) || undefined"
          :data-test="testIds[f.key]"
        />
        <p
          v-if="ready && errors[f.key]"
          class="text-sm text-destructive"
          :data-test="`${testIds[f.key]}-error`"
        >
          {{ errors[f.key] }}
        </p>
      </div>

      <div class="flex items-center gap-2">
        <Checkbox
          id="security-admin-onelogin"
          :model-value="form.oneLoginPerUser"
          data-test="security-admin-onelogin"
          @update:model-value="(v) => (form.oneLoginPerUser = v === true)"
        />
        <Label for="security-admin-onelogin">{{ t('Allow only one active session per user') }}</Label>
      </div>

      <Button
        type="submit"
        :disabled="saving || !ready"
        data-test="security-admin-save"
      >
        {{ t('Save') }}
      </Button>
    </form>
  </SectionCard>
</template>
