import axios from 'axios'
import { getCurrentScope, onScopeDispose, ref, toValue, type Ref } from 'vue'

export interface PollingOptions {
  intervalMs: number
  /** Run the first call right away (default true); otherwise after one interval. */
  immediate?: boolean
  /** While true the loop keeps ticking but `fn` is not called. */
  paused?: Ref<boolean>
  /** Cap of the error backoff (default 30 s). */
  maxBackoffMs?: number
  /** Called with every error thrown by `fn` (network or not). If it throws, the error is ignored and the loop goes on. */
  onError?: (e: unknown) => void
}

/** Request failed without any reply (offline, refused, timeout), as opposed to an HTTP error status. */
export function isNetworkError(e: unknown): boolean {
  return axios.isAxiosError(e) && (!e.response || e.code === 'ERR_NETWORK')
}

/** The server answered 403 (the admin's role may not read this): polling again will not help. */
export function isForbidden(e: unknown): boolean {
  return axios.isAxiosError(e) && e.response?.status === 403
}

/**
 * One polling loop: calls never overlap, a re-`start()` replaces the loop, network errors back off (x2 up to
 * `maxBackoffMs`) and keep polling (other errors keep the interval), a restart waits for an in-flight call, success resets the delay, and the loop stops with the owning scope.
 */
export function usePolling(fn: () => Promise<void>, opts: PollingOptions) {
  const running = ref(false)
  const maxBackoff = opts.maxBackoffMs ?? 30_000
  let timer: ReturnType<typeof setTimeout> | undefined
  let gen = 0
  let inFlight: Promise<unknown> | null = null

  function schedule(my: number, delay: number, failures: number) {
    timer = setTimeout(() => tick(my, failures), delay)
  }

  async function tick(my: number, failures: number) {
    if (my !== gen) return
    // A call from a replaced loop may still be running: never overlap it.
    while (inFlight) {
      await inFlight.catch(() => undefined)
      if (my !== gen) return
    }
    let next = failures
    if (!toValue(opts.paused)) {
      const call = (async () => fn())()
      inFlight = call
      try {
        await call
        next = 0
      } catch (e) {
        next = isNetworkError(e) ? failures + 1 : 0
        try {
          opts.onError?.(e)
        } catch {
          /* a throwing onError must not kill the loop */
        }
      } finally {
        if (inFlight === call) inFlight = null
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
