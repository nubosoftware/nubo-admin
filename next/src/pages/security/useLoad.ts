import { ref, shallowRef, type Ref, type ShallowRef } from 'vue'
import type { StatusReply } from '@/api/util'

export interface Loaded<T> {
  /** Last successful reply (status 1). */
  data: ShallowRef<T | null>
  /** True only while the latest GET succeeded: Save buttons depend on it (load safety). */
  loaded: Ref<boolean>
  /** True when the latest GET failed (non-1 status or a thrown error). */
  failed: Ref<boolean>
  /** The thrown error of the latest GET (HTTP 403 → permission EmptyState). */
  error: ShallowRef<unknown>
  load: () => Promise<void>
}

/** One GET of the Security page; a stale reply (an older request answering after a newer one) is ignored. */
export function useLoad<T extends StatusReply>(fetch: () => Promise<T>): Loaded<T> {
  const data = shallowRef(null) as ShallowRef<T | null>
  const loaded = ref(false)
  const failed = ref(false)
  const error = shallowRef<unknown>(null)
  let seq = 0
  async function load() {
    const my = ++seq
    try {
      const d = await fetch()
      if (my !== seq) return
      error.value = null
      if (Number(d?.status) === 1) {
        data.value = d
        loaded.value = true
        failed.value = false
      } else {
        loaded.value = false
        failed.value = true
      }
    } catch (e) {
      if (my !== seq) return
      error.value = e
      loaded.value = false
      failed.value = true
    }
  }
  return { data, loaded, failed, error, load }
}
