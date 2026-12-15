<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useForm } from 'vee-validate'
import { toTypedSchema } from '@vee-validate/zod'
import { z } from 'zod'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { required, uidSchema } from '@/lib/validation'

defineProps<{ open: boolean }>()
const emit = defineEmits<{ 'update:open': [boolean]; save: [name: string, uid: string] }>()
const { t } = useI18n()

const { handleSubmit, resetForm } = useForm({
  validationSchema: toTypedSchema(z.object({ name: required(), uid: uidSchema })),
  initialValues: { name: '', uid: '' },
})

// Old page bailed silently on invalid input; here the messages show and nothing is sent.
const submit = handleSubmit((v) => {
  emit('save', v.name, v.uid)
  resetForm()
})

function onOpen(o: boolean) {
  if (!o) resetForm()
  emit('update:open', o)
}
</script>

<template>
  <Dialog
    :open="open"
    @update:open="onOpen"
  >
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{{ t('Add Device') }}</DialogTitle>
      </DialogHeader>
      <form
        class="grid gap-4"
        novalidate
        @submit.prevent="submit"
      >
        <FormField
          v-slot="{ componentField }"
          name="name"
        >
          <FormItem>
            <FormLabel>{{ t('Name') }}</FormLabel>
            <FormControl>
              <Input
                v-bind="componentField"
                data-test="devices-add-name"
              />
            </FormControl>
            <FormMessage />
          </FormItem>
        </FormField>
        <FormField
          v-slot="{ componentField }"
          name="uid"
        >
          <FormItem>
            <FormLabel>{{ t('Unique ID') }}</FormLabel>
            <FormControl>
              <Input
                v-bind="componentField"
                data-test="devices-add-uid"
              />
            </FormControl>
            <FormMessage />
          </FormItem>
        </FormField>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            data-test="devices-add-cancel"
            @click="onOpen(false)"
          >
            {{ t('Cancel') }}
          </Button>
          <Button
            type="submit"
            data-test="devices-add-save"
          >
            {{ t('Save') }}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
