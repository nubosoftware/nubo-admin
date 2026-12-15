<script setup lang="ts" generic="T">
import { computed, ref, watch, type Ref } from 'vue'
import {
  FlexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useVueTable,
  type ColumnDef,
  type SortingState,
  type Updater,
} from '@tanstack/vue-table'
import { ArrowDown, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { TableState } from '@/lib/tableQuery'

const props = withDefaults(
  defineProps<{
    columns: ColumnDef<T, any>[] // eslint-disable-line @typescript-eslint/no-explicit-any
    data: T[]
    mode: 'client' | 'server'
    total?: number
    loading?: boolean
    pageSizeOptions?: number[]
    rowKey: (row: T) => string
    selectable?: boolean | ((row: T) => boolean)
    selectAll?: boolean
    expandable?: boolean
    groupBy?: (row: T) => string
    emptyText?: string
    /** Show first/last page buttons in the pager (`<dataTest>-first` / `-last`), as the old `show-first-last-page`. */
    firstLast?: boolean
    dataTest: string
  }>(),
  { pageSizeOptions: () => [10, 25, 50, 100], selectAll: true, total: undefined, groupBy: undefined, emptyText: undefined },
)
const emit = defineEmits<{ 'row-click': [row: T] }>()
const state = defineModel<TableState>('state')
const selected = defineModel<string[]>('selected', { default: () => [] })
const { t } = useI18n()

const local: Ref<TableState> = ref({
  pageIndex: 0,
  pageSize: props.pageSizeOptions[0] ?? 10,
  sorting: [],
  globalFilter: '',
  ...state.value,
})
watch(state, (v) => { if (v) local.value = { ...v } })
function setState(patch: Partial<TableState>) {
  local.value = { ...local.value, ...patch }
  state.value = local.value
}

const server = computed(() => props.mode === 'server')
const resolve = <V,>(u: Updater<V>, old: V): V => (typeof u === 'function' ? (u as (o: V) => V)(old) : u)

const table = useVueTable<T>({
  get data() { return props.data },
  get columns() { return props.columns },
  getRowId: (row) => props.rowKey(row),
  // the first click sorts ascending on every column, as the old admin's tables (TanStack's default sorts number
  // columns descending first); a column may still set its own sortDescFirst
  sortDescFirst: false,
  get manualPagination() { return server.value },
  get manualSorting() { return server.value },
  get manualFiltering() { return server.value },
  get rowCount() { return server.value ? props.total ?? 0 : undefined },
  autoResetPageIndex: false,
  getCoreRowModel: getCoreRowModel(),
  getSortedRowModel: getSortedRowModel(),
  getFilteredRowModel: getFilteredRowModel(),
  getPaginationRowModel: getPaginationRowModel(),
  state: {
    get sorting() { return local.value.sorting as SortingState },
    get globalFilter() { return local.value.globalFilter },
    get pagination() { return { pageIndex: local.value.pageIndex, pageSize: local.value.pageSize } },
  },
  onSortingChange: (u) => setState({ sorting: resolve(u, local.value.sorting as SortingState), pageIndex: 0 }),
  onGlobalFilterChange: (u) => setState({ globalFilter: resolve(u, local.value.globalFilter), pageIndex: 0 }),
  onPaginationChange: (u) => {
    const p = resolve(u, { pageIndex: local.value.pageIndex, pageSize: local.value.pageSize })
    setState({ pageIndex: p.pageIndex, pageSize: p.pageSize })
  },
})

const rows = computed(() => table.getRowModel().rows)
const totalRows = computed(() => (server.value ? props.total ?? 0 : table.getFilteredRowModel().rows.length))
const colCount = computed(() => table.getVisibleLeafColumns().length + (props.selectable ? 1 : 0) + (props.expandable ? 1 : 0))

// Selection
const canSelect = (row: T) => (typeof props.selectable === 'function' ? props.selectable(row) : !!props.selectable)
const selectableKeys = computed(() => rows.value.filter((r) => canSelect(r.original)).map((r) => r.id))
const allState = computed<boolean | 'indeterminate'>(() => {
  const keys = selectableKeys.value
  const n = keys.filter((k) => selected.value.includes(k)).length
  return n === 0 ? false : n === keys.length ? true : 'indeterminate'
})
function toggleRow(id: string, on: boolean | 'indeterminate') {
  selected.value = on === true ? [...selected.value.filter((k) => k !== id), id] : selected.value.filter((k) => k !== id)
}
function toggleAll(on: boolean | 'indeterminate') {
  const keys = selectableKeys.value
  const rest = selected.value.filter((k) => !keys.includes(k))
  selected.value = on === true ? [...rest, ...keys] : rest
}

// Expansion and grouping
const expandedIds = ref<string[]>([])
const toggleExpand = (id: string) => {
  expandedIds.value = expandedIds.value.includes(id) ? expandedIds.value.filter((k) => k !== id) : [...expandedIds.value, id]
}
const collapsedGroups = ref<string[]>([])
const toggleGroup = (g: string) => {
  collapsedGroups.value = collapsedGroups.value.includes(g) ? collapsedGroups.value.filter((k) => k !== g) : [...collapsedGroups.value, g]
}

type Row = (typeof rows.value)[number]
type Entry = { kind: 'group'; group: string; key: string } | { kind: 'row'; row: Row }
const entries = computed<Entry[]>(() => {
  if (!props.groupBy) return rows.value.map((row) => ({ kind: 'row', row }))
  const order: string[] = []
  const byGroup = new Map<string, Row[]>()
  for (const row of rows.value) {
    const g = props.groupBy(row.original)
    if (!byGroup.has(g)) { byGroup.set(g, []); order.push(g) }
    byGroup.get(g)!.push(row)
  }
  return order.flatMap((g) => [
    { kind: 'group', group: g, key: `g:${g}` } as Entry,
    ...(collapsedGroups.value.includes(g) ? [] : byGroup.get(g)!.map((row) => ({ kind: 'row', row }) as Entry)),
  ])
})

// Pager
const from = computed(() => (totalRows.value === 0 ? 0 : local.value.pageIndex * local.value.pageSize + 1))
const to = computed(() => Math.min(totalRows.value, (local.value.pageIndex + 1) * local.value.pageSize))
const pageCount = computed(() => Math.max(1, Math.ceil(totalRows.value / local.value.pageSize)))
const sortDir = (id: string) => local.value.sorting.find((s) => s.id === id)?.desc

// Client mode: when rows shrink (approve/remove the last rows of the last page) step back to the new last page instead
// of showing an empty page ("11-10 of 10"). Only on shrink, so a restored page survives the initial empty data.
watch(pageCount, (n, old) => {
  if (!server.value && n < old && local.value.pageIndex >= n) setState({ pageIndex: n - 1 })
})
</script>

<template>
  <div
    class="space-y-3"
    :data-test="dataTest"
  >
    <slot name="toolbar" />
    <div class="overflow-hidden rounded-lg border bg-card">
      <Table>
        <TableHeader class="bg-muted/50">
          <TableRow
            v-for="hg in table.getHeaderGroups()"
            :key="hg.id"
          >
            <TableHead
              v-if="expandable"
              class="w-8"
            />
            <TableHead
              v-if="selectable"
              class="w-8"
            >
              <Checkbox
                v-if="selectAll"
                :data-test="`${dataTest}-select-all`"
                :aria-label="t('Select all')"
                :model-value="allState"
                @update:model-value="toggleAll"
              />
            </TableHead>
            <TableHead
              v-for="h in hg.headers"
              :key="h.id"
            >
              <button
                v-if="h.column.getCanSort()"
                type="button"
                class="inline-flex items-center gap-1 font-medium hover:text-foreground"
                :data-test="`${dataTest}-sort-${h.column.id}`"
                @click="h.column.getToggleSortingHandler()?.($event)"
              >
                <FlexRender
                  :render="h.column.columnDef.header"
                  :props="h.getContext()"
                />
                <ArrowUp
                  v-if="sortDir(h.column.id) === false"
                  class="size-3.5"
                />
                <ArrowDown
                  v-else-if="sortDir(h.column.id) === true"
                  class="size-3.5"
                />
              </button>
              <FlexRender
                v-else-if="!h.isPlaceholder"
                :render="h.column.columnDef.header"
                :props="h.getContext()"
              />
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <template v-if="loading">
            <TableRow
              v-for="i in 5"
              :key="`sk${i}`"
            >
              <TableCell :colspan="colCount">
                <Skeleton class="h-5 w-full" />
              </TableCell>
            </TableRow>
          </template>
          <TableRow v-else-if="entries.length === 0">
            <TableCell
              :colspan="colCount"
              class="py-10 text-center text-muted-foreground"
              :data-test="`${dataTest}-empty`"
            >
              {{ emptyText ?? t('No results') }}
            </TableCell>
          </TableRow>
          <template
            v-for="e in entries"
            v-else
            :key="e.kind === 'group' ? e.key : e.row.id"
          >
            <TableRow
              v-if="e.kind === 'group'"
              class="cursor-pointer bg-muted/30 font-medium"
              :data-test="`${dataTest}-group`"
              @click="toggleGroup(e.group)"
            >
              <TableCell :colspan="colCount">
                <ChevronDown
                  class="me-1 inline size-4 transition-transform"
                  :class="collapsedGroups.includes(e.group) ? '-rotate-90' : ''"
                />{{ e.group }}
              </TableCell>
            </TableRow>
            <template v-else>
              <TableRow
                class="cursor-pointer hover:bg-muted/50"
                :data-test="`${dataTest}-row`"
                @click="emit('row-click', e.row.original)"
              >
                <TableCell
                  v-if="expandable"
                  class="w-8"
                  @click.stop
                >
                  <Button
                    variant="ghost"
                    size="icon"
                    class="size-6"
                    :aria-label="t('Expand row')"
                    :data-test="`${dataTest}-expand`"
                    @click="toggleExpand(e.row.id)"
                  >
                    <ChevronRight
                      class="size-4 transition-transform"
                      :class="expandedIds.includes(e.row.id) ? 'rotate-90' : ''"
                    />
                  </Button>
                </TableCell>
                <TableCell
                  v-if="selectable"
                  class="w-8"
                  @click.stop
                >
                  <Checkbox
                    :data-test="`${dataTest}-select`"
                    :aria-label="t('Select row')"
                    :disabled="!canSelect(e.row.original)"
                    :model-value="selected.includes(e.row.id)"
                    @update:model-value="(v) => toggleRow(e.row.id, v)"
                  />
                </TableCell>
                <TableCell
                  v-for="cell in e.row.getVisibleCells()"
                  :key="cell.id"
                >
                  <slot
                    :name="`cell-${cell.column.id}`"
                    :row="e.row.original"
                    :value="cell.getValue()"
                  >
                    <FlexRender
                      :render="cell.column.columnDef.cell"
                      :props="cell.getContext()"
                    />
                  </slot>
                </TableCell>
              </TableRow>
              <TableRow v-if="expandable && expandedIds.includes(e.row.id)">
                <TableCell
                  :colspan="colCount"
                  class="bg-muted/20"
                >
                  <slot
                    name="expanded"
                    :row="e.row.original"
                  />
                </TableCell>
              </TableRow>
            </template>
          </template>
        </TableBody>
      </Table>
      <div
        class="flex flex-wrap items-center justify-end gap-3 border-t px-3 py-2 text-sm text-muted-foreground"
        :data-test="`${dataTest}-pager`"
      >
        <span>{{ t('Rows per page') }}</span>
        <Select
          :model-value="String(local.pageSize)"
          @update:model-value="(v) => setState({ pageSize: Number(v), pageIndex: 0 })"
        >
          <SelectTrigger
            class="h-8 w-20"
            :data-test="`${dataTest}-page-size`"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem
              v-for="o in pageSizeOptions"
              :key="o"
              :value="String(o)"
            >
              {{ o }}
            </SelectItem>
          </SelectContent>
        </Select>
        <span>{{ t('table-range', { from, to, total: totalRows }) }}</span>
        <Button
          v-if="firstLast"
          variant="outline"
          size="icon"
          class="size-8"
          :aria-label="t('First page')"
          :data-test="`${dataTest}-first`"
          :disabled="local.pageIndex <= 0"
          @click="setState({ pageIndex: 0 })"
        >
          <ChevronsLeft class="size-4" />
        </Button>
        <Button
          variant="outline"
          size="icon"
          class="size-8"
          :aria-label="t('Previous page')"
          :data-test="`${dataTest}-prev`"
          :disabled="local.pageIndex <= 0"
          @click="setState({ pageIndex: local.pageIndex - 1 })"
        >
          <ChevronLeft class="size-4" />
        </Button>
        <Button
          variant="outline"
          size="icon"
          class="size-8"
          :aria-label="t('Next page')"
          :data-test="`${dataTest}-next`"
          :disabled="local.pageIndex + 1 >= pageCount"
          @click="setState({ pageIndex: local.pageIndex + 1 })"
        >
          <ChevronRight class="size-4" />
        </Button>
        <Button
          v-if="firstLast"
          variant="outline"
          size="icon"
          class="size-8"
          :aria-label="t('Last page')"
          :data-test="`${dataTest}-last`"
          :disabled="local.pageIndex + 1 >= pageCount"
          @click="setState({ pageIndex: pageCount - 1 })"
        >
          <ChevronsRight class="size-4" />
        </Button>
      </div>
    </div>
  </div>
</template>
