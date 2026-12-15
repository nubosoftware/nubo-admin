import { api } from './client'
import { enc, type StatusReply } from './util'

// Module errors come back as HTTP 200 `status:"0"`: callers must check `status == 1` (ruling §8.7-1).

export interface FirewallListItem {
  firewall_id: string | number
  firewall_name: string
}

export async function listFirewalls(): Promise<StatusReply & { results: FirewallListItem[] }> {
  const d = await api.get<StatusReply & { results?: FirewallListItem[] }>('api/firewall')
  return { ...d, results: d.results ?? [] }
}

export const addFirewall = (firewall_name: string) =>
  api.put<StatusReply & { firewall?: { firewall_id: string | number } }>('api/firewall', { firewall_name })

export const deleteFirewall = (id: string | number) => api.del<StatusReply>(`api/firewall/${enc(String(id))}`)

export interface FirewallRule {
  rule_id?: number | string
  destination: string
  prot: string
  dport: string | number
  description?: string
}

export interface FirewallDetails extends StatusReply {
  firewall_name?: string
  rules?: FirewallRule[]
  users?: { email: string; user?: { firstname?: string; lastname?: string } }[]
  groups?: { groupname: string; addomain?: string }[]
}

export const getFirewall = (id: string | number) => api.get<FirewallDetails>(`api/firewall/${enc(String(id))}`)

export const renameFirewall = (id: string | number, firewall_name: string) =>
  api.post<StatusReply>(`api/firewall/${enc(String(id))}`, { firewall_name })

/** A rule without a `rule_id` (undefined, null or '') is new: PUT creates it, and the page says "Added". */
export const isNewRule = (rule: FirewallRule) => rule.rule_id === undefined || rule.rule_id === null || rule.rule_id === ''

/** PUT creates, POST (with `rule_id`) updates. `dport` is the already-normalised port string ("0" = all). */
export const saveRule = (id: string | number, rule: FirewallRule) =>
  isNewRule(rule)
    ? api.put<StatusReply>(`api/firewall/${enc(String(id))}/rule`, rule)
    : api.post<StatusReply>(`api/firewall/${enc(String(id))}/rule`, rule)

export const deleteRule = (id: string | number, rule_id: number | string) =>
  api.del<StatusReply>(`api/firewall/${enc(String(id))}/rule`, { data: { rule_id } })

export const addFirewallUser = (id: string | number, email: string) =>
  api.put<StatusReply>(`api/firewall/${enc(String(id))}/user`, { email })

export const removeFirewallUser = (id: string | number, email: string) =>
  api.del<StatusReply>(`api/firewall/${enc(String(id))}/user`, { data: { email } })

export const addFirewallGroup = (id: string | number, groupname: string, addomain: string) =>
  api.put<StatusReply>(`api/firewall/${enc(String(id))}/group`, { groupname, addomain })

export const removeFirewallGroup = (id: string | number, groupname: string, addomain: string) =>
  api.del<StatusReply>(`api/firewall/${enc(String(id))}/group`, { data: { groupname, addomain } })
