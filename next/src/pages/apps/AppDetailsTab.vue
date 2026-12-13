<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import ReadonlyField from '@/components/app/ReadonlyField.vue'
import SectionCard from '@/components/app/SectionCard.vue'
import type { AppDetailsBody, AppDetailsData } from '@/api/appDetails'
import { usePageContext } from '@/composables/usePageContext'

const props = defineProps<{ details: AppDetailsData; canWrite: boolean; ready: boolean; saving: boolean }>()
const emit = defineEmits<{ save: [body: AppDetailsBody] }>()
const { t } = useI18n()

// Chat context: the loaded store texts (props, not the form being typed).
usePageContext('details', () => ({
  view: 'details',
  summary: {
    appSummary: str(props.details.summary) || null,
    categories: str(props.details.categories) || null,
    description: str(props.details.description) || null,
    canEdit: props.canWrite,
  },
}))

const str = (v: unknown) => (v === undefined || v === null ? '' : String(v))
const form = ref({ appName: '', summary: '', categories: '', description: '', displayprotocol: '0' })
// A different app (or a reload after save) refills the form from the loaded record.
watch(
  () => props.details,
  (d) => {
    form.value = {
      appName: str(d.appname),
      summary: str(d.summary),
      categories: str(d.categories),
      description: str(d.description),
      displayprotocol: str(d.displayprotocol ?? 0) || '0',
    }
  },
  { immediate: true },
)

const MODES: [string, string][] = [
  ['0', 'Auto-detect'],
  ['1', 'Server Rendering'],
  ['2', 'Client Rendering'],
  ['3', 'Server Rendering for iOS only'],
]
const editable = () => props.canWrite && props.ready
const baseImage = () => Number(props.details.base_image_app) === 1 || props.details.base_image_app === true

function save() {
  const f = form.value
  emit('save', {
    appName: f.appName,
    appDescription: f.description,
    appSummary: f.summary,
    appCategories: f.categories,
    displayprotocol: f.displayprotocol,
  })
}
</script>

<template>
  <form
    novalidate
    @submit.prevent="save"
  >
    <SectionCard
      :title="t('Details')"
      data-test="app-card-details"
    >
      <div class="grid gap-x-4 gap-y-3.5 sm:grid-cols-2">
        <div class="grid gap-1">
          <label class="text-sm font-medium">{{ t('App Name') }}</label>
          <Input
            v-model="form.appName"
            :disabled="!editable()"
            data-test="app-field-name"
          />
        </div>
        <div class="grid gap-1">
          <label class="text-sm font-medium">{{ t('Summary') }}</label>
          <Input
            v-model="form.summary"
            :disabled="!editable()"
            data-test="app-field-summary"
          />
        </div>
        <div class="grid gap-1 sm:col-span-2">
          <label class="text-sm font-medium">{{ t('Categories') }}</label>
          <Input
            v-model="form.categories"
            :placeholder="t('Separate names by comma')"
            :disabled="!editable()"
            data-test="app-field-categories"
          />
        </div>
        <div class="grid gap-1 sm:col-span-2">
          <label class="text-sm font-medium">{{ t('Description') }}</label>
          <Textarea
            v-model="form.description"
            rows="4"
            :disabled="!editable()"
            data-test="app-field-description"
          />
        </div>
        <ReadonlyField
          :label="t('Version Name')"
          :value="str(details.versionname)"
          data-test="app-field-versionname"
        />
        <ReadonlyField
          :label="t('Version Code')"
          :value="str(details.versioncode)"
          data-test="app-field-versioncode"
        />
        <div class="grid gap-1">
          <span class="text-sm font-medium">{{ t('Rendering Mode') }}</span>
          <Select
            v-model="form.displayprotocol"
            :disabled="!editable()"
          >
            <SelectTrigger
              class="w-full"
              data-test="app-field-rendering"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                v-for="[v, l] in MODES"
                :key="v"
                :value="v"
              >
                {{ t(l) }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        <label
          v-if="baseImage()"
          class="flex items-center gap-2 self-end text-sm"
        >
          <Checkbox
            :model-value="true"
            disabled
            data-test="app-field-baseimage"
          />{{ t('App included in base image') }}
        </label>
      </div>
      <template
        v-if="canWrite"
        #footer
      >
        <Button
          type="submit"
          :disabled="!ready || saving"
          data-test="app-save"
        >
          {{ t('Save') }}
        </Button>
      </template>
    </SectionCard>
  </form>
</template>
