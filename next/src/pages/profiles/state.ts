import type { TableState } from '@/lib/tableQuery'

/** Same shape the old Vuetify page persisted (`options`, `approvalOptions`, `onlineOptions`). */
export interface Opts {
  page: number
  itemsPerPage: number
  sortBy: string[]
  sortDesc: boolean[]
}

export const LIST_SIZES = [10, 25, 50, 100, 1000]
export const CLIENT_SIZES = [10, 25, 50, 100]

export const defaultOpts = (): Opts => ({ page: 1, itemsPerPage: 10, sortBy: [], sortDesc: [] })

/** Legacy values (itemsPerPage 5 / -1, page < 1, missing arrays) become valid. */
export function sanitizeOpts(o: Partial<Opts> | null | undefined, sizes: number[]): Opts {
  const d = defaultOpts()
  if (!o || typeof o !== 'object') return d
  const sortBy = Array.isArray(o.sortBy) ? o.sortBy.filter((s) => typeof s === 'string') : []
  const sizeOk = sizes.includes(o.itemsPerPage as number)
  return {
    // A page number saved under an unsupported page size (old default 5) means nothing at size 10.
    page: sizeOk && Number.isInteger(o.page) && (o.page as number) >= 1 ? (o.page as number) : 1,
    itemsPerPage: sizeOk ? (o.itemsPerPage as number) : 10,
    sortBy,
    sortDesc: sortBy.map((_, i) => !!(Array.isArray(o.sortDesc) && o.sortDesc[i])),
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
