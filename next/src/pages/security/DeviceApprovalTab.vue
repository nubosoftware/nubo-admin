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
import { saveDeviceApproval, type DeviceApproval } from '@/api/security'
import type { StatusReply } from '@/api/util'
import LoadError from './LoadError.vue'
import { EMAIL_RE, PUSH_NOTIFIER } from './rules'
import type { Loaded } from './useLoad'

const props = defineProps<{ res: Loaded<StatusReply & Partial<DeviceApproval>> }>()
const { t } = useI18n()
const TOAST = { duration: 2000 }

const type = ref('0')
/** Last radio choice (0/1/2): unchecking SMS goes back to it (ruling §5.8-15). */
const prevRadio = ref('0')
const notifType = ref<'push' | 'email'>('push')
const notifierAdmin = ref('')
const allowReg = ref(false)
const saving = ref(false)
const tried = ref(false)

watch(
  () => props.res.data.value,
  (d) => {
    if (!d) return
    type.value = String(d.deviceApprovalType ?? '0')
    prevRadio.value = ['0', '1', '2'].includes(type.value) ? type.value : '0'
    notifierAdmin.value = d.notifierAdmin ?? ''
    notifType.value = notifierAdmin.value === PUSH_NOTIFIER ? 'push' : 'email'
    allowReg.value = Number(d.allowdevicereg) === 1
    tried.value = false
  },
  { immediate: true },
)

const sms = computed(() => type.value === '3')
const showNotify = computed(() => type.value !== '0' && !sms.value)
const showEmail = computed(() => showNotify.value && notifType.value === 'email')

function pickRadio(v: string) {
  type.value = v
  prevRadio.value = v
}
function setSms(on: boolean) {
  if (on) {
    if (type.value !== '3') prevRadio.value = type.value
    type.value = '3'
  } else type.value = prevRadio.value
}
function setNotif(v: 'push' | 'email') {
  notifType.value = v
  if (v === 'push') notifierAdmin.value = PUSH_NOTIFIER
  else if (notifierAdmin.value === PUSH_NOTIFIER) notifierAdmin.value = ''
}

const emailError = computed(() => {
  if (!showEmail.value) return ''
  if (!notifierAdmin.value) return t('Email is required')
  if (!EMAIL_RE.test(notifierAdmin.value)) return t('Email must be valid')
  return ''
})

async function save() {
  tried.value = true
  if (!props.res.loaded.value || saving.value || emailError.value) return
  saving.value = true
  try {
    const r = await saveDeviceApproval({
      deviceApprovalType: type.value,
      notifierAdmin: notifierAdmin.value,
      allowdevicereg: allowReg.value ? 1 : 0,
    })
    if (Number(r.status) === 1) {
      toast.success(t('Device approval updated'), TOAST)
      await props.res.load()
    } else toast.error(withMessage(t('Error'), r.message), TOAST)
  } catch {
    toast.error(t('Error'), TOAST)
  } finally {
    saving.value = false
  }
}

const radios = computed(() => [
  { value: '0', label: t('Automatically approve/reset devices') },
  { value: '1', label: t('Manually approve/reset devices') },
  { value: '2', label: t('Both') },
])
</script>

<template>
  <SectionCard
    :title="t('Device approval options')"
    data-test="security-approval"
  >
    <LoadError
      v-if="res.failed.value"
      data-test="security-approval"
      @retry="res.load"
    />
    <form
      class="max-w-xl space-y-5 pb-4"
      novalidate
      @submit.prevent="save"
    >
      <fieldset class="space-y-2.5">
        <legend class="sr-only">
          {{ t('Device approval options') }}
        </legend>
        <label
          v-for="r in radios"
          :key="r.value"
          class="flex items-center gap-2 text-sm"
        >
          <input
            type="radio"
            name="security-approval-type"
            class="size-4 accent-primary"
            :value="r.value"
            :checked="type === r.value"
            :data-test="`security-approval-type-${r.value}`"
            @change="pickRadio(r.value)"
          >
          {{ r.label }}
        </label>
      </fieldset>

      <fieldset
        v-if="showNotify"
        class="space-y-2.5 rounded-lg border p-4"
        data-test="security-approval-notify"
      >
        <legend class="px-1 text-sm font-medium">
          {{ t('Notify admins by:') }}
        </legend>
        <label class="flex items-center gap-2 text-sm">
          <input
            type="radio"
            name="security-approval-notify"
            class="size-4 accent-primary"
            :checked="notifType === 'push'"
            data-test="security-approval-notify-push"
            @change="setNotif('push')"
          >
          {{ t('Push notification to admins devices') }}
        </label>
        <label class="flex items-center gap-2 text-sm">
          <input
            type="radio"
            name="security-approval-notify"
            class="size-4 accent-primary"
            :checked="notifType === 'email'"
            data-test="security-approval-notify-email"
            @change="setNotif('email')"
          >
          {{ t('Email to a dedicated email address') }}
        </label>
        <div
          v-if="showEmail"
          class="max-w-sm space-y-1.5 ps-6"
        >
          <Label for="security-approval-email">{{ t('Email') }}</Label>
          <Input
            id="security-approval-email"
            v-model="notifierAdmin"
            type="email"
            :aria-invalid="(tried && !!emailError) || undefined"
            data-test="security-approval-email"
          />
          <p
            v-if="tried && emailError"
            class="text-sm text-destructive"
            data-test="security-approval-email-error"
          >
            {{ emailError }}
          </p>
        </div>
      </fieldset>

      <div class="flex items-center gap-2">
        <Checkbox
          id="security-approval-sms"
          :model-value="sms"
          data-test="security-approval-sms"
          @update:model-value="(v) => setSms(v === true)"
        />
        <Label for="security-approval-sms">{{ t("Send SMS activation code to user's phone") }}</Label>
      </div>
      <div class="flex items-center gap-2">
        <Checkbox
          id="security-approval-allowreg"
          :model-value="allowReg"
          data-test="security-approval-allowreg"
          @update:model-value="(v) => (allowReg = v === true)"
        />
        <Label for="security-approval-allowreg">{{ t('Allow self device registration') }}</Label>
      </div>

      <Button
        type="submit"
        :disabled="saving || !res.loaded.value"
        data-test="security-approval-save"
      >
        {{ t('Save') }}
      </Button>
    </form>
  </SectionCard>
</template>
