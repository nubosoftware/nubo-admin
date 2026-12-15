/**
 * An LRU of object URLs (SessionView frames, inv §2.8-4..7): `set` turns a Blob into an object URL and keeps it; when
 * the cache is full the least recently used entry is evicted and its URL revoked. `get` counts as a use. `clear()`
 * revokes everything (call it on unmount). No token ever goes into a URL: the blob is fetched with the auth header.
 */
export interface BlobCache {
  get(key: string): string | undefined
  has(key: string): boolean
  set(key: string, blob: Blob): string
  delete(key: string): void
  clear(): void
  readonly size: number
}

export function createBlobCache(capacity = 30): BlobCache {
  if (!(capacity >= 1)) throw new RangeError('blob cache capacity must be at least 1')
  // Map keeps insertion order: the first key is the least recently used.
  const urls = new Map<string, string>()

  const remove = (key: string) => {
    const url = urls.get(key)
    if (url === undefined) return
    urls.delete(key)
    URL.revokeObjectURL(url)
  }

  return {
    get(key) {
      const url = urls.get(key)
      if (url !== undefined) {
        urls.delete(key)
        urls.set(key, url)
      }
      return url
    },
    has: (key) => urls.has(key),
    set(key, blob) {
      remove(key)
      const url = URL.createObjectURL(blob)
      urls.set(key, url)
      while (urls.size > capacity) remove(urls.keys().next().value as string)
      return url
    },
    delete: remove,
    clear() {
      for (const url of urls.values()) URL.revokeObjectURL(url)
      urls.clear()
    },
    get size() {
      return urls.size
    },
  }
}
