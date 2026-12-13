import { afterEach, describe, expect, it, vi } from 'vitest'
import { SseIdleTimeout, parseSseFrame, readSse, type SseFrame } from '@/lib/sse'

const enc = new TextEncoder()

/** A Response whose body yields the given chunks (strings or raw bytes) one per read, optionally with delays. */
function streamOf(chunks: (string | Uint8Array)[], opts: { delayMs?: number; hang?: boolean } = {}) {
  let i = 0
  let cancelled = false
  const body = new ReadableStream<Uint8Array>({
    async pull(ctrl) {
      if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs))
      if (cancelled) return
      if (i < chunks.length) {
        const c = chunks[i++]!
        ctrl.enqueue(typeof c === 'string' ? enc.encode(c) : c)
      } else if (opts.hang) {
        await new Promise(() => {})
      } else ctrl.close()
    },
    cancel() {
      cancelled = true
    },
  })
  return new Response(body)
}

const collect = async (res: Response, o: Partial<Parameters<typeof readSse>[1]> = {}) => {
  const frames: SseFrame[] = []
  await readSse(res, { onFrame: (f) => frames.push(f), ...o })
  return frames
}

afterEach(() => vi.useRealTimers())

describe('parseSseFrame', () => {
  it('parses event, id, and JSON data', () => {
    expect(parseSseFrame('event: text\nid: 7\ndata: {"a":1}')).toEqual({ event: 'text', id: '7', data: { a: 1 }, raw: '{"a":1}' })
  })
  it('joins multi-line data with \\n and keeps non-JSON data as a string', () => {
    expect(parseSseFrame('data: hello\ndata: world')).toEqual({ event: 'message', data: 'hello\nworld', raw: 'hello\nworld' })
  })
  it('ignores comments and returns null for a frame without data', () => {
    expect(parseSseFrame(': heartbeat')).toBeNull()
    expect(parseSseFrame('event: ping')).toBeNull()
  })
  it('strips exactly one space after the colon', () => {
    expect(parseSseFrame('data:  x')?.raw).toBe(' x')
    expect(parseSseFrame('data:x')?.raw).toBe('x')
  })
})

describe('readSse', () => {
  it('reads frames split anywhere, including mid-JSON and mid-separator', async () => {
    const all = 'data: {"type":"text","text":"Hel"}\n\ndata: {"type":"text","text":"lo"}\n\ndata: {"type":"done"}\n\n'
    for (const size of [1, 3, 7, 13]) {
      const chunks: string[] = []
      for (let i = 0; i < all.length; i += size) chunks.push(all.slice(i, i + size))
      const frames = await collect(streamOf(chunks))
      expect(frames.map((f) => f.data)).toEqual([{ type: 'text', text: 'Hel' }, { type: 'text', text: 'lo' }, { type: 'done' }])
    }
  })
  it('handles CRLF line endings and several frames in one chunk', async () => {
    const frames = await collect(streamOf(['data: {"n":1}\r\n\r\ndata: {"n":2}\r\n\r\ndata: {"n":', '3}\r\n\r\n']))
    expect(frames.map((f) => f.data)).toEqual([{ n: 1 }, { n: 2 }, { n: 3 }])
  })
  it('handles a CRLF split between two reads', async () => {
    const frames = await collect(streamOf(['data: {"n":1}\r', '\n\r', '\ndata: {"n":2}\r\n\r\n']))
    expect(frames.map((f) => f.data)).toEqual([{ n: 1 }, { n: 2 }])
  })
  it('decodes a multi-byte character split across reads', async () => {
    const bytes = enc.encode('data: {"t":"שלום"}\n\n')
    const frames = await collect(streamOf([bytes.slice(0, 13), bytes.slice(13)]))
    expect(frames[0]!.data).toEqual({ t: 'שלום' })
  })
  it('delivers a last frame that has no trailing blank line', async () => {
    const frames = await collect(streamOf(['data: {"n":1}\n\ndata: {"n":2}']))
    expect(frames.map((f) => f.data)).toEqual([{ n: 1 }, { n: 2 }])
  })
  it('skips comment-only frames (heartbeats) but they still reset the idle timer', async () => {
    vi.useFakeTimers()
    const frames: SseFrame[] = []
    const res = streamOf([': hb\n\n', ': hb\n\n', 'data: {"ok":1}\n\n'], { delayMs: 40 })
    const p = readSse(res, { onFrame: (f) => frames.push(f), idleTimeoutMs: 50 })
    await vi.advanceTimersByTimeAsync(200)
    await p
    expect(frames.map((f) => f.data)).toEqual([{ ok: 1 }])
  })
  it('rejects with SseIdleTimeout when nothing arrives for idleTimeoutMs', async () => {
    vi.useFakeTimers()
    const res = streamOf(['data: {"n":1}\n\n'], { hang: true })
    const frames: SseFrame[] = []
    const p = readSse(res, { onFrame: (f) => frames.push(f), idleTimeoutMs: 1000 })
    const check = expect(p).rejects.toBeInstanceOf(SseIdleTimeout)
    await vi.advanceTimersByTimeAsync(999)
    expect(frames).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(2)
    await check
  })
  it('resets the idle timer on every frame (no absolute cap)', async () => {
    vi.useFakeTimers()
    const chunks = Array.from({ length: 10 }, (_, i) => `data: {"n":${i}}\n\n`)
    const frames: SseFrame[] = []
    const p = readSse(streamOf(chunks, { delayMs: 800 }), { onFrame: (f) => frames.push(f), idleTimeoutMs: 1000 })
    await vi.advanceTimersByTimeAsync(10_000)
    await p
    expect(frames).toHaveLength(10)
  })
  it('defaults the idle timeout to 60 s', async () => {
    vi.useFakeTimers()
    const p = readSse(streamOf([], { hang: true }), { onFrame: () => {} })
    const check = expect(p).rejects.toBeInstanceOf(SseIdleTimeout)
    await vi.advanceTimersByTimeAsync(59_999)
    let settled = false
    p.catch(() => (settled = true))
    await Promise.resolve()
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(2)
    await check
  })
  it('stops quietly when the signal aborts, and cancels the body', async () => {
    const ctrl = new AbortController()
    const frames: SseFrame[] = []
    const res = streamOf(['data: {"n":1}\n\n'], { hang: true })
    const p = readSse(res, { onFrame: (f) => { frames.push(f); ctrl.abort() }, signal: ctrl.signal })
    await expect(p).rejects.toMatchObject({ name: 'AbortError' })
    expect(frames).toHaveLength(1)
  })
  it('rejects immediately with an AbortError when the signal is already aborted', async () => {
    const ctrl = new AbortController()
    ctrl.abort()
    await expect(readSse(streamOf(['data: 1\n\n']), { onFrame: () => {}, signal: ctrl.signal })).rejects.toMatchObject({ name: 'AbortError' })
  })
  it('an exception in onFrame rejects and cancels the reader', async () => {
    const res = streamOf(['data: 1\n\n', 'data: 2\n\n'], { hang: true })
    await expect(readSse(res, { onFrame: () => { throw new Error('bad') } })).rejects.toThrow('bad')
  })
  it('rejects when the response has no body', async () => {
    await expect(readSse(new Response(null), { onFrame: () => {} })).rejects.toThrow(/body/)
  })
})
