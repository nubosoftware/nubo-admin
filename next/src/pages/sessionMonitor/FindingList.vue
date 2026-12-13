<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ExternalLink } from 'lucide-vue-next'
import ToneBadge from '@/components/app/ToneBadge.vue'
import { severityTones } from '@/lib/tones'
import { mitreUrl, sortBySeverity, str, uniqueTactics, type Finding } from './sessionView'

/** Threats or IT issues of the analysis, highest severity first (case-insensitive; missing → Unknown). */
const props = defineProps<{ items: Finding[]; mitre?: boolean; dataTest: string }>()
const { t } = useI18n()

const rows = computed(() =>
  sortBySeverity(props.items).map((f) => ({
    severity: f.severity,
    description: str(f.description),
    justification: str(f.justification),
    actions: (Array.isArray(f.supportingActions) ? f.supportingActions : []).map(str).filter(Boolean),
    techniques: props.mitre
      ? (Array.isArray(f.mitreAttackPatterns) ? f.mitreAttackPatterns : [])
          .filter((p) => p && typeof p === 'object')
          .map((p) => ({ id: str(p.techniqueId), name: str(p.techniqueName), url: mitreUrl(p.techniqueId) }))
          .filter((p) => p.id || p.name)
      : [],
    tactics: props.mitre ? uniqueTactics(f) : [],
  })),
)
</script>

<template>
  <ul class="flex flex-col divide-y">
    <li
      v-for="(f, i) in rows"
      :key="i"
      class="flex flex-col gap-2 py-3 first:pt-0 last:pb-0"
      :data-test="`${dataTest}-item`"
    >
      <div class="flex items-start gap-2">
        <ToneBadge
          :map="severityTones"
          :value="f.severity"
          variant="chip"
          :data-test="`${dataTest}-severity`"
        />
        <p class="text-sm font-medium">
          {{ f.description }}
        </p>
      </div>
      <p
        v-if="f.justification"
        class="text-sm whitespace-pre-line text-muted-foreground"
      >
        {{ f.justification }}
      </p>
      <div v-if="f.actions.length">
        <p class="text-xs font-medium text-muted-foreground">
          {{ t('Supporting Actions') }}
        </p>
        <ul class="ms-4 list-disc text-sm">
          <li
            v-for="(a, j) in f.actions"
            :key="j"
          >
            {{ a }}
          </li>
        </ul>
      </div>
      <div v-if="f.techniques.length">
        <p class="text-xs font-medium text-muted-foreground">
          {{ t('MITRE ATT&CK Techniques') }}
        </p>
        <div class="mt-1 flex flex-wrap gap-1.5">
          <template
            v-for="(m, j) in f.techniques"
            :key="j"
          >
            <a
              v-if="m.url"
              :href="m.url"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs hover:bg-accent"
              :data-test="`${dataTest}-mitre`"
            >
              {{ [m.id, m.name].filter(Boolean).join(': ') }}
              <ExternalLink class="size-3" />
            </a>
            <span
              v-else
              class="inline-flex items-center rounded-full border px-2 py-0.5 text-xs text-muted-foreground"
              :data-test="`${dataTest}-mitre-plain`"
            >
              {{ [m.id, m.name].filter(Boolean).join(': ') }}
            </span>
          </template>
        </div>
      </div>
      <p
        v-if="f.tactics.length"
        class="text-xs text-muted-foreground"
        :data-test="`${dataTest}-tactics`"
      >
        <span class="font-medium">{{ t('Tactics') }}:</span> {{ f.tactics.join(', ') }}
      </p>
    </li>
  </ul>
</template>
