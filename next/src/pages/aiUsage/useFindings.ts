import { computed, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { keepPreviousData, useQuery } from '@tanstack/vue-query'
import { toast } from 'vue-sonner'
import { errText, httpStatus } from '@/lib/httpError'
import type { TableState } from '@/lib/tableQuery'
import { usePageContext } from '@/composables/usePageContext'
import { useSessionStore } from '@/stores/session'
import {
  CUSTOM_PRESET,
  FILTER_KEY,
  OPTS_KEY,
  activeFilters,
  findingsQuery,
  fromTableState,
  rangeBounds,
  toTableState,
  type AiPageData,
  type FiltersOf,
  type FindingTab,
  type QueryOf,
} from './state'

const TOAST = { duration: 2000 }

export interface FindingsReply<R> {
  rows: R[]
  count: number
}

/**
 * The shared mechanics of a findings tab (inv §3A–3D): one vue-query per state change (query key = options, filters,
 * range; ruling 3.8-4/9), range bounds computed at fetch time, page → 1 on any filter change, a restored page past the
 * end clamped, errors as an in-tab line + one toast (plugin 403/404 go to the PluginGate), and the tab's chat context.
 */
export function useFindings<K extends FindingTab, R extends { id: string | number }>(opts: {
  tab: K
  ps: Ref<AiPageData>
  fetch: (q: QueryOf[K]) => Promise<FindingsReply<R>>
  /** i18n key of the load error ("Could not load …"). */
  errorKey: string
  /** Non-sensitive row fields for the chat context. */
  sample: (r: R) => Record<string, unknown>
}) {
  const { t } = useI18n()
  const session = useSessionStore()
  const { tab, ps } = opts
  const optsKey = OPTS_KEY[tab]
  const filterKey = FILTER_KEY[tab]

  const patch = (p: Partial<AiPageData>) => {
    ps.value = { ...ps.value, ...p }
  }

  const key = computed(() => {
    const v = ps.value
    return [
      'aiUsage',
      tab,
      session.mainDomain,
      v[optsKey],
      v[filterKey],
      v.selectedDateRange,
      v.selectedDateRange === CUSTOM_PRESET ? [v.fromDate, v.toDate] : null,
    ]
  })

  const query = useQuery({
    queryKey: key,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<FindingsReply<R>> => {
      const q = findingsQuery(tab, ps.value)
      if (!q) return { rows: [], count: 0 }
      return opts.fetch(q)
    },
  })

  const gateError = computed(() => {
    const s = httpStatus(query.error.value)
    return s === 403 || s === 404 ? query.error.value : undefined
  })
  const errorText = computed(() => {
    const e = query.error.value
    if (!e || gateError.value) return ''
    return errText(e, t(opts.errorKey))
  })
  let lastResult = 0
  watch(
    () => query.errorUpdatedAt.value,
    (at) => {
      if (at <= lastResult) return
      lastResult = at
      if (errorText.value) toast.error(errorText.value, TOAST)
    },
  )

  const rows = computed<R[]>(() => query.data.value?.rows ?? [])
  const total = computed(() => query.data.value?.count ?? 0)

  watch(
    () => (query.data.value && !query.isPlaceholderData.value ? total.value : undefined),
    (n) => {
      if (n === undefined) return
      const o = ps.value[optsKey]
      const last = Math.max(1, Math.ceil(n / o.itemsPerPage))
      if (o.page > last) patch({ [optsKey]: { ...o, page: last } })
    },
  )

  const filters = computed(() => ps.value[filterKey] as FiltersOf[K])
  function setFilter<F extends keyof FiltersOf[K]>(k: F, v: FiltersOf[K][F]) {
    if (filters.value[k] === v) return
    // Filter and page in one update: one fetch (ruling 3.8-4).
    patch({ [filterKey]: { ...filters.value, [k]: v }, [optsKey]: { ...ps.value[optsKey], page: 1 } })
  }

  const state = computed(() => toTableState(ps.value[optsKey]))
  function onState(s: TableState | undefined) {
    if (s) patch({ [optsKey]: fromTableState(s) })
  }

  usePageContext(tab, () => {
    const b = rangeBounds(ps.value)
    return {
      tab,
      dateRange: { preset: ps.value.selectedDateRange, from: b?.from.toISOString() ?? null, to: b?.to.toISOString() ?? null },
      filters: activeFilters(filters.value),
      items: { kind: tab, total: total.value, sample: rows.value.slice(0, 20).map(opts.sample) },
      ...(errorText.value ? { error: errorText.value } : {}),
    }
  })

  return { query, rows, total, errorText, gateError, filters, setFilter, state, onState }
}
