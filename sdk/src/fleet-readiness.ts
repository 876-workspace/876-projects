import { z } from 'zod'
import type { AgentRouteHealth } from './route-health.js'
import {
  usageReadingAge,
  usageWindowStatus,
  type UsageLimitReading,
  type UsageUnreadableReason,
} from './usage-ledger.js'
import type { FleetAccount, FleetStatus } from './machines.js'

/**
 * What one usage limit means right now. Exactly one applies, so a surface
 * never shows two status words for the same limit:
 *
 * - `ok`: a fresh reading under the limit.
 * - `limit-reached`: the limit is used up and its reset has not passed.
 * - `probably-reset`: the reading was used up or old, and its reset has passed
 *   since; nobody has read it again yet.
 * - `old`: no fresh reading, and the reset (if any) has not passed.
 * - `read-failed`: the latest read failed; the last good value is kept.
 */
export const USAGE_LIMIT_STATUSES = [
  'ok',
  'limit-reached',
  'probably-reset',
  'old',
  'read-failed',
] as const
export const usageLimitStatusSchema = z.enum(USAGE_LIMIT_STATUSES)
export type UsageLimitStatus = z.infer<typeof usageLimitStatusSchema>

export type UsageLimitStatusView = {
  status: UsageLimitStatus
  /** Why the latest read failed, also when another status wins. */
  readProblem: UsageUnreadableReason | null
  /** Seconds since the provider produced the reading. */
  ageSeconds: number
}

type StatusInput = Pick<
  UsageLimitReading,
  | 'state'
  | 'usedPercent'
  | 'resetsAt'
  | 'observedAt'
  | 'unreadableReason'
  | 'unreadableAt'
>

function usedUp(reading: StatusInput): boolean {
  return (
    reading.state === 'exhausted' ||
    (reading.usedPercent !== null && reading.usedPercent >= 100)
  )
}

/** The one status of a limit, from the one freshness rule in `usage-ledger`. */
export function usageLimitStatus(
  reading: StatusInput,
  now: number
): UsageLimitStatusView {
  const { ageSeconds, stale } = usageReadingAge(reading.observedAt, now)
  const { reason } = usageWindowStatus(reading, now)
  const resetPassed = reading.resetsAt !== null && reading.resetsAt <= now
  // A reading taken before its reset says nothing about the new window.
  const readBeforeReset =
    resetPassed && reading.observedAt < (reading.resetsAt as number)
  const view = (status: UsageLimitStatus): UsageLimitStatusView => ({
    status,
    readProblem: reason,
    ageSeconds,
  })
  if (resetPassed && (usedUp(reading) || stale || readBeforeReset))
    return view('probably-reset')
  if (usedUp(reading) && (reading.resetsAt !== null ? !resetPassed : !stale))
    return view('limit-reached')
  if (reason) return view('read-failed')
  if (stale) return view('old')
  return view('ok')
}

/**
 * When a limit runs out at its current pace, or null when it lasts until its
 * reset or there is too little history to say. Uses the recorded points since
 * the window began (its reset minus its length).
 */
export function forecastExhaustAt(
  reading: Pick<
    UsageLimitReading,
    'usedPercent' | 'resetsAt' | 'windowMinutes' | 'observedAt'
  >,
  points: readonly (readonly [number, number | null])[],
  now: number
): number | null {
  if (
    reading.usedPercent === null ||
    reading.usedPercent >= 100 ||
    reading.resetsAt === null ||
    reading.resetsAt <= now ||
    reading.windowMinutes === null
  )
    return null
  const windowStart = reading.resetsAt - reading.windowMinutes * 60
  const inWindow = points
    .filter(
      (point): point is readonly [number, number] =>
        point[1] !== null && point[0] >= windowStart && point[0] <= now
    )
    .sort((a, b) => a[0] - b[0])
  const latest: readonly [number, number] = [
    reading.observedAt,
    reading.usedPercent,
  ]
  const first = inWindow[0]
  if (!first) return null
  const span = latest[0] - first[0]
  // Under half an hour of history is too little to call a pace.
  if (span < 30 * 60) return null
  const rate = (latest[1] - first[1]) / span
  if (!(rate > 0)) return null
  const exhaustAt = Math.round(latest[0] + (100 - latest[1]) / rate)
  return exhaustAt < reading.resetsAt ? Math.max(now, exhaustAt) : null
}

// ---- Accounts ---------------------------------------------------------------

/** One state per account, worst first. */
export const FLEET_ACCOUNT_STATES = [
  'paused',
  'signed-out',
  'limit-reached',
  'not-read',
  'no-reading',
  'ready',
] as const
export const fleetAccountStateSchema = z.enum(FLEET_ACCOUNT_STATES)
export type FleetAccountState = z.infer<typeof fleetAccountStateSchema>

export const fleetAccountReadinessSchema = z.object({
  state: fleetAccountStateSchema,
  /** When the account opens again, for `limit-reached`; null when unknown. */
  opensAt: z.number().int().nullable(),
  /** When the newest reading was produced; null when there is none. */
  observedAt: z.number().int().nullable(),
  /** The refusal text for `signed-out`, as the route recorded it. */
  detail: z.string().nullable(),
})
export type FleetAccountReadiness = z.infer<typeof fleetAccountReadinessSchema>

type SignInEvidence = Pick<
  UsageLimitReading,
  'observedAt' | 'unreadableReason' | 'unreadableAt'
>

