import { beforeEach, describe, expect, it } from 'vitest'
import { usePageState } from '@/composables/usePageState'

beforeEach(() => localStorage.clear())
const defaults = { pageSize: 10, search: '', other: 1 }

describe('usePageState', () => {
  it('returns defaults when nothing stored', () => {
    expect(usePageState('p', defaults, ['pageSize', 'search']).value).toEqual(defaults)
  })
  it('round-trips only listed fields under page_data_<name>', async () => {
    const s = usePageState('p', defaults, ['pageSize', 'search'])
    s.value = { ...s.value, pageSize: 25, other: 9 }
    await Promise.resolve()
    expect(JSON.parse(localStorage.getItem('page_data_p')!)).toEqual({ pageSize: 25, search: '' })
    expect(usePageState('p', defaults, ['pageSize', 'search']).value).toEqual({ pageSize: 25, search: '', other: 1 })
  })
  it('reads the legacy savePageData format', () => {
    localStorage.setItem('page_data_legacy', JSON.stringify({ search: 'bob' }))
    expect(usePageState('legacy', defaults, ['pageSize', 'search']).value).toEqual({ pageSize: 10, search: 'bob', other: 1 })
  })
  it('ignores corrupt JSON', () => {
    localStorage.setItem('page_data_bad', '{nope')
    expect(usePageState('bad', defaults, ['pageSize']).value).toEqual(defaults)
  })
  it('sanitizes', () => {
    localStorage.setItem('page_data_s', JSON.stringify({ pageSize: 99999 }))
    const v = usePageState('s', defaults, ['pageSize'], (x) => ({ ...x, pageSize: Math.min(x.pageSize, 100) }))
    expect(v.value.pageSize).toBe(100)
  })
})
