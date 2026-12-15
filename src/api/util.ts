/** Path segment from user data (email, group, domain, package, IMEI): always encoded. */
export const enc = (s: string): string => encodeURIComponent(s)

/** Server replies carry `status` as 1 or "1". */
export interface StatusReply {
  status: string | number
  message?: string
}
