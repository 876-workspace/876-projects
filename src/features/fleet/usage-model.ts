import {
  fleetAccountReadiness,
  fleetReadyNow,
  forecastExhaustAt,
  limitProvenanceLabel,
  usageLimitStatus,
  type FleetAccount,
  type FleetAccountState,
  type FleetReadyNow,
  type FleetStatus,
  type UsageLimitReading,
  type UsageLimitStatus,
  type UsageUnreadableReason,
} from '@876/projects/contracts'

import type { FleetTone } from './fleet-badge'
import { formatAgo, formatSpan, formatWhen } from './fleet-time'
import { planBucketNote, type PlanBucketNote } from './fleet-view-model'

// ---- One limit ----------------------------------------------------------------

export const LIMIT_STATUS_LABEL: Record<UsageLimitStatus, string> = {
  ok: 'OK',
  'limit-reached': 'Limit reached',
  'probably-reset': 'Probably reset',
  old: 'Old reading',
  'read-failed': 'Read failed',
}

export const LIMIT_STATUS_TONE: Record<UsageLimitStatus, FleetTone> = {
  ok: 'neutral',
  'limit-reached': 'bad',
  'probably-reset': 'info',
  old: 'warn',
  'read-failed': 'warn',
}

const READ_PROBLEM_TEXT: Record<UsageUnreadableReason, string> = {
  'auth-required': 'needs a sign-in',
  'rate-limited': 'the provider limited reads',
  'reader-failed': 'the reader failed',
}

export type LimitRow = {
  key: string
  /** `5-hour`, `Weekly`, or the model's own limit name. */
  title: string
  scopeModel: string | null
  /** Share used, 0-100, or null when the provider gives no percentage. */
  usedPercent: number | null
  status: UsageLimitStatus
  statusLabel: string
  tone: FleetTone
  /** Meter colour: neutral below 70, amber 70-90, red above 90. */
  meterTone: 'neutral' | 'warning' | 'negative'
  /** One line under the meter, e.g. `Resets 8:32 PM · runs out in 25 min at this pace`. */
  detail: string
  source: string
  bucketNote: PlanBucketNote | null
  history: number[]
}

function limitTitle(reading: UsageLimitReading): string {
  const kind = reading.windowKind.replace(/_/g, ' ')
  const named = kind === 'five hour' ? '5-hour' : kind
  return named.charAt(0).toUpperCase() + named.slice(1)
}

/** Neutral below 70% used, amber from 70 to 90, red above 90. */
export function usedTone(
  usedPercent: number | null
): 'neutral' | 'warning' | 'negative' {
  if (usedPercent === null || usedPercent < 70) return 'neutral'
  if (usedPercent <= 90) return 'warning'
  return 'negative'
}

function historyOf(account: FleetAccount, reading: UsageLimitReading) {
  return (
    account.history?.find(
      (entry) =>
        entry.harnessKey === reading.harnessKey &&
        entry.bucket === reading.bucket &&
        entry.windowKind === reading.windowKind &&
        entry.scopeModel === reading.scopeModel
    )?.points ?? []
  )
}

export function limitRow(
  account: FleetAccount,
  reading: UsageLimitReading,
  now: number,
  timeZone?: string
): LimitRow {
  const view = usageLimitStatus(reading, now)
  const points = historyOf(account, reading)
  // After a reset passes, the old percent no longer describes the limit.
  const usedPercent =
    view.status === 'probably-reset' || reading.usedPercent === null
      ? null
      : Math.min(100, Math.max(0, Math.round(reading.usedPercent)))
  const resetFuture = reading.resetsAt !== null && reading.resetsAt > now
  const forecast =
    view.status === 'ok' ? forecastExhaustAt(reading, points, now) : null
  const parts = [
    view.status === 'limit-reached'
      ? resetFuture
        ? `Opens ${formatWhen(reading.resetsAt!, now, timeZone)}`
        : 'Reset time unknown'
      : view.status === 'probably-reset'
        ? 'Reset has passed; not read since'
        : resetFuture
          ? `Resets ${formatWhen(reading.resetsAt!, now, timeZone)}`
          : null,
    forecast !== null
      ? `runs out ${formatWhen(forecast, now, timeZone)} at this pace`
      : null,
    view.status === 'old' ? `read ${formatAgo(reading.observedAt, now)}` : null,
    view.readProblem
      ? `last read failed: ${READ_PROBLEM_TEXT[view.readProblem]}`
      : null,
  ].filter((part): part is string => part !== null)
  const detail = parts.join(' · ')
  return {
    key: `${reading.harnessKey}/${reading.bucket}/${reading.scopeModel ?? ''}/${reading.windowKind}/${reading.rawId ?? ''}`,
    title: reading.scopeModel ? reading.scopeModel : limitTitle(reading),
    scopeModel: reading.scopeModel,
    usedPercent,
    status: view.status,
    statusLabel: LIMIT_STATUS_LABEL[view.status],
    tone: LIMIT_STATUS_TONE[view.status],
    meterTone:
      view.status === 'limit-reached' ? 'negative' : usedTone(usedPercent),
    detail: detail ? detail.charAt(0).toUpperCase() + detail.slice(1) : '',
    source: `Source: ${limitProvenanceLabel(reading.provenance)} · read ${formatAgo(reading.observedAt, now)}`,
    bucketNote: planBucketNote(account.plan, reading),
    history: points
      .map(([, percent]) => percent)
      .filter((percent): percent is number => percent !== null),
  }
}

