import { api } from './client'
import { enc, type StatusReply } from './util'

// Enterprise module (`ent/authenticateLDAP.js`, `/ w`), inv §2.2 / §3.2.

export type LdapConnectionType = 'auto' | 'ldaps://' | 'ldap://'

export interface LdapDomainRow {
  domain: string
  addomain: string
  basedn: string
  connectionurl: string
  username: string
  /** Always the mask `"********"`; the server rejects saving it. */
  password?: string
}

export interface LdapOU {
  ouName: string
  level: number
  key: string
  father?: string
  checked?: boolean
  hasChild?: boolean
}

export interface LdapSaveBody {
  host: string
  user: string
  password: string
  port: string
  baseDN: string
  SSL: LdapConnectionType
}

/** `message` is a string or an error object `{name, message}`. */
export interface LdapSaveReply {
  status: string | number
  message?: string | { name?: string; message?: string }
}

/** Status `'0'` ("does not exist in database") when the org has no LDAP domain. */
export const listLdapDomains = () => api.get<StatusReply & { ldapDomains?: LdapDomainRow[] }>('api/ldap')

/** Removes the LDAP row only (synced users/groups are kept). */
export const deleteLdapDomain = (addomain: string) => api.del<StatusReply>(`api/ldap/${enc(addomain)}`)

/** Live LDAP bind + OU search on every call (slow). */
export const getLdapOUs = (addomain: string) =>
  api.get<StatusReply & { ousList?: LdapOU[] }>(`api/ldap/${enc(addomain)}`)

/** Creates or overwrites `(org, addomain)`; `sync` is always true. Probes take up to ~60 s: no client timeout. */
export const saveLdapDomain = (addomain: string, body: LdapSaveBody) =>
  api.put<LdapSaveReply>(
    `api/ldap/${enc(addomain)}`,
    { host: body.host, user: body.user, password: body.password, port: body.port, baseDN: body.baseDN, sync: true, SSL: body.SSL },
  )

/** Stores the OUs and starts a background sync (no status endpoint). */
export const saveLdapOUs = (addomain: string, orgUnits: string[]) =>
  api.post<StatusReply>(`api/ldap/${enc(addomain)}`, { orgUnits })
