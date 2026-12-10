<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Eye, EyeOff, Loader2 } from 'lucide-vue-next'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { EMAIL_RE, useLogin } from '@/composables/useLogin'
import logoUrl from '@/assets/logo.png'

const { t } = useI18n()
const login = useLogin()
const { step, message, busy, accountLocked, msConfig, email, showLogoutDialog } = login

const password = ref('')
const passwordCheck = ref('')
const showPassword = ref(false)
const showPasswordCheck = ref(false)
const emailTouched = ref(false)

const emailError = computed(() => {
  if (!emailTouched.value) return ''
  if (!email.value) return t('Email is required')
  return EMAIL_RE.test(email.value) ? '' : t('Email must be valid')
})
const credentialsValid = computed(() => EMAIL_RE.test(email.value) && !!password.value)
const newPasswordErrors = computed(() => (password.value ? login.passwordErrors(password.value) : []))
const checkError = computed(() =>
  passwordCheck.value && passwordCheck.value !== password.value ? t('Passwords do not match') : '',
)
const newPasswordValid = computed(
  () => !!password.value && !newPasswordErrors.value.length && password.value === passwordCheck.value,
)
const showMs = computed(() => msConfig.value.microsoftLogin && step.value === 'credentials')

function clearFields() {
  password.value = ''
  passwordCheck.value = ''
  showPassword.value = false
  showPasswordCheck.value = false
}

async function onSubmit() {
  if (step.value === 'reset') return onReset()
  if (step.value === 'setPassword') {
    if (!newPasswordValid.value) return
    const [pw, confirm] = [password.value, passwordCheck.value]
    clearFields()
    return login.submitNewPassword(pw, confirm)
  }
  emailTouched.value = true
  if (!credentialsValid.value) return
  const pw = password.value
  clearFields()
  await login.submit(email.value, pw)
}

async function onReset() {
  emailTouched.value = true
  if (emailError.value) return
  await login.requestReset(email.value)
}

function onForgot() {
  clearFields()
  login.startReset()
}

onMounted(() => void login.init())
onBeforeUnmount(() => {
  clearFields()
  login.dispose()
})
</script>

