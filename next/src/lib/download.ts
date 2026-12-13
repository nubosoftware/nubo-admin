/** What `api.getBlob` returns: the body and the response headers (AxiosHeaders or a plain object). */
export interface BlobResponse {
  blob: Blob
  headers: { get?: (name: string) => unknown } | Record<string, unknown>
}

/** Bodies up to this size are checked for a JSON error reply (`{status, message}`) whatever their content-type. */
const SMALL = 4096

function header(headers: BlobResponse['headers'], name: string): string {
  const h = headers as Record<string, unknown> & { get?: (n: string) => unknown }
  const v = typeof h.get === 'function' ? h.get(name) : Object.entries(h).find(([k]) => k.toLowerCase() === name)?.[1]
  return v === undefined || v === null ? '' : String(v)
}

/**
 * The file name of a Content-Disposition header (`filename*=UTF-8''…` wins over `filename=`; `\"` / `\\` unescaped in a
 * quoted name), path parts dropped; `.` / `..` → null.
 */
export function filenameFromDisposition(cd?: string | null): string | null {
  if (!cd) return null
  let name: string | null = null
  const star = /filename\*\s*=\s*([^']*)'[^']*'([^;]+)/i.exec(cd)
  if (star) {
    try {
      name = decodeURIComponent(star[2]!.trim().replace(/^"|"$/g, ''))
    } catch {
      name = null
    }
  }
  if (!name) {
    const plain = /filename\s*=\s*("((?:[^"\\]|\\.)*)"|[^;]+)/i.exec(cd)
    if (plain) name = plain[2] !== undefined ? plain[2].replace(/\\(.)/g, '$1') : plain[1]!.trim()
  }
  name = name?.split(/[/\\]/).pop()?.trim() || null
  return name === '.' || name === '..' ? null : name
}

/**
 * A server error reply inside a blob, or null when the body is a file. Only an object with a `status` other than 1/"1"
 * counts (a real JSON file without `status` downloads), for `application/json` and for small bodies of any type.
 */
async function jsonError(blob: Blob, contentType: string): Promise<Error | null> {
  const isJson = /application\/json/i.test(contentType)
  if (!isJson && blob.size > SMALL) return null
  let body: unknown
  try {
    body = JSON.parse(await blob.text())
  } catch {
    return null
  }
  const obj = body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : null
  if (!obj || !('status' in obj) || obj.status === 1 || obj.status === '1') return null
  const msg = obj.message
  return new Error(typeof msg === 'string' && msg ? msg : 'Error')
}

/**
 * Save a downloaded blob as a file: the name from Content-Disposition, else `fallbackName`. A JSON error reply
 * (`{status}` not 1, as `application/json` or a small body of any type) throws with its `message` ("Error" without one)
 * and saves nothing. Returns the file name used.
 */
export async function downloadBlob(resp: BlobResponse, fallbackName: string): Promise<string> {
  const err = await jsonError(resp.blob, header(resp.headers, 'content-type'))
  if (err) throw err
  const name = filenameFromDisposition(header(resp.headers, 'content-disposition')) ?? fallbackName
  saveBlob(resp.blob, name)
  return name
}

/**
 * Browser download of a blob as `name`: a temporary anchor in the document is clicked and removed; the object URL is
 * revoked a second later (revoking right after click() can cancel the download in some browsers).
 */
export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  try {
    a.click()
  } finally {
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
