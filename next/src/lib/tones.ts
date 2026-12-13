import type { Component } from 'vue'
import {
  Activity,
  AppWindow,
  AudioLines,
  Ban,
  Banknote,
  Bot,
  Brain,
  Building2,
  ChartColumn,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleHelp,
  CircleX,
  ClipboardCopy,
  ClockAlert,
  Code,
  CodeXml,
  Database,
  FileUp,
  FlaskConical,
  Ghost,
  Globe,
  HeartPulse,
  KeyRound,
  Languages,
  LoaderCircle,
  MessageSquareText,
  MessagesSquare,
  Monitor,
  MonitorUp,
  PenLine,
  Plug,
  Puzzle,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  ShieldX,
  Smartphone,
  Sparkles,
  TriangleAlert,
  UserRound,
  WandSparkles,
} from 'lucide-vue-next'

/**
 * Central tone / icon / label maps for the session-monitor enums (M4, inv §3.3 shared renderers). Values are the
 * plugin's model values (memsy 0.3.19 `src/model.ts`); labels are i18n keys `enum-<map>-<value>` in the global
 * locale files. Show them with `<ToneBadge :map="severityTones" :value="row.risk_level" />`; filter selects use
 * `enumOptions(map, t)` so they send the real values (ruling B9).
 */

/** Semantic tones first (shared with StatusBadge: ok/warn/bad/neutral), then hues for categorical chips. */
export const TONES = [
  'ok', 'warn', 'alert', 'bad', 'info', 'accent', 'neutral',
  'blue', 'green', 'purple', 'teal', 'indigo', 'cyan', 'pink', 'amber', 'lime', 'orange', 'rose', 'sky', 'slate',
] as const
export type Tone = (typeof TONES)[number]

export interface ToneClasses {
  /** Dot / filled background. */
  dot: string
  /** Icon / text colour. */
  text: string
  /** Meter bar fill. */
  bar: string
  /** Chip variant: soft background + border. */
  chip: string
}

// Literal class strings (Tailwind scans the source).
const CLASSES: Record<Tone, ToneClasses> = {
  ok: { dot: 'bg-success', text: 'text-success', bar: 'bg-success', chip: 'border-success/30 bg-success/10' },
  warn: { dot: 'bg-warning', text: 'text-warning', bar: 'bg-warning', chip: 'border-warning/30 bg-warning/10' },
  alert: { dot: 'bg-orange-600', text: 'text-orange-600', bar: 'bg-orange-600', chip: 'border-orange-600/30 bg-orange-600/10' },
  bad: { dot: 'bg-destructive', text: 'text-destructive', bar: 'bg-destructive', chip: 'border-destructive/30 bg-destructive/10' },
  info: { dot: 'bg-sky-600', text: 'text-sky-600', bar: 'bg-sky-600', chip: 'border-sky-600/30 bg-sky-600/10' },
  accent: { dot: 'bg-violet-600', text: 'text-violet-600', bar: 'bg-violet-600', chip: 'border-violet-600/30 bg-violet-600/10' },
  neutral: { dot: 'bg-muted-foreground', text: 'text-muted-foreground', bar: 'bg-muted-foreground', chip: 'border-border bg-muted' },
  blue: { dot: 'bg-blue-600', text: 'text-blue-600', bar: 'bg-blue-600', chip: 'border-blue-600/30 bg-blue-600/10' },
  green: { dot: 'bg-green-600', text: 'text-green-600', bar: 'bg-green-600', chip: 'border-green-600/30 bg-green-600/10' },
  purple: { dot: 'bg-purple-600', text: 'text-purple-600', bar: 'bg-purple-600', chip: 'border-purple-600/30 bg-purple-600/10' },
  teal: { dot: 'bg-teal-600', text: 'text-teal-600', bar: 'bg-teal-600', chip: 'border-teal-600/30 bg-teal-600/10' },
  indigo: { dot: 'bg-indigo-600', text: 'text-indigo-600', bar: 'bg-indigo-600', chip: 'border-indigo-600/30 bg-indigo-600/10' },
  cyan: { dot: 'bg-cyan-600', text: 'text-cyan-600', bar: 'bg-cyan-600', chip: 'border-cyan-600/30 bg-cyan-600/10' },
  pink: { dot: 'bg-pink-600', text: 'text-pink-600', bar: 'bg-pink-600', chip: 'border-pink-600/30 bg-pink-600/10' },
  amber: { dot: 'bg-amber-600', text: 'text-amber-600', bar: 'bg-amber-600', chip: 'border-amber-600/30 bg-amber-600/10' },
  lime: { dot: 'bg-lime-600', text: 'text-lime-600', bar: 'bg-lime-600', chip: 'border-lime-600/30 bg-lime-600/10' },
  orange: { dot: 'bg-orange-500', text: 'text-orange-500', bar: 'bg-orange-500', chip: 'border-orange-500/30 bg-orange-500/10' },
  rose: { dot: 'bg-rose-600', text: 'text-rose-600', bar: 'bg-rose-600', chip: 'border-rose-600/30 bg-rose-600/10' },
  sky: { dot: 'bg-sky-500', text: 'text-sky-500', bar: 'bg-sky-500', chip: 'border-sky-500/30 bg-sky-500/10' },
  slate: { dot: 'bg-slate-500', text: 'text-slate-500', bar: 'bg-slate-500', chip: 'border-slate-500/30 bg-slate-500/10' },
}

