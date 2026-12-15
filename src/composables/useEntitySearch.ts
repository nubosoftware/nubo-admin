import { onScopeDispose, ref, watch, type Ref } from 'vue'
import { listProfiles, type ProfileRow } from '@/api/profiles'
import { listGroups, type GroupRef } from '@/api/groups'
import { listApps, type AppRow } from '@/api/apps'
import { listPlatforms, type PlatformRow } from '@/api/platforms'
import { useSessionStore } from '@/stores/session'

type OrgRef = { maindomain: string; orgname?: string }

const DEBOUNCE_MS = 250
const MIN_LENGTH = 2
const PROFILE_LIMIT = 8

/** Entity search for the command palette: profiles (server), groups (cached list, client filter), orgs (session). */
export function useEntitySearch(query: Ref<string>) {
  const session = useSessionStore()
  const profiles = ref<ProfileRow[]>([])
  const groups = ref<GroupRef[]>([])
  const orgs = ref<OrgRef[]>([])
  const apps = ref<AppRow[]>([])
  const platforms = ref<PlatformRow[]>([])
  const loading = ref(false)

  let timer: ReturnType<typeof setTimeout> | undefined
  let seq = 0
  let groupsCache: Promise<GroupRef[]> | undefined
  let appsCache: Promise<AppRow[]> | undefined
  let platformsCache: Promise<PlatformRow[]> | undefined

  const clear = () => {
    profiles.value = []
    groups.value = []
    orgs.value = []
    apps.value = []
    platforms.value = []
    loading.value = false
  }

  async function search(q: string) {
    const my = ++seq
    const needle = q.toLowerCase()
    orgs.value = session.checkPermission('@/', 'w')
      ? (session.orgs as OrgRef[]).filter((o) => `${o.orgname ?? ''} ${o.maindomain}`.toLowerCase().includes(needle))
      : []
    const tasks: Promise<void>[] = []
    if (session.checkPermission('/profiles', 'r')) {
      tasks.push(
        listProfiles({ offset: 0, limit: PROFILE_LIMIT, sortBy: [], sortDesc: [], search: q })
          .then((d) => {
            if (my === seq) profiles.value = d.profiles
          })
          .catch(() => {
            /* palette just shows what it has; the groups cache is unaffected */
          }),
      )
    } else profiles.value = []
    if (session.checkPermission('/groups', 'r')) {
      groupsCache ??= listGroups().then((d) => d.groups ?? [])
      const cache = groupsCache
      tasks.push(
        cache
          .then((all) => {
            if (my === seq) groups.value = all.filter((g) => g.groupName.toLowerCase().includes(needle))
          })
          .catch(() => {
            if (groupsCache === cache) groupsCache = undefined // retry the groups fetch next time
          }),
      )
    } else groups.value = []
    if (session.checkPermission('/apps', 'r')) {
      appsCache ??= listApps().then((d) => d.apps ?? [])
      const cache = appsCache
      tasks.push(
        cache
          .then((all) => {
            if (my === seq) {
              apps.value = all.filter((a) => `${a.appName ?? ''} ${a.packageName}`.toLowerCase().includes(needle))
            }
          })
          .catch(() => {
            if (appsCache === cache) appsCache = undefined
          }),
      )
    } else apps.value = []
    if (session.checkPermission('@/', 'rw')) {
      platformsCache ??= listPlatforms().then((d) => d.platforms ?? [])
      const cache = platformsCache
      tasks.push(
        cache
          .then((all) => {
            if (my === seq) {
              platforms.value = all.filter((p) =>
                `${p.platID} ${p.params?.platname ?? ''} ${p.platform_ip ?? ''}`.toLowerCase().includes(needle),
              )
            }
          })
          .catch(() => {
            if (platformsCache === cache) platformsCache = undefined
          }),
      )
    } else platforms.value = []
    if (!tasks.length) return
    loading.value = true
    try {
      await Promise.all(tasks)
    } finally {
      if (my === seq) loading.value = false
    }
  }

  watch(query, (q) => {
    clearTimeout(timer)
    if (q.length < MIN_LENGTH) {
      seq++
      clear()
      return
    }
    timer = setTimeout(() => void search(q), DEBOUNCE_MS)
  })
  // An org switch (or logout, which clears mainDomain) must not show the previous org's apps/platforms/groups.
  watch(
    () => [session.mainDomain, session.isAuthenticated] as const,
    () => {
      groupsCache = appsCache = platformsCache = undefined
      clearTimeout(timer)
      seq++
      clear()
      if (query.value.length >= MIN_LENGTH) timer = setTimeout(() => void search(query.value), DEBOUNCE_MS)
    },
  )
  onScopeDispose(() => clearTimeout(timer))

  return { profiles, groups, orgs, apps, platforms, loading }
}
