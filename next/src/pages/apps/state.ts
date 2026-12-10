export interface AppsOpts {
  page: number
  itemsPerPage: number
  sortBy: string[]
  sortDesc: boolean[]
}
export const APP_SIZES = [10, 25, 50, 100]

export interface AppsPageState {
  options: AppsOpts
  searchApps: string
  rebuildImage: boolean
}

export const defaultAppsState = (): AppsPageState => ({
  options: { page: 1, itemsPerPage: 10, sortBy: [], sortDesc: [] },
  searchApps: '',
  rebuildImage: true,
})

/** Legacy `page_data_Apps` shapes (page size 20 / -1, wrong types) become valid values. */
export function sanitizeAppsState(s: AppsPageState): AppsPageState {
  const d = defaultAppsState()
  const o = (s.options ?? {}) as Partial<AppsOpts>
  const sizeOk = APP_SIZES.includes(o.itemsPerPage as number)
  const sortBy = Array.isArray(o.sortBy) ? o.sortBy.filter((x) => typeof x === 'string') : []
  return {
    options: {
      page: sizeOk && Number.isInteger(o.page) && (o.page as number) >= 1 ? (o.page as number) : 1,
      itemsPerPage: sizeOk ? (o.itemsPerPage as number) : d.options.itemsPerPage,
      sortBy,
      sortDesc: sortBy.map((_, i) => !!(Array.isArray(o.sortDesc) && o.sortDesc[i])),
    },
    searchApps: typeof s.searchApps === 'string' ? s.searchApps : '',
    rebuildImage: typeof s.rebuildImage === 'boolean' ? s.rebuildImage : true,
  }
}
