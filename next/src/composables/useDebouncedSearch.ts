import { onScopeDispose, watch, type Ref } from 'vue'

/** Calls onChange(q) `ms` after the last change of `source`, only for length 0 or >= minLength. */
export function useDebouncedSearch(
  source: Ref<string>,
  onChange: (q: string) => void,
  { ms = 300, minLength = 2 }: { ms?: number; minLength?: number } = {},
) {
  let timer: ReturnType<typeof setTimeout> | undefined
  watch(source, (q) => {
    clearTimeout(timer)
    if (q.length !== 0 && q.length < minLength) return
    timer = setTimeout(() => onChange(q), ms)
  })
  onScopeDispose(() => clearTimeout(timer))
}
