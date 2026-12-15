export interface TableState {
  pageIndex: number
  pageSize: number
  sorting: { id: string; desc: boolean }[]
  globalFilter: string
}

export interface ServerQuery {
  offset: number
  limit: number
  sortBy: string[]
  sortDesc: boolean[]
  search: string
}

/** Body shape of `POST api/profiles` (parity inventory §2.2). */
export function toServerQuery(state: TableState): ServerQuery {
  return {
    offset: state.pageIndex * state.pageSize,
    limit: state.pageSize,
    sortBy: state.sorting.map((s) => s.id),
    sortDesc: state.sorting.map((s) => s.desc),
    search: state.globalFilter,
  }
}

// ---- saved table options (Vuetify shape, as the old pages persisted them) -------------------------------------------

export interface Opts {
  page: number
  itemsPerPage: number
  sortBy: string[]
  sortDesc: boolean[]
}

const strArr = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

/**
 * Sanitise saved options: unknown sizes → `size`, page ≥ 1, sort pairs limited to `sortable` (all when omitted);
 * `single` keeps only the first sort pair.
 */
export function sanitizeOpts(o: unknown, sizes: number[], size: number, sortable?: string[], single = false): Opts {
  const v = o && typeof o === 'object' && !Array.isArray(o) ? (o as Partial<Opts>) : {}
  const sizeOk = sizes.includes(v.itemsPerPage as number)
  const desc = Array.isArray(v.sortDesc) ? v.sortDesc : []
  let pairs = strArr(v.sortBy)
    .map((s, i) => [s, !!desc[i]] as const)
    .filter(([s]) => !sortable || sortable.includes(s))
  if (single) pairs = pairs.slice(0, 1)
  return {
    page: sizeOk && Number.isInteger(v.page) && (v.page as number) >= 1 ? (v.page as number) : 1,
    itemsPerPage: sizeOk ? (v.itemsPerPage as number) : size,
    sortBy: pairs.map(([s]) => s),
    sortDesc: pairs.map(([, d]) => d),
  }
}

export const toTableState = (o: Opts, search = ''): TableState => ({
  pageIndex: o.page - 1,
  pageSize: o.itemsPerPage,
  sorting: o.sortBy.map((id, i) => ({ id, desc: !!o.sortDesc[i] })),
  globalFilter: search,
})

export const fromTableState = (s: TableState): Opts => ({
  page: s.pageIndex + 1,
  itemsPerPage: s.pageSize,
  sortBy: s.sorting.map((x) => x.id),
  sortDesc: s.sorting.map((x) => x.desc),
})
