import { ref, watch, type Ref } from 'vue'

/**
 * Persists the listed fields of a page's state to localStorage["page_data_<name>"]
 * (same key/format as the old app's savePageData/loadPageData), merged over `defaults` on read.
 */
export function usePageState<T extends object>(
  name: string,
  defaults: T,
  fields: (keyof T)[],
  sanitize?: (v: T) => T,
): Ref<T> {
  const key = `page_data_${name}`
  let merged: T = { ...defaults }
  try {
    const raw = localStorage.getItem(key)
    if (raw) {
      const stored = JSON.parse(raw)
      if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
        for (const f of fields) if (f in stored) merged[f] = stored[f as string]
      }
    }
  } catch {
    merged = { ...defaults }
  }
  if (sanitize) merged = sanitize(merged)
  const state = ref(merged) as Ref<T>
  watch(
    state,
    (v) => {
      const out: Partial<T> = {}
      for (const f of fields) out[f] = v[f]
      try {
        localStorage.setItem(key, JSON.stringify(out))
      } catch {
        /* storage unavailable */
      }
    },
    { deep: true, flush: 'sync' },
  )
  return state
}
