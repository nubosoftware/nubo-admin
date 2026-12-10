import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, reactive, ref, type EffectScope, type Ref } from 'vue'

const perms = new Set<string>()
const session = reactive({
  mainDomain: 'acme.com',
  isAuthenticated: true,
  orgs: [{ maindomain: 'acme.com', orgname: 'Acme' }, { maindomain: 'other.org', orgname: 'Other' }],
  checkPermission: (p: string, m: string) => perms.has(`${p}:${m}`),
})
vi.mock('@/stores/session', () => ({ useSessionStore: () => session }))
const listProfiles = vi.fn()
const listGroups = vi.fn()
vi.mock('@/api/profiles', () => ({ listProfiles: (...a: unknown[]) => listProfiles(...a) }))
vi.mock('@/api/groups', () => ({ listGroups: (...a: unknown[]) => listGroups(...a) }))

const listApps = vi.fn()
const listPlatforms = vi.fn()
vi.mock('@/api/apps', () => ({ listApps: (...a: unknown[]) => listApps(...a) }))
vi.mock('@/api/platforms', () => ({ listPlatforms: (...a: unknown[]) => listPlatforms(...a) }))

import { useEntitySearch as useEntitySearchRaw } from '@/composables/useEntitySearch'

// Each call runs in its own scope, stopped after the test, so no session watcher leaks into the next test.
const scopes: EffectScope[] = []
function useEntitySearch(q: Ref<string>) {
  const sc = effectScope()
  scopes.push(sc)
  return sc.run(() => useEntitySearchRaw(q))!
}

const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve() }

beforeEach(() => {
  vi.useFakeTimers()
  perms.clear()
  session.mainDomain = 'acme.com'
  session.isAuthenticated = true
  listProfiles.mockReset().mockResolvedValue({ status: 1, profiles: [{ email: 'a@b.c' }], totalItems: 1 })
  listGroups.mockReset().mockResolvedValue({ status: 1, groups: [{ groupName: 'Acme Team' }, { groupName: 'Zed', adDomain: 'ad.x' }] })
})
beforeEach(() => {
  listApps.mockReset().mockResolvedValue({ status: 1, apps: [{ appName: 'Chrome', packageName: 'com.android.chrome' }, { packageName: 'org.zed.app' }] })
  listPlatforms.mockReset().mockResolvedValue({ status: 1, platforms: [{ platID: 7, status: 'on', platform_ip: '10.0.0.7', params: { platname: 'Alpha' } }, { platID: 'p-9', status: 'on' }] })
})
afterEach(() => { vi.useRealTimers(); scopes.splice(0).forEach((sc) => sc.stop()) })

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
  it('filters apps by name or package with one cached fetch, gated by /apps r', async () => {
    const none = await run('chrome')
    expect(listApps).not.toHaveBeenCalled(); expect(none.r.apps.value).toEqual([])
    perms.add('/apps:r')
    const { query, r } = await run('chrome')
    expect(r.apps.value).toEqual([{ appName: 'Chrome', packageName: 'com.android.chrome' }])
    query.value = 'org.zed'; await nextTick(); vi.advanceTimersByTime(250); await flush()
    expect(r.apps.value).toEqual([{ packageName: 'org.zed.app' }])
    expect(listApps).toHaveBeenCalledOnce()
  })
  it('filters platforms by id, name or ip for site admins only', async () => {
    const none = await run('alpha')
    expect(listPlatforms).not.toHaveBeenCalled(); expect(none.r.platforms.value).toEqual([])
    perms.add('@/:rw')
    const { query, r } = await run('alpha')
    expect(r.platforms.value.map((p) => p.platID)).toEqual([7])
    query.value = '10.0.0'; await nextTick(); vi.advanceTimersByTime(250); await flush()
    expect(r.platforms.value.map((p) => p.platID)).toEqual([7])
    query.value = 'p-9'; await nextTick(); vi.advanceTimersByTime(250); await flush()
    expect(r.platforms.value.map((p) => p.platID)).toEqual(['p-9'])
    expect(listPlatforms).toHaveBeenCalledOnce()
  })
  it('a failing apps/platforms request is retried next time', async () => {
    perms.add('/apps:r'); perms.add('@/:rw')
    listApps.mockRejectedValueOnce(new Error('500')); listPlatforms.mockRejectedValueOnce(new Error('500'))
    const { query, r } = await run('chrome')
    expect(r.apps.value).toEqual([])
    query.value = 'alpha'; await nextTick(); vi.advanceTimersByTime(250); await flush()
    expect(listApps).toHaveBeenCalledTimes(2); expect(listPlatforms).toHaveBeenCalledTimes(2)
    expect(r.platforms.value.map((p) => p.platID)).toEqual([7])
  })
  it('an org switch drops the apps/platforms/groups caches and re-runs the search', async () => {
    perms.add('/apps:r'); perms.add('@/:rw'); perms.add('/groups:r')
    const { r } = await run('chrome')
    expect(r.apps.value).toHaveLength(1)
    listApps.mockResolvedValue({ status: 1, apps: [{ appName: 'Chrome Beta', packageName: 'com.chrome.beta' }] })
    session.mainDomain = 'other.org'
    await nextTick()
    expect(r.apps.value).toEqual([])
    vi.advanceTimersByTime(250); await flush()
    expect(listApps).toHaveBeenCalledTimes(2); expect(listPlatforms).toHaveBeenCalledTimes(2); expect(listGroups).toHaveBeenCalledTimes(2)
    expect(r.apps.value).toEqual([{ appName: 'Chrome Beta', packageName: 'com.chrome.beta' }])
  })
  it('logout clears the results and the caches', async () => {
    perms.add('/apps:r')
    const { query, r } = await run('chrome')
    expect(r.apps.value).toHaveLength(1)
    session.isAuthenticated = false
    await nextTick()
    expect(r.apps.value).toEqual([])
    session.isAuthenticated = true
    query.value = 'chro'; await nextTick(); vi.advanceTimersByTime(250); await flush()
    expect(listApps).toHaveBeenCalledTimes(2)
  })
})
