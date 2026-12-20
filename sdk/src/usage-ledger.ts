import { z } from 'zod'

/** A recorded bucket window is `available` or `exhausted`. */
export const LIMIT_STATES = ['available', 'exhausted'] as const
export const limitStateSchema = z.enum(LIMIT_STATES)
export type LimitState = z.infer<typeof limitStateSchema>

/** How a reading was learned: an external monitor, a local reader, reported telemetry, a probe, an error's own text, a deduction, or a person. */
export const LIMIT_PROVENANCES = [
  't3',
  'reader',
  'reported',
  'probed',
  'error',
  'inferred',
  'manual',
] as const
export const limitProvenanceSchema = z.enum(LIMIT_PROVENANCES)
export type LimitProvenance = z.infer<typeof limitProvenanceSchema>

const PROVENANCE_LABELS: Record<LimitProvenance, string> = {
  t3: 'T3',
  reader: 'local reader',
  reported: 'reported telemetry',
  probed: 'availability probe',
  error: 'provider error',
  inferred: 'inferred',
  manual: 'manual entry',
}

export function limitProvenanceLabel(provenance: LimitProvenance): string {
  return PROVENANCE_LABELS[provenance]
}

/** How confident the reporter is that a reading identifies the right account and limit numbers. */
export const LIMIT_CONFIDENCES = ['high', 'medium', 'low'] as const
export const limitConfidenceSchema = z.enum(LIMIT_CONFIDENCES)
export type LimitConfidence = z.infer<typeof limitConfidenceSchema>

/** Well-known quota window kinds; callers may pass additional open strings. */
export const WELL_KNOWN_WINDOW_KINDS = [
  'five_hour',
  'daily',
  'weekly',
  'weekly_model',
  'monthly',
  'credits',
  'balance',
  'total_used',
] as const
export type WellKnownWindowKind = (typeof WELL_KNOWN_WINDOW_KINDS)[number]

/** Well-known quota scopes; callers may pass additional open strings. */
export const WELL_KNOWN_LIMIT_SCOPES = [
  'account',
  'model',
  'model_family',
  'tool',
  'pool',
] as const
export type WellKnownLimitScope = (typeof WELL_KNOWN_LIMIT_SCOPES)[number]

/** Why the latest read of a window's account produced no new reading. */
export const USAGE_UNREADABLE_REASONS = [
  'auth-required',
  'rate-limited',
  'reader-failed',
] as const
export const usageUnreadableReasonSchema = z.enum(USAGE_UNREADABLE_REASONS)
export type UsageUnreadableReason = z.infer<typeof usageUnreadableReasonSchema>

export const USAGE_WINDOW_STATUSES = ['fresh', 'stale', 'unreadable'] as const
export type UsageWindowStatus = (typeof USAGE_WINDOW_STATUSES)[number]

/** How often a collector reads each account. */
export const USAGE_COLLECTION_INTERVAL_SECONDS = 5 * 60

/** Single quota window reading returned inside account-grouped fleet and usage summaries. */
export const usageLimitReadingSchema = z.object({
  harnessKey: z.string(),
  accountRef: z.string(),
  bucket: z.string(),
  windowKind: z.string(),
  windowMinutes: z.number().int().nullable(),
  scope: z.string(),
  rawId: z.string().nullable(),
  scopeModel: z.string().nullable(),
  unit: z.string().nullable(),
  used: z.number().nullable(),
  limit: z.number().nullable(),
  usedPercent: z.number().nullable(),
  state: limitStateSchema,
  provenance: limitProvenanceSchema,
  confidence: limitConfidenceSchema,
  resetsAt: z.number().int().nullable(),
  resetsIn: z.number().int().nullable(),
  /** When the provider produced the reading. */
  observedAt: z.number().int(),
  /** When Projects stored the reading. */
  receivedAt: z.number().int().optional(),
  /** Set while the latest read after this reading failed. */
  unreadableReason: usageUnreadableReasonSchema.optional(),
  unreadableAt: z.number().int().optional(),
  observedOnMachineId: z.string().nullable(),
  cleared: z.literal(true).optional(),
})
export type UsageLimitReading = z.infer<typeof usageLimitReadingSchema>

