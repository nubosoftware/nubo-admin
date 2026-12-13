<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { UserSearch } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import PickProfilesDialog from '@/components/app/PickProfilesDialog.vue'
import { ALERT_VAR_TOKENS, createAlert, updateAlert, type AlertForm, type AlertMethod, type MonitorAlert } from '@/api/sessionMonitor'
import { errText } from '@/lib/httpError'
import { SUBJECT_VARS, TEXT_VARS, mergeEmails, splitList, validateAlert, type AlertErrors } from './state'

// New / Edit alert (inv §1.3, ruling B5): subject hidden for SMS (the title is sent), recipients required, e-mails
// validated, hints list the variables the plugin really replaces.
const props = defineProps<{ alert: MonitorAlert | null }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ saved: [] }>()
const { t } = useI18n()
const TOAST = { duration: 2000 }

const blank = (): AlertForm => ({
  title: t('sm-alert-default-title'),
  condition_prompt: t('sm-alert-default-condition'),
  notify_method: 'email',
  notify_users: '',
  notify_entities: '',
  notify_subject: t('sm-alert-default-subject', ALERT_VAR_TOKENS),
  notify_text: t('sm-alert-default-text', ALERT_VAR_TOKENS),
})
const fromAlert = (a: MonitorAlert): AlertForm => ({
  title: a.title ?? '',
  condition_prompt: a.condition_prompt ?? '',
  notify_method: a.notify_method === 'sms' ? 'sms' : 'email',
  notify_users: a.notify_users ?? '',
  notify_entities: a.notify_entities ?? '',
  notify_subject: a.notify_subject ?? '',
  notify_text: a.notify_text ?? '',
})

const form = ref<AlertForm>(blank())
const tried = ref(false)
const saving = ref(false)
watch(open, (o) => {
  if (!o) return
  form.value = props.alert ? fromAlert(props.alert) : blank()
  tried.value = false
})
const errors = computed<AlertErrors>(() => (tried.value ? validateAlert(form.value, t) : {}))
const sms = computed(() => form.value.notify_method === 'sms')
const methods = computed<{ value: AlertMethod; label: string }[]>(() => [
  { value: 'email', label: t('E-mail') },
  { value: 'sms', label: t('SMS') },
])

const picking = ref(false)
const exclude = computed(() => new Set(splitList(form.value.notify_users)))
function addProfiles(emails: string[]) {
  form.value = { ...form.value, notify_users: mergeEmails(form.value.notify_users, emails) }
  picking.value = false
}

async function save() {
  tried.value = true
  if (Object.keys(validateAlert(form.value, t)).length || saving.value) return
  saving.value = true
  const editingId = props.alert?.id
  try {
    const r = editingId !== undefined ? await updateAlert(editingId, form.value) : await createAlert(form.value)
    if (Number(r.status) === 1) {
      toast.success(editingId !== undefined ? t('Alert updated successfully') : t('Alert created successfully'), TOAST)
      open.value = false
      emit('saved')
    } else toast.error(t('Could not save the alert'), TOAST)
  } catch (e) {
    toast.error(errText(e, t('Could not save the alert')), TOAST)
  } finally {
    saving.value = false
  }
}

