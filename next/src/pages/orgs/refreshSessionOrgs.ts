import { listOrgs } from '@/api/orgs'
import { useSessionStore } from '@/stores/session'

/** Refresh the shell's org switcher after create/update/delete (inv §8.5/§9.5). Site admins only. */
export async function refreshSessionOrgs(): Promise<void> {
  const session = useSessionStore()
  if (!session.checkPermission('@/', 'w')) return
  try {
    const r = await listOrgs()
    if (String(r.status) === '1' && r.orgs) {
      session.setOrgs(r.orgs)
      session.commit()
    }
  } catch {
    /* switcher refresh is best effort */
  }
}
