import { api } from './client'
import { enc, type StatusReply } from './util'

// Core syslog handler (`syslog/httpHandler.js`, all `@/ r`, site-wide), inv §7B / §7C.

export interface LogRow {
  ID?: number
  Time: string
  LogLevel?: number
  ServerName?: string
  ComponentType: string
  Message: string
}

/** Profile activity tab. `s` = start time, unix seconds. */
export const getLogs = (params: { u: string; mtype: string; limit: number; s: number }) =>
  api.get<StatusReply & { logs?: LogRow[] }>('api/logs', { params })

/** The syslog handler hangs on DB errors (server follow-up): the client gives up after this (ruling §7.8-5/16). */
export const SYSLOG_TIMEOUT_MS = 60_000

export interface SyslogQuery {
  /** Start, unix seconds (the old page: now − 5 days, no end). */
  s: number
  offset: number
  limit: number
  /** Column names, multi-sort. */
  sortBy: string[]
  sortDesc: boolean[]
  search?: string
  /** `LogLevel <= level` (3 Error, 4 Warning, 6 Info, 7 Debug). */
  level?: number | string
  comp?: string
  serverName?: string
}

/** JSON body (arrays as JSON arrays; `sortDesc` trimmed/padded to `sortBy`). A timeout rejects with
 * `code: 'ECONNABORTED'` (it does not open the global network-error dialog). */
export const querySyslog = (q: SyslogQuery) =>
  api.post<StatusReply & { logs?: LogRow[]; count?: number }>(
    'api/logs',
    { ...q, sortDesc: q.sortBy.map((_, i) => !!q.sortDesc[i]) },
    { timeout: SYSLOG_TIMEOUT_MS },
  )

/** Filter values seen in the last 5 days. */
export const getLogFilters = () =>
  api.get<StatusReply & { ComponentType?: { ComponentType: string }[]; ServerName?: { ServerName: string }[] }>(
    'api/logs/getFilters',
  )

export interface LogFile {
  path: string
  size: number
  sizeStr: string
  lastModified: string
}

/** Status 2 = log download disabled on this server. */
export const listLogFiles = () => api.get<StatusReply & { files?: LogFile[] }>('api/logs/files')

/** Download with `responseType: 'blob'` through `downloadBlob` (errors are HTTP 200 JSON). */
export const logFileUrl = (path: string): string => `api/logs/files/${enc(path)}`

/** A log file as a blob, for `downloadBlob`. An HTTP error carries the parsed JSON body (see `api.getBlob`). */
export const downloadLogFile = (path: string) => api.getBlob(logFileUrl(path))
