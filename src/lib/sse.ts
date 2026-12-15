/**
 * A buffered Server-Sent-Events reader for `fetch` responses (chat stream, inv §4.7-9/10).
 *
 * - Bytes are decoded as a stream (a UTF-8 character split across reads is kept) and lines are buffered across reads,
 *   so a frame split anywhere (mid-JSON, mid-`\r\n`) is delivered whole; `\n`, `\r\n` and `\r` end lines.
 * - A frame ends at a blank line (and at the end of the stream). `data:` lines are joined with `\n`; the result is
 *   parsed as JSON when it parses, else kept as a string. Comment lines (`: heartbeat`) are skipped.
 * - The idle timer (default 60 s) restarts on every chunk received (frames, heartbeats, comments); when it fires the
 *   reader is cancelled and the promise rejects with `SseIdleTimeout`. There is no absolute cap.
 * - `signal` aborts: the reader is cancelled and the promise rejects with an `AbortError` DOMException.
 * - An exception thrown by `onFrame` cancels the reader and rejects with that exception.
 */
export interface SseFrame {
  /** `event:` field, `message` when absent. */
  event: string
  /** Parsed JSON of the joined `data:` lines, or the raw string when it is not JSON. */
  data: unknown
  /** The joined `data:` lines as received. */
  raw: string
  id?: string
}

export interface ReadSseOptions {
  onFrame: (frame: SseFrame) => void
  idleTimeoutMs?: number
  signal?: AbortSignal
}

export class SseIdleTimeout extends Error {
  readonly timeoutMs: number
  constructor(timeoutMs: number) {
    super(`No data received for ${Math.round(timeoutMs / 1000)} s`)
    this.name = 'SseIdleTimeout'
    this.timeoutMs = timeoutMs
  }
}

/** One frame's text (lines without the blank terminator) → a frame, or null when it carries no `data:` line. */
export function parseSseFrame(text: string): SseFrame | null {
  let event = 'message'
  let id: string | undefined
  const data: string[] = []
  for (const line of text.split(/\r\n|\r|\n/)) {
    if (!line || line.startsWith(':')) continue
    const i = line.indexOf(':')
    const field = i < 0 ? line : line.slice(0, i)
    let value = i < 0 ? '' : line.slice(i + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    if (field === 'data') data.push(value)
    else if (field === 'event') event = value || 'message'
    else if (field === 'id') id = value
  }
  if (!data.length) return null
  const raw = data.join('\n')
  let parsed: unknown = raw
  try {
    parsed = JSON.parse(raw)
  } catch {
    /* not JSON: keep the string */
  }
  return id === undefined ? { event, data: parsed, raw } : { event, id, data: parsed, raw }
}

const abortError = () => new DOMException('The operation was aborted.', 'AbortError')

export async function readSse(response: Response, opts: ReadSseOptions): Promise<void> {
  const { onFrame, idleTimeoutMs = 60_000, signal } = opts
  if (signal?.aborted) throw abortError()
  if (!response.body) throw new Error('SSE response has no body')

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let lines: string[] = []
  let timer: ReturnType<typeof setTimeout> | undefined
  let stop: ((e: unknown) => void) | undefined
  // Rejects when the idle timer fires or the signal aborts; raced against every read.
  const stopped = new Promise<never>((_, reject) => (stop = reject))
  stopped.catch(() => {})
  const arm = () => {
    clearTimeout(timer)
    timer = setTimeout(() => stop!(new SseIdleTimeout(idleTimeoutMs)), idleTimeoutMs)
  }
  const onAbort = () => stop!(abortError())
  signal?.addEventListener('abort', onAbort)

  const flushFrame = () => {
    if (!lines.length) return
    const frame = parseSseFrame(lines.join('\n'))
    lines = []
    if (frame) onFrame(frame)
  }
  /** Consume complete lines from the buffer. A trailing `\r` stays buffered: its `\n` may come in the next read. */
  const drain = (final: boolean) => {
    for (;;) {
      const m = /\r\n|\r|\n/.exec(buffer)
      if (!m) break
      if (m[0] === '\r' && m.index === buffer.length - 1 && !final) break
      const line = buffer.slice(0, m.index)
      buffer = buffer.slice(m.index + m[0].length)
      if (line === '') flushFrame()
      else lines.push(line)
    }
    if (final) {
      if (buffer) lines.push(buffer)
      buffer = ''
      flushFrame()
    }
  }

  try {
    arm()
    for (;;) {
      const { done, value } = await Promise.race([reader.read(), stopped])
      if (done) {
        buffer += decoder.decode()
        drain(true)
        return
      }
      arm()
      buffer += decoder.decode(value, { stream: true })
      drain(false)
    }
  } catch (e) {
    reader.cancel().catch(() => {})
    throw e
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
    try {
      reader.releaseLock()
    } catch {
      /* a pending read keeps the lock until cancel settles */
    }
  }
}