<template>
  <div
    data-test="login-page"
    class="bg-muted flex min-h-svh items-center justify-center p-4 sm:p-6"
  >
    <Card class="w-full max-w-sm gap-5 shadow-md">
      <CardHeader class="items-center justify-items-center gap-3 text-center">
        <img
          :src="logoUrl"
          alt="Nubo"
          class="h-12 w-auto rounded-md"
          data-test="login-logo"
        >
        <h1 class="text-lg font-semibold tracking-tight">
          {{ t('control-panel') }}
        </h1>
      </CardHeader>

      <CardContent class="flex flex-col gap-4">
        <Alert
          v-if="message && message.text"
          :variant="message.type === 'error' ? 'destructive' : 'default'"
          :class="message.type === 'success' ? 'text-success' : message.type === 'info' ? 'bg-muted/50' : 'border-destructive/40 dark:*:data-[slot=alert-description]:text-red-400'"
          :data-test="message.type === 'error' ? 'login-error' : 'login-info'"
        >
          <AlertDescription :class="message.type === 'success' ? 'text-success' : ''">
            {{ message.text }}
          </AlertDescription>
        </Alert>

        <!-- activation / unlock wait -->
        <div
          v-if="step === 'validationWait'"
          class="flex items-center justify-between gap-2"
        >
          <Button
            variant="outline"
            data-test="login-wait-cancel"
            @click="login.cancelWait()"
          >
            {{ t('Cancel') }}
          </Button>
          <Button
            v-if="accountLocked"
            data-test="login-resend-unlock"
            @click="login.resendUnlock()"
          >
            {{ t('Resend Unlock Email') }}
          </Button>
        </div>

        <form
          v-else
          class="flex flex-col gap-4"
          autocomplete="off"
          novalidate
          @submit.prevent="onSubmit"
        >
          <div
            v-if="step !== 'setPassword'"
            class="grid gap-2"
          >
            <Label for="login-email">{{ t('Enter your email address') }}</Label>
            <Input
              id="login-email"
              v-model="email"
              type="email"
              autocomplete="off"
              data-test="login-email"
              :aria-invalid="!!emailError || undefined"
              @blur="emailTouched = true"
            />
            <p
              v-if="emailError"
              class="text-destructive text-xs"
            >
              {{ emailError }}
            </p>
          </div>

          <div
            v-if="step !== 'reset'"
            class="grid gap-2"
          >
            <Label for="login-password">{{ t('Enter your password') }}</Label>
            <div class="relative">
              <Input
                id="login-password"
                v-model="password"
                :type="showPassword ? 'text' : 'password'"
                autocomplete="new-password"
                class="pr-10"
                data-test="login-password"
                :aria-invalid="step === 'setPassword' && newPasswordErrors.length ? true : undefined"
              />
              <button
                type="button"
                class="text-muted-foreground hover:text-foreground absolute inset-y-0 right-0 flex w-10 items-center justify-center"
                :aria-label="showPassword ? t('Hide password') : t('Show password')"
                data-test="login-toggle-password"
                @click="showPassword = !showPassword"
              >
                <EyeOff
                  v-if="showPassword"
                  class="size-4"
                />
                <Eye
                  v-else
                  class="size-4"
                />
              </button>
            </div>
            <ul
              v-if="step === 'setPassword' && newPasswordErrors.length"
              class="text-destructive list-none space-y-0.5 text-xs"
              data-test="login-password-errors"
            >
              <li
                v-for="e in newPasswordErrors"
                :key="e"
              >
                {{ e }}
              </li>
            </ul>
          </div>

          <div
            v-if="step === 'setPassword'"
            class="grid gap-2"
          >
            <Label for="login-password-check">{{ t('Re-enter your password') }}</Label>
            <div class="relative">
              <Input
                id="login-password-check"
                v-model="passwordCheck"
                :type="showPasswordCheck ? 'text' : 'password'"
                autocomplete="new-password"
                class="pr-10"
                data-test="login-password-check"
                :aria-invalid="!!checkError || undefined"
              />
              <button
                type="button"
                class="text-muted-foreground hover:text-foreground absolute inset-y-0 right-0 flex w-10 items-center justify-center"
                :aria-label="showPasswordCheck ? t('Hide password') : t('Show password')"
                data-test="login-toggle-password-check"
                @click="showPasswordCheck = !showPasswordCheck"
              >
                <EyeOff
                  v-if="showPasswordCheck"
                  class="size-4"
                />
                <Eye
                  v-else
                  class="size-4"
                />
              </button>
            </div>
            <p
              v-if="checkError"
              class="text-destructive text-xs"
            >
              {{ checkError }}
            </p>
          </div>

          <div
            v-if="step === 'reset'"
            class="flex items-center gap-2"
          >
            <Button
              type="submit"
              class="flex-1"
              :disabled="busy"
              data-test="login-reset-submit"
            >
              {{ t('Reset Password') }}
            </Button>
            <Button
              type="button"
              variant="outline"
              data-test="login-reset-cancel"
              @click="login.cancelReset()"
            >
              {{ t('Cancel') }}
            </Button>
          </div>

          <div
            v-else
            class="flex flex-col gap-3"
          >
            <Button
              type="submit"
              class="w-full"
              :disabled="busy || !(step === 'setPassword' ? newPasswordValid : credentialsValid)"
              data-test="login-submit"
            >
              <Loader2
                v-if="busy && !showMs"
                class="animate-spin"
              />
              {{ t('login') }}
            </Button>
            <button
              type="button"
              class="text-primary self-center text-sm underline-offset-4 hover:underline"
              data-test="login-forgot"
              @click="onForgot"
            >
              {{ t('Forgot Password') }}
            </button>
          </div>
        </form>

        <div
          v-if="showMs"
          class="flex flex-col gap-4"
          data-test="ms-login"
        >
          <div class="text-muted-foreground flex items-center gap-3 text-xs uppercase">
            <span class="bg-border h-px flex-1" />
            {{ t('or') }}
            <span class="bg-border h-px flex-1" />
          </div>
          <Button
            variant="outline"
            class="w-full"
            :disabled="busy"
            data-test="ms-login-btn"
            @click="login.microsoftSignIn()"
          >
            <Loader2
              v-if="busy"
              class="animate-spin"
            />
            <svg
              v-else
              width="18"
              height="18"
              viewBox="0 0 21 21"
              aria-hidden="true"
            >
              <rect
                x="1"
                y="1"
                width="9"
                height="9"
                fill="#f25022"
              />
              <rect
                x="11"
                y="1"
                width="9"
                height="9"
                fill="#7fba00"
              />
              <rect
                x="1"
                y="11"
                width="9"
                height="9"
                fill="#00a4ef"
              />
              <rect
                x="11"
                y="11"
                width="9"
                height="9"
                fill="#ffb900"
              />
            </svg>
            {{ t('Sign in with Microsoft') }}
          </Button>
        </div>
      </CardContent>
    </Card>

    <Dialog
      :open="showLogoutDialog"
      @update:open="(v: boolean) => { if (!v) login.cancelLogout() }"
    >
      <DialogContent
        class="sm:max-w-md"
        :show-close-button="false"
        data-test="login-active-session"
      >
        <DialogHeader>
          <DialogTitle>{{ t('Active Session Detected') }}</DialogTitle>
          <DialogDescription>
            {{ t('You are already logged in another session. Would you like to proceed and logout the other session?') }}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            variant="outline"
            data-test="login-active-session-cancel"
            @click="login.cancelLogout()"
          >
            {{ t('Cancel') }}
          </Button>
          <Button
            data-test="login-active-session-proceed"
            @click="login.proceedLogout()"
          >
            {{ t('Proceed') }}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
</template>