/**
 * The one freshness rule for usage readings: a reading is fresh for three
 * collection intervals and old after that. Every surface (fleet, usage,
 * check-ins) reads this constant.
 */
export const USAGE_FRESH_SECONDS = 3 * USAGE_COLLECTION_INTERVAL_SECONDS

export function usageReadingAge(observedAt: number, now: number) {
  const ageSeconds = Math.max(0, now - observedAt)
  return { ageSeconds, stale: ageSeconds > USAGE_FRESH_SECONDS }
}

type WindowFreshness = {
  observedAt: number
  unreadableReason?: UsageUnreadableReason
  unreadableAt?: number
}

/**
 * A window's status, from when the provider produced its reading: `fresh` while
 * no older than `USAGE_FRESH_SECONDS`, `unreadable` while a later read failed.
 */
export function usageWindowStatus(
  reading: WindowFreshness,
  now: number
): { status: UsageWindowStatus; reason: UsageUnreadableReason | null } {
  if (
    reading.unreadableReason &&
    (reading.unreadableAt ?? reading.observedAt) >= reading.observedAt
  )
    return { status: 'unreadable', reason: reading.unreadableReason }
  return {
    status: usageReadingAge(reading.observedAt, now).stale ? 'stale' : 'fresh',
    reason: null,
  }
}

export function formatUsageWindowStatus(
  reading: WindowFreshness,
  now: number
): string {
  const { status, reason } = usageWindowStatus(reading, now)
  return reason ? `${status}: ${reason}` : status
}

export function formatUsageReadingAge(observedAt: number, now: number): string {
  const { ageSeconds, stale } = usageReadingAge(observedAt, now)
  return `${new Date(observedAt * 1000).toISOString()} (${formatResetDuration(ageSeconds)} ago${stale ? ', stale' : ''})`
}

/** A completed turn confirms bucket availability even when its window is unknown. */
export const SUCCESSFUL_TURN_WINDOW = 'successful_turn'

export function currentUsageReadings<
  T extends Pick<
    UsageLimitReading,
    | 'harnessKey'
    | 'accountRef'
    | 'bucket'
    | 'windowKind'
    | 'scopeModel'
    | 'state'
    | 'observedAt'
    | 'cleared'
  >,
>(rows: readonly T[]): T[] {
  return rows.filter(
    (row) =>
      !row.cleared &&
      (row.state !== 'exhausted' ||
        !rows.some(
          (other) =>
            !other.cleared &&
            other.state === 'available' &&
            other.observedAt > row.observedAt &&
            other.harnessKey === row.harnessKey &&
            other.accountRef === row.accountRef &&
            other.bucket === row.bucket &&
            (other.scopeModel === null ||
              other.scopeModel === row.scopeModel) &&
            (other.windowKind === row.windowKind ||
              other.windowKind === SUCCESSFUL_TURN_WINDOW ||
              row.windowKind === 'unknown')
        ))
  )
}

function formatLimitNumber(value: number): string {
  return Number.isInteger(value)
    ? String(value)
    : value.toFixed(2).replace(/\.?0+$/, '')
}

/** Dollars for display: four decimals under $1 so small spend stays visible, two from $1 up. */
export function formatUsdAmount(value: number): string {
  return `$${value.toFixed(Math.abs(value) < 1 ? 4 : 2)}`
}

const MAX_DECIMAL_PLACES = 12

/** A number as a plain decimal string: its shortest form, or 12 places when that form is an exponent or longer. */
function plainDecimal(value: number): string {
  const shortest = String(value)
  if (!shortest.includes('e') && (shortest.split('.')[1]?.length ?? 0) <= MAX_DECIMAL_PLACES)
    return shortest
  return value.toFixed(MAX_DECIMAL_PLACES).replace(/\.?0+$/, '')
}

/**
 * `a - b` in exact decimal arithmetic: both scaled by 10^d as BigInt, where d
 * is the larger count of decimal places in their shortest string forms (at
 * most 12). Float subtraction of 5 and 4.99996 leaves noise of `4e-17`. Null
 * when either is not finite.
 */
