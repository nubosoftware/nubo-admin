import type { Component } from 'vue'
import { BookOpen, CalendarCheck, ClipboardList, IdCard, LayoutGrid, UserCheck, UserX, Users } from 'lucide-vue-next'

/** The reports of the old page (hard-coded there too, inv §6.2); the server knows them by code. */
export interface ReportDef {
  code: string
  labelKey: string
  icon: Component
  /** `from`/`to` sent and the Time Period control shown. */
  hasDateRange: boolean
  /** Bar chart of column 1 by column 0. */
  hasChart: boolean
}

export const REPORTS: readonly ReportDef[] = [
  { code: '8', labelKey: 'Blocked/Disabled Logins', icon: UserX, hasDateRange: true, hasChart: false },
  { code: '3', labelKey: 'Active users', icon: UserCheck, hasDateRange: false, hasChart: false },
  { code: '1', labelKey: 'App list by user', icon: LayoutGrid, hasDateRange: false, hasChart: false },
  { code: '2', labelKey: 'Number of users per platform', icon: Users, hasDateRange: false, hasChart: false },
  { code: '4', labelKey: 'App usage by user', icon: BookOpen, hasDateRange: false, hasChart: false },
  { code: '5', labelKey: 'Session Report', icon: ClipboardList, hasDateRange: true, hasChart: false },
  { code: '6', labelKey: 'Daily Active Sessions', icon: CalendarCheck, hasDateRange: true, hasChart: true },
  { code: '7', labelKey: 'Daily Active Users', icon: IdCard, hasDateRange: true, hasChart: true },
]

export const findReport = (code: string): ReportDef | undefined => REPORTS.find((r) => r.code === code)

/** Server column headers (English, `generateReports.js`) → locale keys. */
export const REPORT_HEADER_KEYS: Readonly<Record<string, string>> = {
  'Event Time': 'report-col-event-time',
  Email: 'report-col-email',
  Title: 'report-col-title',
  Description: 'report-col-description',
  'Device Name': 'report-col-device-name',
  IMEI: 'report-col-imei',
  'Insert Time': 'report-col-insert-time',
  'Package Name': 'report-col-package-name',
  'App Name': 'report-col-app-name',
  'Version Name': 'report-col-version-name',
  'Version Code': 'report-col-version-code',
  Platform: 'report-col-platform',
  'Connected Users': 'report-col-connected-users',
  User: 'report-col-user',
  Day: 'report-col-day',
  Count: 'report-col-count',
  Seconds: 'report-col-seconds',
  'Device ID': 'report-col-device-id',
  'Start Time': 'report-col-start-time',
  'End Time': 'report-col-end-time',
  Gateway: 'report-col-gateway',
  'Session Duration': 'report-col-session-duration',
  'Active Seconds': 'report-col-active-seconds',
  Date: 'report-col-date',
  Sessions: 'report-col-sessions',
  Users: 'report-col-users',
}

/** Locale key of a known server header, else `undefined`. */
export const headerKey = (header: string): string | undefined =>
  Object.prototype.hasOwnProperty.call(REPORT_HEADER_KEYS, header) ? REPORT_HEADER_KEYS[header] : undefined

/** Translated column title; unknown headers (or a missing translation) show the server text. */
export function headerLabel(header: string, t: (key: string) => string): string {
  const key = headerKey(header)
  if (!key) return header
  const s = t(key)
  return s && s !== key ? s : header
}
