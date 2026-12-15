/**
 * Message syntax check for plugin `locales` / `coreLocales` (review #1). vue-i18n compiles a message the first time
 * `t()` renders it and throws on a syntax error (`admin@corp.com` = an unfinished linked message, `{name` = an
 * unterminated placeholder, `a |` = an empty plural case). The loader and `check:plugin` compile every string leaf up
 * front with the same compiler and drop the bad ones, so a plugin string can never break a core render.
 *
 * No `@/` imports: `scripts/check-plugin.mjs` loads this file in Node.
 */
import { baseCompile } from '@intlify/message-compiler'

/** One message that does not compile. */
export interface MessageProblem {
  /** `locales` or `coreLocales`. */
  field: string
  locale: string
  /** Dot path of the message inside the locale. */
  key: string
  error: string
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** The first compile error of `msg` (vue-i18n's message syntax), or null when it compiles. */
export function messageError(msg: string): string | null {
  let first: string | null = null
  try {
    baseCompile(msg, {
      location: false,
      onError: (e) => {
        first ??= e.message
      },
    })
  } catch (e) {
    first ??= e instanceof Error ? e.message : String(e)
  }
  return first
}

function clean(value: unknown, path: string, out: MessageProblem[], field: string, locale: string): unknown {
  if (typeof value === 'string') {
    const error = messageError(value)
    if (error) {
      out.push({ field, locale, key: path, error })
      return undefined
    }
    return value
  }
  if (Array.isArray(value)) {
    const arr: unknown[] = []
    value.forEach((v, i) => {
      const c = clean(v, path ? `${path}.${i}` : String(i), out, field, locale)
      if (c !== undefined) arr.push(c)
    })
    return arr
  }
  if (isObject(value)) {
    const obj: Record<string, unknown> = {}
    for (const k of Object.keys(value)) {
      const c = clean(value[k], path ? `${path}.${k}` : k, out, field, locale)
      if (c !== undefined) obj[k] = c
    }
    return obj
  }
  return value
}

/**
 * A copy of `locales` (`{<locale>: messages}`) without the messages that do not compile, and the problems found.
 * Non-string leaves are kept as they are.
 */
export function sanitizeLocales(
  locales: Record<string, Record<string, unknown>>,
  field = 'locales',
): { locales: Record<string, Record<string, unknown>>; problems: MessageProblem[] } {
  const problems: MessageProblem[] = []
  const out: Record<string, Record<string, unknown>> = {}
  for (const locale of Object.keys(locales)) {
    out[locale] = clean(locales[locale], '', problems, field, locale) as Record<string, unknown>
  }
  return { locales: out, problems }
}

/** One line per problem, for the plugin record's warnings and the check's output. */
export function describeMessageProblem(p: MessageProblem): string {
  return `${p.field}.${p.locale} "${p.key}": ${p.error} (write a literal @, {, } or | as {'@'}, {'{'}, {'}'}, {'|'})`
}

/**
 * Translates `key`, falling back to the key itself when the message throws (a core render must never fail because of
 * one message). `t` is vue-i18n's `t`.
 */
export function safeT(t: (key: string) => string, key: string): string {
  try {
    return t(key)
  } catch (e) {
    console.error(`i18n: message "${key}" failed: ${e instanceof Error ? e.message : String(e)}`)
    return key
  }
}
