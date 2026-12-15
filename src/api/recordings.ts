import { api } from './client'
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

/**
 * Video source for the player. A `<video>` element cannot send the Authorization header, so the admin token goes in
 * the query (kept per ruling §4.7-1). Relative to the origin root, like every API URL.
 */
export const recordingVideoUrl = (sessionId: string, startTime: string, adminLoginToken: string) =>
  `/${rec(sessionId, startTime)}?adminLoginToken=${encodeURIComponent(adminLoginToken)}`
