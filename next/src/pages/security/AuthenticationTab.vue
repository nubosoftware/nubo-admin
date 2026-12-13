<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { withMessage } from '@/lib/httpError'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import SectionCard from '@/components/app/SectionCard.vue'
import { saveAuthentication, type AuthenticationReply } from '@/api/security'
import { useConfirm } from '@/composables/useConfirm'
import LoadError from './LoadError.vue'
import { PASSWORD_METHODS, SECOND_FACTOR_METHODS, authBody, intInRange, storedAuth, type StoredAuth } from './rules'
import type { Loaded } from './useLoad'

const props = defineProps<{ res: Loaded<AuthenticationReply> }>()
const { t } = useI18n()
const confirm = useConfirm()
const TOAST = { duration: 2000 }

const blank: StoredAuth = { passcodeType: '0', minChars: '', expirationDays: '', clientauthtype: 1, secondauthmethod: 3, otptype: 0 }
const stored = ref<StoredAuth>({ ...blank })
const form = ref<StoredAuth>({ ...blank })
const saving = ref(false)
let first = true

watch(
  () => props.res.data.value,
  (d) => {
    if (!d) return
    // Shared GET with Admin authentication: rebuild only when this tab's part changed (or on the first load), so
    // saving the other tab never wipes unsaved edits here.
    const next = storedAuth(d)
    if (first || JSON.stringify(next) !== JSON.stringify(stored.value)) form.value = { ...next }
    stored.value = next
    first = false
  },
  { immediate: true },
)

// Ruling §5.8-6: "None" (0) is listed only when it is the stored value (the server stores Password only for it).
const methods = computed(() => [
  ...(stored.value.clientauthtype === 0 ? [{ value: 0, label: t('None') }] : []),
  { value: 1, label: t('Password only') },
  { value: 2, label: t('Biometric/OTP only') },
  { value: 3, label: t('Both password and biometric/OTP') },
  { value: 4, label: t('Password or biometric/OTP') },
])
const secondFactors = computed(() => [
  { value: 1, label: t('Biometric only') },
  { value: 2, label: t('OTP only') },
  { value: 3, label: t('Biometric or OTP') },
])
const otpTypes = computed(() => [
  { value: 0, label: t('Time-based One-time Password (TOTP)') },
  { value: 1, label: t('SMS') },
])

const showPassword = computed(() => PASSWORD_METHODS.includes(form.value.clientauthtype))
const showSecond = computed(() => SECOND_FACTOR_METHODS.includes(form.value.clientauthtype))
const showOtp = computed(() => showSecond.value && form.value.secondauthmethod > 1)

const minCharsError = computed(() => {
  if (!showPassword.value) return ''
  const v = form.value.minChars.trim()
  if (v === '' || Number.isNaN(Number(v))) return t('Please enter a valid number')
  return intInRange(v, 6, 18) ? '' : t('Valid range: 6 - 18')
})
// Ruling §5.8-8: an integer 0–9998.
const expirationError = computed(() =>
  showPassword.value && !intInRange(form.value.expirationDays, 0, 9998) ? t('Enter a whole number from {min} to {max}', { min: 0, max: 9998 }) : '',
)

async function save() {
  if (!props.res.loaded.value || saving.value || minCharsError.value || expirationError.value) return
  const body = authBody(form.value, stored.value)
  // Ruling §5.8-4: a passcode type change forces every user of the org to change their passcode.
  if (String(body.passcodeType) !== stored.value.passcodeType) {
    const yes = await confirm({
      title: t('Password options'),
      description: t('WarningPasswordOptionChange'),
      confirmText: t('Yes'),
      destructive: true,
    })
    if (!yes) return
  }
  saving.value = true
  try {
    const r = await saveAuthentication(body)
    if (Number(r.status) === 1) {
      toast.success(t('Authentication method updated'), TOAST)
      await props.res.load()
    } else toast.error(withMessage(t('Error'), r.message), TOAST)
  } catch {
    toast.error(t('Error'), TOAST)
  } finally {
    saving.value = false
  }
}

const selectClass = 'border-input bg-background h-9 w-full max-w-sm rounded-md border px-3 text-sm'
</script>