export function toneClass(tone: Tone): ToneClasses {
  return CLASSES[tone] ?? CLASSES.neutral
}

export interface ToneEntry {
  tone: Tone
  icon: Component
  labelKey: string
}

export interface EnumMap<V extends string = string> {
  entries: Record<V, ToneEntry>
  /** Shown for a missing value (and, with `rawUnknown: false`, for an unrecognised one). */
  unknown: ToneEntry
  /** true: an unrecognised non-empty value is shown as its raw text (neutral); false: as `unknown`. */
  rawUnknown: boolean
}

const UNKNOWN: ToneEntry = { tone: 'neutral', icon: CircleHelp, labelKey: 'enum-unknown' }

function defineMap<V extends string>(
  prefix: string,
  spec: Record<V, [Tone, Component]>,
  opts: { rawUnknown?: boolean; unknown?: ToneEntry } = {},
): EnumMap<V> {
  const entries = {} as Record<V, ToneEntry>
  for (const v of Object.keys(spec) as V[]) entries[v] = { tone: spec[v][0], icon: spec[v][1], labelKey: `enum-${prefix}-${v}` }
  return { entries, unknown: opts.unknown ?? UNKNOWN, rawUnknown: opts.rawUnknown ?? true }
}

/** Risk level / severity (old chips: low grey, medium orange, high deep-orange, critical red; shield icons). */
export const severityTones = defineMap(
  'severity',
  { low: ['neutral', ShieldCheck], medium: ['warn', Shield], high: ['alert', ShieldAlert], critical: ['bad', ShieldX] },
  { rawUnknown: false, unknown: { tone: 'neutral', icon: ShieldOff, labelKey: 'enum-unknown' } },
)
export const sessionStatusTones = defineMap('session-status', {
  active: ['info', Activity],
  processing: ['accent', LoaderCircle],
  completed: ['ok', CircleCheck],
  error: ['bad', CircleX],
})
export const complianceTones = defineMap('compliance', {
  compliant: ['ok', CircleCheck],
  violation: ['bad', CircleAlert],
  needs_review: ['warn', ClockAlert],
  unknown: ['neutral', CircleHelp],
})
export const violationTypeTones = defineMap('violation', {
  shadow_ai: ['accent', Ghost],
  unauthorized_service: ['bad', Ban],
  data_exposure: ['alert', ShieldAlert],
  policy_breach: ['warn', TriangleAlert],
})
export const exposureMethodTones = defineMap('exposure', {
  prompt: ['blue', MessageSquareText],
  file_upload: ['orange', FileUp],
  screen_share: ['purple', MonitorUp],
  copy_paste: ['teal', ClipboardCopy],
})
export const dataTypeTones = defineMap('data-type', {
  credentials: ['bad', KeyRound],
  api_keys: ['rose', KeyRound],
  source_code: ['indigo', CodeXml],
  personal_data: ['purple', UserRound],
  financial_data: ['green', Banknote],
  health_data: ['pink', HeartPulse],
  proprietary_info: ['amber', Building2],
  other: ['neutral', CircleDashed],
})
export const registryCategoryTones = defineMap('category', {
  conversational_ai: ['blue', MessagesSquare],
  code_assistant: ['indigo', Code],
  content_generation: ['purple', WandSparkles],
  research_analysis: ['teal', FlaskConical],
  writing_assistant: ['cyan', PenLine],
  translation: ['green', Languages],
  voice_audio: ['pink', AudioLines],
  api_integration: ['orange', Plug],
  browser_extension: ['amber', Puzzle],
  desktop_application: ['slate', Monitor],
  mobile_application: ['lime', Smartphone],
  business_intelligence: ['rose', ChartColumn],
  other: ['neutral', CircleDashed],
})
export const accessMethodTones = defineMap('access', {
  web: ['blue', Globe],
  desktop: ['slate', Monitor],
  mobile: ['lime', Smartphone],
  api: ['orange', Plug],
  extension: ['amber', Puzzle],
})
export const registryStatusTones = defineMap('registry-status', {
  active: ['ok', CircleCheck],
  learning: ['info', Brain],
  rejected: ['bad', CircleX],
})
export const serviceTypeTones = defineMap('service-type', {
  web: ['blue', Globe],
  application: ['slate', AppWindow],
  extension: ['amber', Puzzle],
  api: ['orange', Plug],
  unknown: ['neutral', CircleHelp],
})
export const promptTypeTones = defineMap('prompt-type', {
  code_generation: ['indigo', Code],
  data_query: ['teal', Database],
  sensitive_request: ['bad', ShieldAlert],
  research: ['cyan', Search],
  content_creation: ['purple', Sparkles],
  analysis: ['blue', ChartColumn],
  translation: ['green', Languages],
  other: ['neutral', CircleDashed],
})

