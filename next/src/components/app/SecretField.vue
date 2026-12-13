<script setup lang="ts">
import { computed, ref, useAttrs, useId, type StyleValue } from 'vue'
import { Eye, EyeOff } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

/**
 * Secret input (password type, reveal toggle, `autocomplete="new-password"` so browsers never fill a stored password).
 * Starts with whatever the model holds: pages keep secrets empty and say "saved" through the placeholder.
 * Other attrs (vee-validate `componentField`: name, onBlur) go to the input; `error` shows under it.
 */
defineOptions({ inheritAttrs: false })
const props = withDefaults(
  defineProps<{ label?: string; placeholder?: string; required?: boolean; disabled?: boolean; error?: string; id?: string; dataTest: string }>(),
  { label: undefined, placeholder: undefined, required: false, disabled: false, error: undefined, id: undefined },
)
const model = defineModel<string>({ default: '' })
const { t } = useI18n()
const attrs = useAttrs()
const shown = ref(false)
const uid = useId()
const inputId = computed(() => props.id ?? `secret-${uid}`)
const errorId = computed(() => `${inputId.value}-error`)
// class/style stay on the wrapper; everything else (name, onBlur, aria-*) goes to the input.
const inputAttrs = computed(() => Object.fromEntries(Object.entries(attrs).filter(([k]) => k !== 'class' && k !== 'style')))
// The caller's (e.g. FormControl's) aria-describedby / aria-invalid survive; `error` adds its id and forces invalid.
const describedBy = computed(
  () => [attrs['aria-describedby'] as string | undefined, props.error ? errorId.value : undefined].filter(Boolean).join(' ') || undefined,
)
const ariaInvalid = computed(() => (props.error ? true : (attrs['aria-invalid'] as boolean | 'true' | 'false' | undefined)))
const rootStyle = computed(() => attrs.style as StyleValue)
</script>

<template>
  <div
    class="space-y-2"
    :class="attrs.class"
    :style="rootStyle"
  >
    <Label
      v-if="label"
      :for="inputId"
    >{{ label }}</Label>
    <div class="relative">
      <Input
        v-bind="inputAttrs"
        :id="inputId"
        v-model="model"
        :type="shown ? 'text' : 'password'"
        autocomplete="new-password"
        :placeholder="placeholder"
        :required="required || undefined"
        :disabled="disabled"
        :aria-invalid="ariaInvalid"
        :aria-describedby="describedBy"
        class="pe-10"
        :data-test="dataTest"
      />
      <button
        type="button"
        class="text-muted-foreground hover:text-foreground absolute inset-y-0 end-0 flex w-10 items-center justify-center"
        :aria-label="shown ? t('Hide password') : t('Show password')"
        :aria-pressed="shown"
        :disabled="disabled"
        :data-test="`${dataTest}-toggle`"
        @click="shown = !shown"
      >
        <EyeOff
          v-if="shown"
          class="size-4"
        />
        <Eye
          v-else
          class="size-4"
        />
      </button>
    </div>
    <p
      v-if="error"
      :id="errorId"
      class="text-destructive text-sm"
      :data-test="`${dataTest}-error`"
    >
      {{ error }}
    </p>
  </div>
</template>
