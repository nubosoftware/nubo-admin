<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'

const props = defineProps<{ open: boolean; profileName: string }>()
const emit = defineEmits<{ 'update:open': [boolean]; confirm: [removeStorage: boolean] }>()
const { t } = useI18n()

const removeStorage = ref(false)
// The checkbox is reset every time the dialog closes (inv §3.3).
watch(
  () => props.open,
  (o) => {
    if (!o) removeStorage.value = false
  },
)
</script>

<template>
  <AlertDialog
    :open="open"
    @update:open="emit('update:open', $event)"
  >
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{{ t('Are you sure you want to delete profile', { profileName }) }}</AlertDialogTitle>
        <AlertDialogDescription as="div">
          <label class="flex items-center gap-2 text-sm">
            <Checkbox
              v-model="removeStorage"
              data-test="profile-delete-storage"
            />
            {{ t('Also remove all device storage data') }}
          </label>
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <Button
          variant="outline"
          data-test="profile-delete-cancel"
          @click="emit('update:open', false)"
        >
          {{ t('Cancel') }}
        </Button>
        <Button
          variant="destructive"
          data-test="profile-delete-confirm"
          @click="emit('confirm', removeStorage)"
        >
          {{ t('OK') }}
        </Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>