export const ENUM_MAPS = {
  severity: severityTones,
  sessionStatus: sessionStatusTones,
  compliance: complianceTones,
  violationType: violationTypeTones,
  exposureMethod: exposureMethodTones,
  dataType: dataTypeTones,
  registryCategory: registryCategoryTones,
  accessMethod: accessMethodTones,
  registryStatus: registryStatusTones,
  serviceType: serviceTypeTones,
  promptType: promptTypeTones,
} as const

export interface ToneLookup extends ToneEntry {
  /** The matched enum value (lower-cased), or null when the value is missing or unrecognised. */
  value: string | null
  /** An unrecognised non-empty value of a map that shows raw values: the text to show instead of `labelKey`. */
  raw?: string
}

/** The entry for `value` (case-insensitive, trimmed); missing → `unknown`; unrecognised → raw text or `unknown`. */
export function lookupTone(map: EnumMap, value: unknown): ToneLookup {
  const s = typeof value === 'string' ? value.trim() : ''
  const key = s.toLowerCase()
  const entries = map.entries as Record<string, ToneEntry>
  // Own keys only: "constructor" / "__proto__" must not hit Object.prototype.
  const hit = key && Object.hasOwn(entries, key) ? entries[key] : undefined
  if (hit) return { ...hit, value: key }
  if (s && map.rawUnknown) return { ...map.unknown, tone: 'neutral', value: null, raw: s }
  return { ...map.unknown, value: null }
}

/** Options for a filter select: the real enum values with translated labels, in map order. */
export function enumOptions(map: EnumMap, t: (key: string) => string): { value: string; label: string }[] {
  return Object.entries(map.entries as Record<string, ToneEntry>).map(([value, e]) => ({ value, label: t(e.labelKey) }))
}

const RANK: Record<string, number> = { low: 1, medium: 2, high: 3, critical: 4 }
/** critical 4 … low 1, missing/unknown 0 (sorting threats, picking the highest). */
export function severityRank(value: unknown): number {
  return (typeof value === 'string' && RANK[value.trim().toLowerCase()]) || 0
}

const HASH_TONES: Tone[] = ['blue', 'green', 'purple', 'teal', 'indigo', 'cyan']
/** A stable hue for a free-text name (AI service chips; old app: string hash → one of six colours). */
export function hashTone(name: string): Tone {
  let h = 0
  for (const ch of name ?? '') h = (h * 31 + ch.charCodeAt(0)) | 0
  return HASH_TONES[Math.abs(h) % HASH_TONES.length]!
}

/** Icon for an AI service name (old AIUsage.vue 3837-3864, by substring). */
export function serviceIcon(name: unknown): Component {
  const n = typeof name === 'string' ? name.toLowerCase() : ''
  if (/openai|gpt|chatgpt/.test(n)) return Brain
  if (/claude|anthropic/.test(n)) return Sparkles
  if (/deepseek|perplexity/.test(n)) return Search
  return Bot
}

/** Meter / confidence tone: ≥ 80 ok, ≥ 60 warn, else bad (old AIUsage confidence bar). */
export function meterTone(percent: number): 'ok' | 'warn' | 'bad' {
  return percent >= 80 ? 'ok' : percent >= 60 ? 'warn' : 'bad'
}
