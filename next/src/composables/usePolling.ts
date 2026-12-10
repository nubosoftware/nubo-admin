import { getCurrentScope, onScopeDispose, ref, toValue, type Ref } from 'vue'

export interface PollingOptions {
  intervalMs: number
  /** Run the first call right away (default true); otherwise after one interval. */
  immediate?: boolean
  /** While true the loop keeps ticking but `fn` is not called. */
  paused?: Ref<boolean>
  /** Cap of the error backoff (default 30 s). */
  maxBackoffMs?: number
}

/**
 * One polling loop: calls never overlap, a re-`start()` replaces the loop, errors back off (x2 up to
 * `maxBackoffMs`) and keep polling, success resets the delay, and the loop stops with the owning scope.
 */
export function usePolling(fn: () => Promise<void>, opts: PollingOptions) {
  const running = ref(false)
  const maxBackoff = opts.maxBackoffMs ?? 30_000
  let timer: ReturnType<typeof setTimeout> | undefined
  let gen = 0

  function schedule(my: number, delay: number, failures: number) {
    timer = setTimeout(() => tick(my, failures), delay)
  }

  async function tick(my: number, failures: number) {
    if (my !== gen) return
    let next = failures
    if (!toValue(opts.paused)) {
      try {
        await fn()
        next = 0
      } catch {
        next = failures + 1
      }
    }
    if (my !== gen) return
    const delay = next === 0 ? opts.intervalMs : Math.min(opts.intervalMs * 2 ** next, maxBackoff)
    schedule(my, delay, next)
  }

  function stop() {
    gen++
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
    running.value = false
  }

  function start() {
    stop()
    const my = gen
    running.value = true
    schedule(my, opts.immediate === false ? opts.intervalMs : 0, 0)
  }

  if (getCurrentScope()) onScopeDispose(stop)
  return { start, stop, running }
}
