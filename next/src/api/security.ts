import { api } from './client'
import type { StatusReply } from './util'

// Core (restGet.js, all `/ w`, selected org), inv §5.2.

/** "0" user self-approves, "1" admin only, "2" both, "3" SMS code to the user's phone. */
export type DeviceApprovalType = '0' | '1' | '2' | '3'

/** `notifierAdmin` = `PUSH@nubo.local` for push to admins' devices, else an email address ("" for types 0/3). */
export interface DeviceApproval {
  deviceApprovalType: DeviceApprovalType | string | number
  notifierAdmin: string
  allowdevicereg: number | string
}

export interface AdminSecurityConfig {
  minLength: number
  requiredCharacterTypes: string[]
  avoidUserId: boolean
  noRepeatedChars: boolean
  noSequentialChars: boolean
  passwordHistoryMonths: number
  maxLoginAttempts: number
  /** Admin console token TTL. */
  expireSeconds: number
  oneLoginPerUser: boolean
}

export interface AuthenticationReply extends StatusReply {
  passcodeType?: string | number
  passcodeMinChars?: number | string
  passcodeExpirationDays?: number | string
  clientauthtype?: number | string
  secondauthmethod?: number | string
  otptype?: number | string
  adminSecurityConfig?: AdminSecurityConfig
}

export interface AuthenticationBody {
  passcodeType: string | number
  minChars: number | string
  /** Sent as a string ("0" = unlimited passes the server's truthy check). */
  expirationDays: number | string
  clientauthtype: number | string
  secondauthmethod: number | string
  otptype: number | string
}

export interface DeviceRule {
  ruleId: number | string
  ruleName: string
  filterName: string
}

export const getDeviceApproval = () =>
  api.get<StatusReply & Partial<DeviceApproval>>('api/security/deviceApproval')

export const getAuthentication = () => api.get<AuthenticationReply>('api/security/authentication')

export const getDeviceRules = () => api.get<StatusReply & { blockedDevices?: DeviceRule[] }>('api/security/deviceRules')

/** Type always sent as a string (ruling §5.8-15); the reply's status/message are not echoed back. */
export const saveDeviceApproval = (body: DeviceApproval) =>
  api.post<StatusReply>('api/security/deviceApproval', {
    deviceApprovalType: String(body.deviceApprovalType),
    notifierAdmin: body.notifierAdmin,
    allowdevicereg: body.allowdevicereg,
  })

/** A `passcodeType` change forces every user of the org to change their passcode (confirm first). */
export const saveAuthentication = (body: AuthenticationBody) => {
  const days = body.expirationDays as AuthenticationBody['expirationDays'] | null | undefined
  return api.post<StatusReply>('api/security/authentication', {
    ...body,
    passcodeType: String(body.passcodeType),
    expirationDays: days == null || days === '' ? '0' : String(days),
  })
}

/** Body built from exactly the 9 known keys (a GET reply's extra fields are never echoed back). */
export const saveAdminAuthentication = (c: AdminSecurityConfig) =>
  api.post<StatusReply>('api/security/adminAuthentication', {
    adminSecurityConfig: {
      minLength: Number(c.minLength),
      requiredCharacterTypes: (c.requiredCharacterTypes ?? []).map(String),
      avoidUserId: !!c.avoidUserId,
      noRepeatedChars: !!c.noRepeatedChars,
      noSequentialChars: !!c.noSequentialChars,
      passwordHistoryMonths: Number(c.passwordHistoryMonths),
      maxLoginAttempts: Number(c.maxLoginAttempts),
      expireSeconds: Number(c.expireSeconds),
      oneLoginPerUser: !!c.oneLoginPerUser,
    } satisfies AdminSecurityConfig,
  })

export const addDeviceRule = (rule: { ruleName: string; filterName: string }) =>
  api.put<StatusReply>('api/security/deviceRules', { ruleName: rule.ruleName, filterName: rule.filterName })

/** Server supports editing a rule's filter; the old UI never called it (ruling §5.8-5: no edit UI). */
export const updateDeviceRule = (ruleid: number | string, filterName: string) =>
  api.post<StatusReply>('api/security/deviceRules', { ruleid, filterName })

/** DELETE with a JSON body; all three fields must match (returns 1 even when nothing was deleted). */
export const deleteDeviceRule = (rule: DeviceRule) =>
  api.del<StatusReply>('api/security/deviceRules', {
    data: { ruleid: rule.ruleId, ruleName: rule.ruleName, filterName: rule.filterName },
  })
