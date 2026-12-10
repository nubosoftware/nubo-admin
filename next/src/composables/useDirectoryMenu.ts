import { ref, watch } from 'vue'
import { api } from '@/api/client'
import { useSessionStore } from '@/stores/session'

interface EntraMenuResponse {
  status: number
  showActiveDirectory?: boolean
}

/** Whether to show "Active Directory" (null = unknown). Fetched once per organization. */
export function useDirectoryMenu() {
  const session = useSessionStore()
  const show = ref<boolean | null>(null)
  let fetchedFor: string | null = null

  async function refresh() {
    if (!session.isAuthenticated) {
      fetchedFor = null
      show.value = null
    }
    if (!session.isAuthenticated || !session.isEnterprise || !session.checkPermission('/', 'rw')) return
    const key = session.mainDomain
    if (fetchedFor === key) return
    fetchedFor = key
    try {
      const res = await api.get<EntraMenuResponse>('api/entra?view=menu')
      if (fetchedFor !== key) return
      show.value = res && res.status == 1 ? !!res.showActiveDirectory : null
    } catch {
      if (fetchedFor !== key) return
      show.value = null
    }
  }

  watch(
    () => [session.isAuthenticated, session.mainDomain, session.edition, session.permissions],
    () => void refresh(),
    { immediate: true, deep: true },
  )
  return show
}
