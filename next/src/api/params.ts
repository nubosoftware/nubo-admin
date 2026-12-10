/**
 * Query-string serializer matching the old admin's axios 0.24 default: arrays become `key[]=a&key[]=b`
 * (brackets stay literal, spaces become `+`), null/undefined are dropped. Needed by the GET calls that send
 * `sortBy`/`sortDesc` (Telephony `api/devices`, Recordings `api/recordings`).
 */
const encode = (v: string): string =>
  encodeURIComponent(v)
    .replace(/%3A/gi, ':')
    .replace(/%24/g, '$')
    .replace(/%2C/gi, ',')
    .replace(/%20/g, '+')
    .replace(/%5B/gi, '[')
    .replace(/%5D/gi, ']')

export function arrayParams(params: Record<string, unknown>): string {
  const parts: string[] = []
  for (const [key, val] of Object.entries(params)) {
    if (val === null || val === undefined) continue
    const items = Array.isArray(val) ? val : [val]
    const k = Array.isArray(val) ? `${key}[]` : key
    for (const item of items) {
      if (item === null || item === undefined) continue
      parts.push(`${encode(k)}=${encode(item instanceof Date ? item.toISOString() : String(item))}`)
    }
  }
  return parts.join('&')
}
