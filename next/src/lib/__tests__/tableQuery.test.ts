import { describe, expect, it } from 'vitest'
import { fromTableState, sanitizeOpts, toServerQuery, toTableState } from '@/lib/tableQuery'

describe('table options (Vuetify shape)', () => {
  it('sanitizeOpts: unknown size → default, page ≥ 1, sort pairs limited to the sortable keys', () => {
    expect(sanitizeOpts(null, [10], 10)).toEqual({ page: 1, itemsPerPage: 10, sortBy: [], sortDesc: [] })
    expect(sanitizeOpts({ page: 3, itemsPerPage: 25, sortBy: ['a', 'x', 'b'], sortDesc: [true, true, false] }, [10, 25], 10, ['a', 'b']))
      .toEqual({ page: 3, itemsPerPage: 25, sortBy: ['a', 'b'], sortDesc: [true, false] })
    expect(sanitizeOpts({ page: 0, itemsPerPage: 7 }, [10], 10)).toEqual({ page: 1, itemsPerPage: 10, sortBy: [], sortDesc: [] })
    expect(sanitizeOpts({ sortBy: ['a', 'b'], sortDesc: [true, false] }, [10], 10, undefined, true)).toMatchObject({ sortBy: ['a'], sortDesc: [true] })
  })

  it('toTableState / fromTableState round-trip', () => {
    const o = { page: 2, itemsPerPage: 25, sortBy: ['a'], sortDesc: [true] }
    const s = toTableState(o, 'q')
    expect(s).toEqual({ pageIndex: 1, pageSize: 25, sorting: [{ id: 'a', desc: true }], globalFilter: 'q' })
    expect(fromTableState(s)).toEqual(o)
    expect(toServerQuery(s)).toEqual({ offset: 25, limit: 25, sortBy: ['a'], sortDesc: [true], search: 'q' })
  })
})
