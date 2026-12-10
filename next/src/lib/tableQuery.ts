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
