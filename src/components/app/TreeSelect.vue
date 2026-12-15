<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import { ChevronRight } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'

type Id = string | number
export interface TreeNode {
  id: Id
  label: string
  children?: TreeNode[]
}

/**
 * Checkbox tree with independent selection: checking a node selects only that node, never its children or parent.
 * Every node starts expanded (`defaultExpanded`). Keyboard (WAI-ARIA tree): one tab stop, Up/Down move, Right
 * expands or goes to the first child, Left collapses or goes to the parent, Home/End, Space toggles the check. The tab
 * stop follows a click or focus on a row's checkbox.
 */
const props = withDefaults(defineProps<{ nodes: TreeNode[]; defaultExpanded?: boolean; ariaLabel?: string; dataTest?: string }>(), {
  defaultExpanded: true,
  ariaLabel: undefined,
  dataTest: 'tree-select',
})
const model = defineModel<Id[]>({ default: () => [] })
const { t } = useI18n()

// Open state = `openByDefault` XOR "toggled", so nodes loaded later follow the last expand all / collapse all.
const openByDefault = ref(props.defaultExpanded)
const toggled = ref(new Set<Id>())
const isOpen = (id: Id) => openByDefault.value !== toggled.value.has(id)
function setOpen(id: Id, open: boolean) {
  if (isOpen(id) === open) return
  const s = new Set(toggled.value)
  if (s.has(id)) s.delete(id)
  else s.add(id)
  toggled.value = s
}
function all(open: boolean) {
  openByDefault.value = open
  toggled.value = new Set()
}

interface Row { node: TreeNode; level: number; parent: Id | null; hasChildren: boolean; pos: number; size: number }
const rows = computed(() => {
  const out: Row[] = []
  const walk = (list: TreeNode[], level: number, parent: Id | null) =>
    list.forEach((node, i) => {
      const hasChildren = !!node.children?.length
      out.push({ node, level, parent, hasChildren, pos: i + 1, size: list.length })
      if (hasChildren && isOpen(node.id)) walk(node.children!, level + 1, node.id)
    })
  walk(props.nodes, 1, null)
  return out
})

const checked = (id: Id) => model.value.includes(id)
const focusId = ref<Id | null>(null)
function toggleCheck(id: Id) {
  focusId.value = id
  model.value = checked(id) ? model.value.filter((x) => x !== id) : [...model.value, id]
}

const tree = useTemplateRef<HTMLElement>('tree')
const tabStop = computed(() => (rows.value.some((r) => r.node.id === focusId.value) ? focusId.value : rows.value[0]?.node.id ?? null))
async function focusRow(i: number) {
  const r = rows.value[Math.max(0, Math.min(rows.value.length - 1, i))]
  if (!r) return
  focusId.value = r.node.id
  await nextTick()
  const el = [...(tree.value?.querySelectorAll<HTMLElement>('[role="treeitem"]') ?? [])].find((e) => e.dataset.idx === String(rows.value.indexOf(r)))
  el?.focus()
}
function onKey(e: KeyboardEvent, i: number) {
  const r = rows.value[i]!
  switch (e.key) {
    case 'ArrowDown': return void focusRow(i + 1)
    case 'ArrowUp': return void focusRow(i - 1)
    case 'Home': return void focusRow(0)
    case 'End': return void focusRow(rows.value.length - 1)
    case 'ArrowRight':
      if (!r.hasChildren) return
      if (!isOpen(r.node.id)) return setOpen(r.node.id, true)
      return void focusRow(i + 1)
    case 'ArrowLeft':
      if (r.hasChildren && isOpen(r.node.id)) return setOpen(r.node.id, false)
      if (r.parent !== null) return void focusRow(rows.value.findIndex((x) => x.node.id === r.parent))
      return
    case ' ':
    case 'Enter':
      return toggleCheck(r.node.id)
    default:
      return
  }
}
function handle(e: KeyboardEvent, i: number) {
  if (['ArrowDown', 'ArrowUp', 'Home', 'End', 'ArrowRight', 'ArrowLeft', ' ', 'Enter'].includes(e.key)) e.preventDefault()
  onKey(e, i)
}
</script>

<template>
  <div class="space-y-2">
    <div class="flex gap-2">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        :data-test="`${dataTest}-expand-all`"
        @click="all(true)"
      >
        {{ t('Expand all') }}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        :data-test="`${dataTest}-collapse-all`"
        @click="all(false)"
      >
        {{ t('Collapse all') }}
      </Button>
    </div>
    <ul
      ref="tree"
      role="tree"
      aria-multiselectable="true"
      :aria-label="ariaLabel"
      class="space-y-0.5 text-sm"
      :data-test="dataTest"
    >
      <li
        v-for="(r, i) in rows"
        :key="String(r.node.id)"
        role="treeitem"
        :data-idx="i"
        :data-id="String(r.node.id)"
        :aria-level="r.level"
        :aria-setsize="r.size"
        :aria-posinset="r.pos"
        :aria-expanded="r.hasChildren ? isOpen(r.node.id) : undefined"
        :aria-checked="checked(r.node.id)"
        :tabindex="tabStop === r.node.id ? 0 : -1"
        class="focus-visible:ring-ring/50 hover:bg-accent/50 flex items-center gap-1.5 rounded-sm py-1 pe-2 outline-none focus-visible:ring-3"
        :style="{ paddingInlineStart: `${(r.level - 1) * 1.25 + 0.25}rem` }"
        :data-test="`${dataTest}-node`"
        @keydown="handle($event, i)"
        @focusin="focusId = r.node.id"
      >
        <button
          v-if="r.hasChildren"
          type="button"
          tabindex="-1"
          class="text-muted-foreground hover:text-foreground flex size-5 items-center justify-center rounded-sm"
          :aria-label="isOpen(r.node.id) ? t('Collapse') : t('Expand')"
          :data-test="`${dataTest}-expander`"
          @click="setOpen(r.node.id, !isOpen(r.node.id))"
        >
          <ChevronRight
            class="size-4 transition-transform rtl:rotate-180"
            :class="{ 'rotate-90 rtl:rotate-90': isOpen(r.node.id) }"
          />
        </button>
        <span
          v-else
          class="size-5 shrink-0"
        />
        <Checkbox
          tabindex="-1"
          :model-value="checked(r.node.id)"
          :aria-label="r.node.label"
          :data-test="`${dataTest}-check`"
          @update:model-value="toggleCheck(r.node.id)"
        />
        <span
          class="cursor-pointer truncate select-none"
          @click="toggleCheck(r.node.id)"
        >{{ r.node.label }}</span>
      </li>
    </ul>
  </div>
</template>
