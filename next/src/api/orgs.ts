import { api } from './client'
import { enc, type StatusReply } from './util'

export interface OrgDetails {
  maindomain: string
  orgname?: string
  inviteurl?: string
  watermark?: string
  recordingall?: number | boolean
  recordingretentiondays?: number
  [k: string]: unknown
}

export const listOrgs = () => api.get<StatusReply & { orgs?: OrgDetails[] }>('api/orgs')

export const getOrg = (domain: string) => api.get<StatusReply & { orgs?: OrgDetails[] }>(`api/orgs/${enc(domain)}`)

/** Create and update are the same call; the body is the whole details object (inv §9.2). */
export const saveOrg = (domain: string, details: OrgDetails) =>
  api.post<StatusReply>(`api/orgs/${enc(domain)}`, details)

export const deleteOrg = (domain: string) => api.del<StatusReply>(`api/orgs/${enc(domain)}`)
