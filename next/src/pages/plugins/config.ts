import { SECRET_PLACEHOLDER, type ConfDescription } from '@/api/plugins'

export type FieldKind = 'text' | 'select' | 'secret' | 'number' | 'boolean' | 'object' | 'array'

/** How a descriptor is edited (old Plugin.vue): secret and enum apply to strings; an unknown type is a text field. */
export function fieldKind(d: ConfDescription): FieldKind {
  switch (d.dataType) {
    case 'number':
      return 'number'
    case 'boolean':
      return 'boolean'
    case 'object':
      return 'object'
    case 'array':
      return 'array'
    default:
      if (d.secretValue) return 'secret'
      if (Array.isArray(d.enumValues) && d.enumValues.length) return 'select'
      return 'text'
  }
}

/** Form values by key: strings for text/select/secret/number/JSON, booleans for boolean. */
export type FormValues = Record<string, string | boolean>

export interface FormModel {
  values: FormValues
  /** Secret keys whose value is set on the server (the field stays empty; the placeholder says so). */
  secretSet: Record<string, boolean>
}

const str = (v: unknown): string => (v === undefined || v === null ? '' : typeof v === 'string' ? v : String(v))

/** The loaded configuration as form values. */
export function toForm(descs: ConfDescription[], conf: Record<string, unknown>): FormModel {
  const values: FormValues = {}
  const secretSet: Record<string, boolean> = {}
  for (const d of descs) {
    const v = conf[d.key]
    switch (fieldKind(d)) {
      case 'boolean':
        values[d.key] = v === true || v === 'true' || v === 1
        break
      case 'object':
      case 'array': {
        const empty = d.dataType === 'object' ? {} : []
        values[d.key] = JSON.stringify(v === undefined || v === null || v === '' ? empty : v, null, 2)
        break
      }
      case 'secret':
        secretSet[d.key] = v === SECRET_PLACEHOLDER
        values[d.key] = ''
        break
      case 'select': {
        // A missing or invalid value shows the default, else the first option (old page).
        const opts = d.enumValues ?? []
        const cur = str(v)
        values[d.key] = cur && opts.includes(cur) ? cur : str(d.defaultValue) && opts.includes(str(d.defaultValue)) ? str(d.defaultValue) : (opts[0] ?? '')
        break
      }
      default:
        values[d.key] = str(v)
    }
  }
  return { values, secretSet }
}

/** Validation message keys by field key (empty when valid). */
export function validate(descs: ConfDescription[], values: FormValues): Record<string, string> {
  const errors: Record<string, string> = {}
  for (const d of descs) {
    const kind = fieldKind(d)
    const v = values[d.key]
    if (kind === 'number') {
      const s = str(v).trim()
      if (s !== '' && !Number.isFinite(Number(s))) errors[d.key] = 'Enter a number'
    } else if (kind === 'object' || kind === 'array') {
      try {
        const parsed: unknown = JSON.parse(str(v))
        const isArr = Array.isArray(parsed)
        if (kind === 'array' ? !isArr : isArr || !parsed || typeof parsed !== 'object') {
          errors[d.key] = kind === 'array' ? 'Enter a JSON array' : 'Enter a JSON object'
        }
      } catch {
        errors[d.key] = kind === 'array' ? 'Enter a JSON array' : 'Enter a JSON object'
      }
    } else if (kind === 'select') {
      if (!str(v)) errors[d.key] = 'This field is required'
    }
  }
  return errors
}

/**
 * The configuration to save: the loaded configuration (keys without a descriptor kept as they are) with every
 * described key from the form. Numbers are sent as numbers (FLAG 2-1; empty stays ""), JSON parsed, and a secret the
 * admin did not touch is sent back as the server's placeholder (or "" when unset), so the server keeps it.
 * Call only after `validate` returned no errors.
 */
export function fromForm(
  descs: ConfDescription[],
  loaded: Record<string, unknown>,
  model: FormModel,
  changedSecrets: ReadonlySet<string>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...loaded }
  for (const d of descs) {
    const v = model.values[d.key]
    switch (fieldKind(d)) {
      case 'number': {
        const s = str(v).trim()
        out[d.key] = s === '' ? '' : Number(s)
        break
      }
      case 'boolean':
        out[d.key] = v === true
        break
      case 'object':
      case 'array':
        out[d.key] = JSON.parse(str(v))
        break
      case 'secret':
        out[d.key] = changedSecrets.has(d.key) ? str(v) : model.secretSet[d.key] ? SECRET_PLACEHOLDER : ''
        break
      default:
        out[d.key] = str(v)
    }
  }
  return out
}
