import { api } from './client'
import { enc, type StatusReply } from './util'

// Core `generateReports.js` (`/reports r`), inv §6.2. Unknown code → status 0 "Invalid reportID".

/** `YYYY-MM-DD` (server: `> from` exclusive, `< to + 1 day`). */
export interface ReportRange {
  from: string
  to: string
}

export interface ReportReply extends StatusReply {
  headers?: string[]
  values?: (string | number | null)[][]
  headersSize?: number
}

/** `from`/`to` are sent only for the reports with a date range. */
export const getReport = (code: string, range?: ReportRange) =>
  api.get<ReportReply>(`api/reports/${enc(code)}`, range ? { params: { from: range.from, to: range.to } } : undefined)