/** Whether nothing has failed to read the window since this reading was taken. */
function readCleanly(reading: SignInEvidence): boolean {
  return (
    !reading.unreadableReason ||
    (reading.unreadableAt !== undefined &&
      reading.unreadableAt <= reading.observedAt)
  )
}

/**
 * Whether a good reading is newer than a sign-in refusal. The reading proves
 * that the account is signed in somewhere, so the refusal then says something
 * only about the install that was refused.
 */
export function signedInSince(
  refusal: Pick<AgentRouteHealth, 'observedAt'>,
  windows: readonly SignInEvidence[]
): boolean {
  return windows.some(
    (row) => readCleanly(row) && row.observedAt > refusal.observedAt
  )
}

function authRefusal(
  account: Pick<FleetAccount, 'accountRef'>,
  windows: readonly UsageLimitReading[],
  routes: readonly AgentRouteHealth[]
): AgentRouteHealth | undefined {
  return routes.find(
    (route) =>
      route.status === 'suspended' &&
      route.reason === 'auth' &&
      route.accountRef === account.accountRef &&
      !signedInSince(route, windows)
  )
}

/** Account-wide limits; a model-scoped limit only blocks that model. */
function accountWide(reading: Pick<UsageLimitReading, 'scopeModel'>): boolean {
  return !reading.scopeModel
}

/**
 * The one state of an account. A ready account has a fresh reading and no
 * account-wide limit used up, so "ready" never sits beside an old or failed
 * reading.
 */
export function fleetAccountReadiness(
  account: Pick<FleetAccount, 'accountRef' | 'kind' | 'status' | 'windows'>,
  routes: readonly AgentRouteHealth[],
  now: number
): FleetAccountReadiness {
  const windows = account.windows.filter((row) => !row.cleared)
  const observedAt =
    windows.length > 0
      ? Math.max(...windows.map((row) => row.observedAt))
      : null
  const base = { opensAt: null, observedAt, detail: null }
  if (account.status === 'disabled') return { ...base, state: 'paused' }
  const refusal = authRefusal(account, windows, routes)
  const statuses = windows.map((row) => ({
    row,
    ...usageLimitStatus(row, now),
  }))
  const allSignedOut =
    statuses.length > 0 &&
    statuses.every((entry) => entry.readProblem === 'auth-required')
  if (refusal || allSignedOut)
    return { ...base, state: 'signed-out', detail: refusal?.detail ?? null }
  const blocked = statuses.filter(
    (entry) => entry.status === 'limit-reached' && accountWide(entry.row)
  )
  if (
    blocked.length > 0 ||
    (windows.length === 0 && account.status === 'exhausted')
  ) {
    // The account opens when its last blocking limit resets.
    const resets = blocked.map((entry) => entry.row.resetsAt)
    const opensAt =
      resets.length > 0 && resets.every((at): at is number => at !== null)
        ? Math.max(...resets)
        : null
    return { ...base, state: 'limit-reached', opensAt }
  }
  if (windows.length === 0)
    return { ...base, state: account.kind === 'api' ? 'ready' : 'no-reading' }
  if (observedAt !== null && usageReadingAge(observedAt, now).stale)
    return { ...base, state: 'not-read' }
  return { ...base, state: 'ready' }
}

// ---- Ready now ----------------------------------------------------------------

export const fleetReadyNowSchema = z.object({
  /** Harness key the accounts are used through (`claude`, `codex`, `agy`). */
  harnessKey: z.string(),
  /** Accounts that can take work now, by label. */
  readyOn: z.array(z.string()),
  /** The soonest account to open again, when none is ready. */
  next: z.object({ account: z.string(), at: z.number().int() }).nullable(),
  /** Accounts that are signed out, never read or not read lately, by label. */
  attention: z.array(z.string()),
})
export type FleetReadyNow = z.infer<typeof fleetReadyNowSchema>

function harnessOf(account: FleetAccount): string {
  return (
    account.installs?.[0]?.harnessKey ??
    account.windows[0]?.harnessKey ??
    (
      { anthropic: 'claude', openai: 'codex', google: 'agy' } as Record<
        string,
        string
      >
    )[account.providerKey] ??
    account.providerKey
  )
}

/** Per harness: where work can run now, or the soonest time it can. */
export function fleetReadyNow(
  fleet: Pick<FleetStatus, 'accounts' | 'suspendedRoutes'>,
  now: number
): FleetReadyNow[] {
  const groups = new Map<string, FleetReadyNow>()
  for (const account of fleet.accounts) {
    const readiness =
      account.readiness ??
      fleetAccountReadiness(account, fleet.suspendedRoutes, now)
    if (readiness.state === 'paused') continue
    const key = harnessOf(account)
    const group = groups.get(key) ?? {
      harnessKey: key,
      readyOn: [],
      next: null,
      attention: [],
    }
    if (readiness.state === 'ready') group.readyOn.push(account.label)
    else if (readiness.state === 'limit-reached') {
      if (
        readiness.opensAt !== null &&
        (group.next === null || readiness.opensAt < group.next.at)
      )
        group.next = { account: account.label, at: readiness.opensAt }
    } else group.attention.push(account.label)
    groups.set(key, group)
  }
  return [...groups.values()]
    .map((group) => ({
      ...group,
      readyOn: [...group.readyOn].sort(),
      attention: [...group.attention].sort(),
    }))
    .sort((a, b) => a.harnessKey.localeCompare(b.harnessKey))
}