const selectClass = 'border-input bg-background h-9 w-full rounded-md border px-3 text-sm'
const hint = 'text-[12.5px] text-muted-foreground'
const err = 'text-sm text-destructive'
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent
      class="max-h-[90vh] overflow-y-auto sm:max-w-2xl"
      data-test="sm-alert-dialog"
    >
      <DialogHeader>
        <DialogTitle>{{ alert ? t('Edit Alert') : t('New Alert') }}</DialogTitle>
        <DialogDescription class="sr-only">
          {{ alert ? t('Edit Alert') : t('New Alert') }}
        </DialogDescription>
      </DialogHeader>
      <form
        class="grid gap-4"
        novalidate
        @submit.prevent="save"
      >
        <div class="grid gap-1.5">
          <Label for="sm-alert-title">{{ t('Title') }} *</Label>
          <Input
            id="sm-alert-title"
            v-model="form.title"
            :aria-invalid="!!errors.title || undefined"
            data-test="sm-alert-title"
          />
          <p
            v-if="errors.title"
            :class="err"
            data-test="sm-alert-title-error"
          >
            {{ errors.title }}
          </p>
        </div>

        <div class="grid gap-1.5">
          <Label for="sm-alert-condition">{{ t('Condition Prompt') }} *</Label>
          <Textarea
            id="sm-alert-condition"
            v-model="form.condition_prompt"
            rows="3"
            :aria-invalid="!!errors.condition_prompt || undefined"
            data-test="sm-alert-condition"
          />
          <p :class="hint">
            {{ t('Example: Trigger when security_threat_severity is at least high or it_issues_severity is at least high on mobile device sessions') }}
          </p>
          <p
            v-if="errors.condition_prompt"
            :class="err"
            data-test="sm-alert-condition-error"
          >
            {{ errors.condition_prompt }}
          </p>
        </div>

        <div class="grid gap-1.5">
          <Label for="sm-alert-method">{{ t('Notification Method') }} *</Label>
          <select
            id="sm-alert-method"
            v-model="form.notify_method"
            :class="selectClass"
            data-test="sm-alert-method"
          >
            <option
              v-for="m in methods"
              :key="m.value"
              :value="m.value"
            >
              {{ m.label }}
            </option>
          </select>
        </div>

        <div class="grid gap-1.5">
          <Label for="sm-alert-users">{{ t('Notify Users (comma separated emails)') }}</Label>
          <div class="flex gap-2">
            <Input
              id="sm-alert-users"
              v-model="form.notify_users"
              :aria-invalid="!!(errors.notify_users || errors.recipients) || undefined"
              data-test="sm-alert-users"
            />
            <Button
              type="button"
              variant="outline"
              data-test="sm-alert-browse"
              @click="picking = true"
            >
              <UserSearch class="size-4" />{{ t('Browse Profiles') }}
            </Button>
          </div>
          <p
            v-if="errors.notify_users"
            :class="err"
            data-test="sm-alert-users-error"
          >
            {{ errors.notify_users }}
          </p>
        </div>

        <div class="grid gap-1.5">
          <Label for="sm-alert-entities">{{ t('Notify Entities (comma separated)') }}</Label>
          <Input
            id="sm-alert-entities"
            v-model="form.notify_entities"
            :aria-invalid="!!errors.recipients || undefined"
            data-test="sm-alert-entities"
          />
          <p
            v-if="errors.recipients"
            :class="err"
            data-test="sm-alert-recipients-error"
          >
            {{ errors.recipients }}
          </p>
          <p
            v-else
            :class="hint"
          >
            {{ t('At least one recipient (Users or Entities) is required') }}
          </p>
        </div>

        <div
          v-if="!sms"
          class="grid gap-1.5"
        >
          <Label for="sm-alert-subject">{{ t('Notification Subject') }} *</Label>
          <Input
            id="sm-alert-subject"
            v-model="form.notify_subject"
            :aria-invalid="!!errors.notify_subject || undefined"
            data-test="sm-alert-subject"
          />
          <p
            :class="hint"
            data-test="sm-alert-subject-hint"
          >
            {{ t('You can use these variables: {vars}', { vars: SUBJECT_VARS }) }}
          </p>
          <p
            v-if="errors.notify_subject"
            :class="err"
            data-test="sm-alert-subject-error"
          >
            {{ errors.notify_subject }}
          </p>
        </div>
        <p
          v-else
          :class="hint"
          data-test="sm-alert-sms-hint"
        >
          {{ t('SMS alerts use the title as the subject') }}
        </p>

        <div class="grid gap-1.5">
          <Label for="sm-alert-text">{{ t('Notification Text') }} *</Label>
          <Textarea
            id="sm-alert-text"
            v-model="form.notify_text"
            rows="8"
            :aria-invalid="!!errors.notify_text || undefined"
            data-test="sm-alert-text"
          />
          <p
            :class="hint"
            data-test="sm-alert-text-hint"
          >
            {{ t('You can use these variables: {vars}', { vars: TEXT_VARS }) }}
          </p>
          <p
            v-if="errors.notify_text"
            :class="err"
            data-test="sm-alert-text-error"
          >
            {{ errors.notify_text }}
          </p>
        </div>

        <DialogFooter class="pt-2">
          <Button
            type="button"
            variant="outline"
            data-test="sm-alert-cancel"
            @click="open = false"
          >
            {{ t('Cancel') }}
          </Button>
          <Button
            type="submit"
            :disabled="saving"
            data-test="sm-alert-save"
          >
            {{ t('Save') }}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
  <PickProfilesDialog
    v-model:open="picking"
    :title="t('Select Profiles')"
    :confirm-label="t('Add Selected')"
    :exclude="exclude"
    @confirm="addProfiles"
  />
</template>