<template>
  <SectionCard
    :title="t('Authentication')"
    data-test="security-auth"
  >
    <LoadError
      v-if="res.failed.value"
      data-test="security-auth"
      @retry="res.load"
    />
    <form
      class="max-w-xl space-y-5 pb-4"
      novalidate
      @submit.prevent="save"
    >
      <div class="space-y-1.5">
        <Label for="security-auth-method">{{ t('Authentication methods') }}</Label>
        <select
          id="security-auth-method"
          v-model.number="form.clientauthtype"
          :class="selectClass"
          data-test="security-auth-method"
        >
          <option
            v-for="m in methods"
            :key="m.value"
            :value="m.value"
          >
            {{ m.label }}
          </option>
        </select>
        <p
          v-if="form.clientauthtype === 0"
          class="text-[12.5px] text-muted-foreground"
          data-test="security-auth-none-hint"
        >
          {{ t('Saving stores Password only') }}
        </p>
      </div>

      <div
        v-if="showPassword"
        class="space-y-4 rounded-lg border p-4"
        data-test="security-auth-password"
      >
        <fieldset class="space-y-2.5">
          <legend class="mb-2.5 text-sm font-medium">
            {{ t('Password options') }}
          </legend>
          <label class="flex items-center gap-2 text-sm">
            <input
              v-model="form.passcodeType"
              type="radio"
              name="security-auth-passcode-type"
              value="0"
              class="size-4 accent-primary"
              data-test="security-auth-passcode-type-0"
            >
            {{ t('Passcode (digits)') }}
          </label>
          <label class="flex items-center gap-2 text-sm">
            <input
              v-model="form.passcodeType"
              type="radio"
              name="security-auth-passcode-type"
              value="1"
              class="size-4 accent-primary"
              data-test="security-auth-passcode-type-1"
            >
            {{ t('Password (contains characters)') }}
          </label>
        </fieldset>
        <div
          v-if="form.passcodeType === '1'"
          class="rounded-md bg-muted/50 px-3 py-2 text-[12.5px] text-muted-foreground"
          data-test="security-auth-requirements"
        >
          <p class="font-medium text-foreground">
            {{ t('Password requirements') }}
          </p>
          <p>{{ t('- Use upper-case or lower-case letters (case sensitive)') }}</p>
          <p>{{ t('- Include one or more numerical digits') }}</p>
          <p>{{ t('- Include one or more special characters:') }} &gt;&lt;)(&amp;$+;:=?@#|.^*_~{}%!-'</p>
        </div>
        <div class="max-w-xs space-y-1.5">
          <Label for="security-auth-minchars">{{ t('Password length') }}</Label>
          <Input
            id="security-auth-minchars"
            v-model="form.minChars"
            inputmode="numeric"
            :aria-invalid="!!minCharsError || undefined"
            data-test="security-auth-minchars"
          />
          <p
            v-if="minCharsError"
            class="text-sm text-destructive"
            data-test="security-auth-minchars-error"
          >
            {{ minCharsError }}
          </p>
        </div>
        <div class="max-w-xs space-y-1.5">
          <Label for="security-auth-expiration">{{ t('Expiration days') }}</Label>
          <Input
            id="security-auth-expiration"
            v-model="form.expirationDays"
            inputmode="numeric"
            :aria-invalid="!!expirationError || undefined"
            data-test="security-auth-expiration"
          />
          <p class="text-[12.5px] text-muted-foreground">
            {{ t('Ask users to change password every (insert 0 for unlimited)') }}
          </p>
          <p
            v-if="expirationError"
            class="text-sm text-destructive"
            data-test="security-auth-expiration-error"
          >
            {{ expirationError }}
          </p>
        </div>
      </div>

      <div
        v-if="showSecond"
        class="space-y-1.5"
      >
        <Label for="security-auth-second">{{ t('Second factor authentication methods') }}</Label>
        <select
          id="security-auth-second"
          v-model.number="form.secondauthmethod"
          :class="selectClass"
          data-test="security-auth-second"
        >
          <option
            v-for="m in secondFactors"
            :key="m.value"
            :value="m.value"
          >
            {{ m.label }}
          </option>
        </select>
      </div>
      <div
        v-if="showOtp"
        class="space-y-1.5"
      >
        <Label for="security-auth-otp">{{ t('OTP methods') }}</Label>
        <select
          id="security-auth-otp"
          v-model.number="form.otptype"
          :class="selectClass"
          data-test="security-auth-otp"
        >
          <option
            v-for="m in otpTypes"
            :key="m.value"
            :value="m.value"
          >
            {{ m.label }}
          </option>
        </select>
      </div>

      <Button
        type="submit"
        :disabled="saving || !res.loaded.value"
        data-test="security-auth-save"
      >
        {{ t('Save') }}
      </Button>
    </form>
  </SectionCard>
</template>
