import type { AdminSecurityConfig, AuthenticationBody, AuthenticationReply } from '@/api/security'

export const PUSH_NOTIFIER = 'PUSH@nubo.local'

/** The old page's email rule (Security.vue emailRules). */
export const EMAIL_RE = /^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.\w{2,10})+$/

/** Methods that show the password block / the second-factor block (old v-if conditions). */
export const PASSWORD_METHODS = [1, 3, 4]
export const SECOND_FACTOR_METHODS = [2, 3, 4]

export const CHAR_TYPES = ['uppercase', 'lowercase', 'number', 'special'] as const

/** Whole number in [min, max] (text from an input); trims; no signs, decimals or exponents. */
export function intInRange(v: unknown, min: number, max: number): boolean {
  const s = String(v ?? '').trim()
  if (!/^\d+$/.test(s)) return false
  const n = Number(s)
  return n >= min && n <= max
}

const num = (v: unknown, fallback: number) => {
  if (v == null || (typeof v === 'string' && v.trim() === '')) return fallback
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

/** The stored (loaded) authentication values, normalised as the old page did. */
export interface StoredAuth {
  passcodeType: '0' | '1'
  minChars: string
  expirationDays: string
  clientauthtype: number
  secondauthmethod: number
  otptype: number
}

export function storedAuth(d: AuthenticationReply): StoredAuth {
  return {
    passcodeType: String(d.passcodeType) === '1' ? '1' : '0',
    minChars: d.passcodeMinChars == null ? '' : String(d.passcodeMinChars),
    expirationDays: d.passcodeExpirationDays == null ? '' : String(d.passcodeExpirationDays),
    clientauthtype: num(d.clientauthtype, 1),
    // Outside 1–3 (e.g. 0/null) the server stores 3 (Biometric or OTP): show that.
    secondauthmethod: [1, 2, 3].includes(num(d.secondauthmethod, 3)) ? num(d.secondauthmethod, 3) : 3,
    otptype: num(d.otptype, 0),
  }
}

/**
 * Body of POST api/security/authentication. With the password block visible the edited values are sent; hidden, the
 * stored ones (ruling §5.8-7: minChars clamped to ≥ 6, expirationDays stored or "0"), so a hidden field can never fail
 * validation or change the passcode type.
 */
export function authBody(form: StoredAuth, stored: StoredAuth): AuthenticationBody {
  const visible = PASSWORD_METHODS.includes(form.clientauthtype)
  const passcodeType = visible ? form.passcodeType : stored.passcodeType
  const minChars = visible ? Number(form.minChars.trim()) : Math.max(6, num(stored.minChars, 6))
  const expirationDays = visible
    ? String(Number(form.expirationDays.trim()))
    : intInRange(stored.expirationDays, 0, Number.MAX_SAFE_INTEGER) ? String(Number(stored.expirationDays)) : '0'
  return {
    passcodeType,
    minChars,
    expirationDays,
    clientauthtype: form.clientauthtype,
    secondauthmethod: form.secondauthmethod,
    otptype: form.otptype,
  }
}

const bool = (v: unknown) => v === true || v === 'true' || v === 1 || v === '1'

/** Admin config form: the server's values (ruling §5.8-9), number fields as text for the inputs. */
export interface AdminForm {
  minLength: string
  requiredCharacterTypes: string[]
  avoidUserId: boolean
  noRepeatedChars: boolean
  noSequentialChars: boolean
  passwordHistoryMonths: string
  maxLoginAttempts: string
  expireSeconds: string
  oneLoginPerUser: boolean
}

export function adminForm(c: Partial<AdminSecurityConfig> | Record<string, unknown>): AdminForm {
  const cfg = c as Record<string, unknown>
  const s = (v: unknown) => (v == null ? '' : String(v))
  const types = Array.isArray(cfg.requiredCharacterTypes) ? (cfg.requiredCharacterTypes as unknown[]).map(String) : []
  return {
    minLength: s(cfg.minLength),
    requiredCharacterTypes: CHAR_TYPES.filter((t) => types.includes(t)),
    avoidUserId: bool(cfg.avoidUserId),
    noRepeatedChars: bool(cfg.noRepeatedChars),
    noSequentialChars: bool(cfg.noSequentialChars),
    passwordHistoryMonths: s(cfg.passwordHistoryMonths),
    maxLoginAttempts: s(cfg.maxLoginAttempts),
    expireSeconds: s(cfg.expireSeconds),
    oneLoginPerUser: bool(cfg.oneLoginPerUser),
  }
}

/** Ranges of ruling §5.8-11. */
export const ADMIN_RANGES = {
  minLength: [6, 64],
  passwordHistoryMonths: [0, 120],
  maxLoginAttempts: [1, 100],
  expireSeconds: [60, 86400],
} as const
export type AdminNumberField = keyof typeof ADMIN_RANGES

/** Body for POST api/security/adminAuthentication: only the nine known keys, numbers as numbers (ruling §5.8-11). */
export function adminBody(f: AdminForm): AdminSecurityConfig {
  return {
    minLength: Number(f.minLength.trim()),
    requiredCharacterTypes: CHAR_TYPES.filter((t) => f.requiredCharacterTypes.includes(t)),
    avoidUserId: f.avoidUserId,
    noRepeatedChars: f.noRepeatedChars,
    noSequentialChars: f.noSequentialChars,
    passwordHistoryMonths: Number(f.passwordHistoryMonths.trim()),
    maxLoginAttempts: Number(f.maxLoginAttempts.trim()),
    expireSeconds: Number(f.expireSeconds.trim()),
    oneLoginPerUser: f.oneLoginPerUser,
  }
}