export function decimalDifference(a: number, b: number): number | null {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null
  if (Math.abs(a) >= 1e15 || Math.abs(b) >= 1e15) return a - b
  const left = plainDecimal(a)
  const right = plainDecimal(b)
  const places = Math.max(left.split('.')[1]?.length ?? 0, right.split('.')[1]?.length ?? 0)
  const scaled = (text: string) => {
    const [whole = '0', fraction = ''] = text.replace('-', '').split('.')
    const units = BigInt(whole + fraction.padEnd(places, '0'))
    return text.startsWith('-') ? -units : units
  }
  return Number(scaled(left) - scaled(right)) / 10 ** places
}

function formatUtcWindowTime(unixSeconds: number): string {
  const date = new Date(unixSeconds * 1000)
  return `${String(date.getUTCHours()).padStart(2, '0')}:${String(date.getUTCMinutes()).padStart(2, '0')} UTC`
}

function formatUtcWindowDate(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toISOString().slice(0, 10)
}

/** Format a remaining duration in seconds concisely (e.g. `45s`, `12m`, `3h20m`, `2d4h`). */
export function formatResetDuration(seconds: number): string {
  const clamped = Math.max(0, Math.round(seconds))
  if (clamped < 60) return `${clamped}s`
  const minutes = Math.ceil(clamped / 60)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  const remMinutes = minutes % 60
  if (hours < 24)
    return remMinutes > 0 ? `${hours}h${remMinutes}m` : `${hours}h`
  const days = Math.floor(hours / 24)
  const remHours = hours % 24
  return remHours > 0 ? `${days}d${remHours}h` : `${days}d`
}

/** Format a window's consumed amount/limit or percentage for status summaries. */
export function formatLimitQuantity(
  reading: Pick<
    UsageLimitReading,
    'used' | 'limit' | 'unit' | 'usedPercent' | 'windowKind' | 'resetsAt'
  >
): string {
  if (reading.unit === 'percent' && reading.usedPercent !== null) {
    return `${formatLimitNumber(reading.usedPercent)}% used`
  }
  if (reading.unit === 'usd') {
    // Gateway credit balance keeps the amount left in `limit`; total usage has no limit.
    if (reading.windowKind === 'balance' && reading.limit !== null && reading.used === null)
      return `${formatUsdAmount(reading.limit)} credit balance`
    if (reading.windowKind === 'total_used' && reading.used !== null && reading.limit === null)
      return `${formatUsdAmount(reading.used)} reported`
    if (reading.windowKind === 'credits'|| reading.windowKind === 'monthly') {
      const left =
        reading.used !== null && reading.limit !== null
          ? decimalDifference(reading.limit, reading.used)
          : null
      if (left !== null && reading.limit !== null) {
        const reset =
          reading.resetsAt !== null
            ? `, resets ${formatUtcWindowDate(reading.resetsAt)}`
            : ''
        return `${formatUsdAmount(left)} of ${formatUsdAmount(reading.limit)} pass left${reset}`
      }
    }
    if (reading.used !== null && reading.limit !== null) {
      const reset =
        reading.resetsAt !== null
          ? `, resets ${
              reading.windowKind === 'daily'
                ? formatUtcWindowTime(reading.resetsAt)
                : formatUtcWindowDate(reading.resetsAt)
            }`
          : ''
      const suffix = reading.windowKind === 'daily' ? ' today' : ''
      return `${formatUsdAmount(reading.used)} of ${formatUsdAmount(reading.limit)}${suffix}${reset}`
    }
  }
  const unitSuffix = reading.unit ? ` ${reading.unit}` : ''
  if (reading.used !== null && reading.limit !== null) {
    const pct =
      reading.usedPercent !== null
        ? ` (${formatLimitNumber(reading.usedPercent)}%)`
        : ''
    return `${formatLimitNumber(reading.used)}/${formatLimitNumber(reading.limit)}${unitSuffix}${pct}`
  }
  if (reading.usedPercent !== null) {
    return `${formatLimitNumber(reading.usedPercent)}% used`
  }
  if (reading.used !== null) {
    return `${formatLimitNumber(reading.used)}${unitSuffix}`
  }
  return 'usage unknown'
}
