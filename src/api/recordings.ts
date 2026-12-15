import { api } from './client'
import { apiUrl } from './chatbot'
import { arrayParams } from './params'
import { enc, type StatusReply } from './util'
import type { ServerQuery } from '@/lib/tableQuery'

// Recordings settings reuse the Org endpoint: `getOrg` / `saveOrg` in ./orgs (inv §4.2).

export interface RecordingProfile {
  email: string
  firstname?: string
  lastname?: string
}

export async function listRecordingProfiles(): Promise<StatusReply & { results: RecordingProfile[] }> {
  const d = await api.get<StatusReply & { results?: RecordingProfile[] }>('api/recordings/profiles')
  return { ...d, results: d.results ?? [] }
}

export const removeRecordingProfiles = (emails: string[]) =>
  api.del<StatusReply>('api/recordings/profiles', { data: { emails } })

export const addRecordingProfiles = (emails: string[]) => api.put<StatusReply>('api/recordings/profiles', { emails })

export interface RecordingRow {
  session_id: string
  start_time: string
  end_time?: string
  active_seconds?: number
  file_name?: string
  session_history?: {
    email?: string
    device_id?: string
    devicename?: string
    platform?: string
    gateway?: string
    user?: { firstname?: string; lastname?: string }
  }
  [k: string]: unknown
}

export interface RecordingsQuery extends ServerQuery {
  /** YYYY-MM-DD (exclusive bound server-side). */
  from: string
  /** YYYY-MM-DD (inclusive: server uses `< to + 1 day`). */
  to: string
}

/** `GET api/recordings`; `sortBy[]`/`sortDesc[]` arrays, dotted sort keys (`session_history.email`) as the old page. */
export async function listRecordings(q: RecordingsQuery): Promise<StatusReply & { results: RecordingRow[]; count: number }> {
  const d = await api.get<StatusReply & { results?: RecordingRow[]; count?: number }>('api/recordings', {
    params: q,
    paramsSerializer: { serialize: arrayParams },
  })
  return { ...d, results: d.results ?? [], count: d.count ?? 0 }
}

const rec = (sessionId: string, startTime: string) => `api/recordings/${enc(sessionId)}/${enc(startTime)}`

/** `POST api/recordings/<session>/<start>`: status 1 ready, 2 + `notifToken` converting. `startTime` is the raw ISO string. */
export const prepareRecording = (sessionId: string, startTime: string) =>
  api.post<StatusReply & { notifToken?: string }>(rec(sessionId, startTime))

/** Download as mp4 blob (`?download=Y`). */
export async function downloadRecording(sessionId: string, startTime: string): Promise<Blob> {
  return api.get<Blob>(rec(sessionId, startTime), { params: { download: 'Y' }, responseType: 'blob' })
}

export interface RecordingVideoUrl {
  /** Playable by `<video>` as is: no header or query token (the API base is already applied). */
  url: string
  /** ms epoch; the link stops working after this (~1 h). */
  expiresAt: number
}

/** A path from the origin root gets the API client's base (the dev-only VITE_API_BASE, else `/`); http(s) URLs pass. */
function playable(url: string): string {
  if (/^https?:\/\//i.test(url)) return url
  return apiUrl(url.replace(/^\/+/, ''))
}

/**
 * `GET api/recordings/<session>/<start>?videoUrl=Y` (Authorization header, as every API call): a short-lived,
 * read-only link to this one recording for the player. A `<video>` element cannot send headers, so the admin token
 * never goes in the URL. Resolves null when the server refuses (status != 1 or no url).
 */
export async function getRecordingVideoUrl(sessionId: string, startTime: string): Promise<RecordingVideoUrl | null> {
  const d = await api.get<StatusReply & { url?: unknown; expiresAt?: unknown }>(rec(sessionId, startTime), { params: { videoUrl: 'Y' } })
  if (Number(d.status) !== 1 || typeof d.url !== 'string' || !d.url) return null
  return { url: playable(d.url), expiresAt: Number(d.expiresAt) || 0 }
}