/** Account-wide limits, then each model's own limits under them. */
export function accountLimits(
  account: FleetAccount,
  now: number,
  timeZone?: string
): { account: LimitRow[]; models: LimitRow[] } {
  const rows = account.windows
    .filter((reading) => !reading.cleared)
    .map((reading) => limitRow(account, reading, now, timeZone))
  return {
    account: rows.filter((row) => row.scopeModel === null),
    models: rows
      .filter((row) => row.scopeModel !== null)
      .sort((a, b) => a.title.localeCompare(b.title)),
  }
}

// ---- One account ----------------------------------------------------------------

export const ACCOUNT_STATE_LABEL: Record<FleetAccountState, string> = {
  paused: 'Paused',
  'signed-out': 'Signed out',
  'limit-reached': 'Limit reached',
  'not-read': 'Not read lately',
  'no-reading': 'No reading yet',
  ready: 'Ready',
}

export const ACCOUNT_STATE_TONE: Record<FleetAccountState, FleetTone> = {
  paused: 'neutral',
  'signed-out': 'bad',
  'limit-reached': 'bad',
  'not-read': 'warn',
  'no-reading': 'warn',
  ready: 'good',
}

export type AccountSummary = {
  state: FleetAccountState
  label: string
  tone: FleetTone
  /** The one line beside the state, e.g. `opens Thu 12:00 PM`. */
  note: string | null
  /** Highest share used across account-wide limits, for the row meter. */
  usedPercent: number | null
  /** What to do about it, for the Needs you list; null when nothing is needed. */
  action: string | null
}

export function accountSummary(
  account: FleetAccount,
  suspendedRoutes: FleetStatus['suspendedRoutes'],
  now: number,
  timeZone?: string
): AccountSummary {
  const readiness =
    account.readiness ?? fleetAccountReadiness(account, suspendedRoutes, now)
  const limits = accountLimits(account, now, timeZone).account
  const percents = limits
    .map((row) => row.usedPercent)
    .filter((value): value is number => value !== null)
  const usedPercent = percents.length > 0 ? Math.max(...percents) : null
  const base = {
    state: readiness.state,
    label: ACCOUNT_STATE_LABEL[readiness.state],
    tone: ACCOUNT_STATE_TONE[readiness.state],
    usedPercent,
  }
  switch (readiness.state) {
    case 'limit-reached':
      return {
        ...base,
        note:
          readiness.opensAt !== null
            ? `opens ${formatWhen(readiness.opensAt, now, timeZone)}`
            : 'reset time unknown',
        action: null,
      }
    case 'signed-out':
      return {
        ...base,
        note: readiness.detail,
        action: 'Sign in again on a machine that uses it.',
      }
    case 'not-read':
      return {
        ...base,
        note:
          readiness.observedAt !== null
            ? `not read for ${formatSpan(now - readiness.observedAt)}`
            : null,
        action: account.collector
          ? 'A machine holds the reader but sends nothing; check its reader.'
          : 'No machine is reading it; start a reader on one that uses it.',
      }
    case 'no-reading':
      return {
        ...base,
        note: null,
        action:
          account.machines.length === 0
            ? 'Not signed in on any machine.'
            : 'No reading has come in yet; check the reader on its machine.',
      }
    case 'ready':
      return {
        ...base,
        note:
          readiness.observedAt !== null
            ? `updated ${formatAgo(readiness.observedAt, now)}`
            : null,
        action: null,
      }
    default:
      return { ...base, note: null, action: null }
  }
}

// ---- The page ---------------------------------------------------------------------

const HARNESS_NAME: Record<string, string> = {
  claude: 'Claude',
  codex: 'Codex',
  agy: 'Gemini',
}

export function harnessName(key: string): string {
  return HARNESS_NAME[key] ?? key.charAt(0).toUpperCase() + key.slice(1)
}

/** `Claude: ready on Work, Personal` or `Codex: none ready · Codex 2 opens in 25 min`. */
export function readyNowLine(
  group: FleetReadyNow,
  now: number,
  timeZone?: string
): { ready: boolean; text: string } {
  if (group.readyOn.length > 0)
    return { ready: true, text: `Ready on ${group.readyOn.join(', ')}` }
  if (group.next)
    return {
      ready: false,
      text: `None ready · ${group.next.account} opens ${formatWhen(group.next.at, now, timeZone)}`,
    }
  return {
    ready: false,
    text:
      group.attention.length > 0
        ? 'None ready · every account needs attention'
        : 'None ready · no reset time known',
  }
}

export function readyNowOf(fleet: FleetStatus, now: number): FleetReadyNow[] {
  return fleet.readyNow ?? fleetReadyNow(fleet, now)
}
