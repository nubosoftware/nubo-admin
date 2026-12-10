import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'

const perms = new Set<string>()
const session = {
  orgs: [{ maindomain: 'acme.com', orgname: 'Acme' }, { maindomain: 'other.org', orgname: 'Other' }],
  checkPermission: (p: string, m: string) => perms.has(`${p}:${m}`),
}
vi.mock('@/stores/session', () => ({ useSessionStore: () => session }))
const listProfiles = vi.fn()
const listGroups = vi.fn()
vi.mock('@/api/profiles', () => ({ listProfiles: (...a: unknown[]) => listProfiles(...a) }))
vi.mock('@/api/groups', () => ({ listGroups: (...a: unknown[]) => listGroups(...a) }))

import { useEntitySearch } from '@/composables/useEntitySearch'

const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve() }

beforeEach(() => {
  vi.useFakeTimers()
  perms.clear()
  listProfiles.mockReset().mockResolvedValue({ status: 1, profiles: [{ email: 'a@b.c' }], totalItems: 1 })
  listGroups.mockReset().mockResolvedValue({ status: 1, groups: [{ groupName: 'Acme Team' }, { groupName: 'Zed', adDomain: 'ad.x' }] })
})
afterEach(() => vi.useRealTimers())

async function run(q: string) {
  const query = ref('')
  const r = useEntitySearch(query)
  query.value = q
  await nextTick(); vi.advanceTimersByTime(250); await flush()
  return { query, r }
}

describe('useEntitySearch', () => {
  it('makes no request below 2 chars', async () => {
    perms.add('/profiles:r'); perms.add('/groups:r'); perms.add('@/:w')
    const { r } = await run('a')
    expect(listProfiles).not.toHaveBeenCalled()
    expect(listGroups).not.toHaveBeenCalled()
    expect(r.orgs.value).toEqual([])
  })
  it('gates each source by permission', async () => {
    const { r } = await run('ac')
    expect(listProfiles).not.toHaveBeenCalled()
    expect(listGroups).not.toHaveBeenCalled()
    expect(r.profiles.value).toEqual([]); expect(r.groups.value).toEqual([]); expect(r.orgs.value).toEqual([])
  })
  it('searches profiles once per debounced query', async () => {
    perms.add('/profiles:r')
    const query = ref('')
    const r = useEntitySearch(query)
    query.value = 'ab'; await nextTick(); vi.advanceTimersByTime(100)
    query.value = 'abc'; await nextTick(); vi.advanceTimersByTime(249)
    expect(listProfiles).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1); await flush()
    expect(listProfiles).toHaveBeenCalledOnce()
    expect(listProfiles).toHaveBeenCalledWith({ offset: 0, limit: 8, sortBy: [], sortDesc: [], search: 'abc' })
    expect(r.profiles.value).toEqual([{ email: 'a@b.c' }])
    expect(r.loading.value).toBe(false)
  })
  it('filters groups client-side with one cached fetch', async () => {
    perms.add('/groups:r')
    const { query, r } = await run('acme')
    expect(r.groups.value).toEqual([{ groupName: 'Acme Team' }])
    query.value = 'zed'; await nextTick(); vi.advanceTimersByTime(250); await flush()
    expect(r.groups.value).toEqual([{ groupName: 'Zed', adDomain: 'ad.x' }])
    expect(listGroups).toHaveBeenCalledOnce()
  })
  it('filters session orgs for site admins', async () => {
    perms.add('@/:w')
    const { r } = await run('oth')
    expect(r.orgs.value).toEqual([{ maindomain: 'other.org', orgname: 'Other' }])
  })
  it('clears results when the query shrinks below 2', async () => {
    perms.add('@/:w')
    const { query, r } = await run('oth')
    query.value = 'o'; await nextTick(); await flush()
    expect(r.orgs.value).toEqual([])
  })
  it('a failing profiles request keeps the groups cache', async () => {
    perms.add('/profiles:r'); perms.add('/groups:r')
    listProfiles.mockRejectedValue(new Error('500'))
    const { query, r } = await run('acme')
    expect(r.groups.value).toEqual([{ groupName: 'Acme Team' }])
    expect(r.loading.value).toBe(false)
    query.value = 'zed'; await nextTick(); vi.advanceTimersByTime(250); await flush()
    expect(r.groups.value).toEqual([{ groupName: 'Zed', adDomain: 'ad.x' }])
    expect(listGroups).toHaveBeenCalledOnce()
  })
  it('a failing groups request is retried next time', async () => {
    perms.add('/groups:r')
    listGroups.mockRejectedValueOnce(new Error('500'))
    const { query, r } = await run('acme')
    expect(r.groups.value).toEqual([])
    query.value = 'zed'; await nextTick(); vi.advanceTimersByTime(250); await flush()
    expect(listGroups).toHaveBeenCalledTimes(2)
    expect(r.groups.value).toEqual([{ groupName: 'Zed', adDomain: 'ad.x' }])
  })
})
