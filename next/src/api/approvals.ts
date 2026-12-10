import { api } from './client'
import { enc, type StatusReply } from './util'

export interface ApprovalProfile {
  firstName?: string
  lastName?: string
  email: string
  devices: { deviceid: string; devicetype?: string; type: string }[]
}

export const listApprovals = () => api.get<StatusReply & { profiles?: ApprovalProfile[] }>('api/approvals')

/** PUT approves, DELETE disapproves the same URL (inv §2.2). */
export const approve = (email: string, deviceid: string, type: string, ok: boolean) => {
  const url = `api/approvals/${enc(email)}/${enc(deviceid)}/${enc(type)}`
  return ok ? api.put<StatusReply>(url) : api.del<StatusReply>(url)
}
