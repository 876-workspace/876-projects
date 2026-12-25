import { activeQuotaRefusals } from '../fleet-context.js'
import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import { daemonPaths } from '@876/projects/agent-daemon'
import type { AgentRouteHealth } from '@876/projects/route-health'
import {
  currentUsageReadings,
  formatLimitQuantity,
  formatResetDuration,
  formatUsageWindowStatus,
  USAGE_COLLECTION_INTERVAL_SECONDS,
  usageReadingAge,
  usageWindowStatus,
} from '@876/projects/usage-ledger'

import {
  expandConfigLocation,
  missingAccountConfig,
  readInstallRoutes,
  resolveRouteAccount,
} from './accounts.js'
import {
  accountRefusal,
  clearAccountRefusal,
  installScope,
} from './account-refusal.js'
import { mergeDetectedPlans } from './account-state.js'
import { acquireLock } from './lock.js'
import { installEnvFileValues } from './install-env-file.js'
import { accountInstance } from './observer.js'
import type { InstallRoute } from './launch-target.js'
import type { DetectedPlan } from './plan-label.js'
import {
  isLiveReading,
  mergeRows,
  rowKey,
  type LedgerRow,
} from './usage-ledger.js'
import {
  readerFailureCause,
  readerTimeoutMs,
  readHarnessUsage,
  usageErrorMessage,
  type RunResult,
  type UsageRead,
} from './usage-collector.js'
import {
  discoveredInstalls,
  signedInIdentity,
  signInFiles,
  signInStamp,
} from './usage-installs.js'
import {
  loadReaderState,
  saveReaderState,
  type ReaderState,
  type UsageReaderState,
} from './usage-reader-state.js'
import type { UsageReaderDeps } from './usage-preflight.js'

export const USAGE_REFRESH_MS = USAGE_COLLECTION_INTERVAL_SECONDS * 1000
const REFRESH_SECONDS = USAGE_COLLECTION_INTERVAL_SECONDS
const MAX_BACKOFF_SECONDS = 15 * 60
const SIGN_IN_RETRY_SECONDS = 15 * 60
/** Another machine's lease holds only while the ledger shows a reading this recent. */
const DELIVERY_SECONDS = 2 * REFRESH_SECONDS
/** A read someone asked for waits this long for a collection already running. */
const LOCK_WAIT_MS = 60_000
/** How long after a reset time the provider is read again. */
const RESET_READ_DELAY_SECONDS = 5
const MIN_WAKE_MS = 5_000
const nowSeconds = () => Math.floor(Date.now() / 1000)

export function usageRefreshDelay(random = Math.random): number {
  return Math.round(USAGE_REFRESH_MS * (0.9 + random() * 0.2))
}

/** The next collection: the normal cadence, or sooner when a retry or reset falls due. */
export function usageWakeDelay(
  nextReadAt: number | null,
  now: number,
  random = Math.random
): number {
  const delay = usageRefreshDelay(random)
  return nextReadAt === null
    ? delay
    : Math.min(delay, Math.max(MIN_WAKE_MS, (nextReadAt - now) * 1000))
}

type CollectorHealth = ReaderState['health'] | 'paused'
type Quota = 'available' | 'exhausted' | 'unknown'
type Freshness = 'fresh' | 'aging' | 'stale'

export type { UsageReaderState }

async function wakeOnSignIn(state: ReaderState): Promise<boolean> {
  if (!state.signIn) return false
  const stamp = await signInStamp(state.signIn.files)
  if (stamp === state.signIn.stamp) return false
  state.signIn.stamp = stamp
  state.retryAt = 0
  return true
}

/** Makes signed-out accounts whose sign-in file changed due; true when any did. */
export async function wakeChangedSignIns(
  states: UsageReaderState
): Promise<boolean> {
  const woken = await Promise.all([...states.values()].map(wakeOnSignIn))
  return woken.includes(true)
}

export function profileEnvironment(
  route: InstallRoute,
  home: string
): Record<string, string> {
  // An unsafe or missing env file leaves the reader without the key; the launch path reports it.
  const fromFile = (() => {
    try {
      return installEnvFileValues(route, home)
    } catch {
      return {}
    }
  })()
  const env = { ...fromFile, ...route.env }
  env.HOME = expandConfigLocation(env.HOME?.trim() || home, home)
  if (route.harness === 'claude') {
    env.CLAUDE_CONFIG_DIR = expandConfigLocation(
      env.CLAUDE_CONFIG_DIR?.trim() || join(env.HOME, '.claude'),
      home
    )
  }
  if (route.harness === 'codex') {
    env.CODEX_HOME = expandConfigLocation(
      env.CODEX_HOME?.trim() || join(env.HOME, '.codex'),
      home
    )
  }
  if (route.harness === 'grok') {
    env.GROK_HOME = expandConfigLocation(
      env.GROK_HOME?.trim() || join(env.HOME, '.grok'),
      home
    )
  }
  return env
}

function readerState(
  previous: ReaderState | undefined,
  result: UsageRead,
  now: number,
  cause: string | null
): ReaderState {
  const lastSuccessAt = previous?.lastSuccessAt ?? null
  const base = { attemptedAt: now, signIn: null, lastSuccessAt }
  const message = {
    ...(cause ? { cause } : {}),
    ...('message' in result && result.message
      ? { message: result.message }
      : {}),
  }
  const authentication = previous?.authentication ?? 'unknown'
  const failures = (previous?.failures ?? 0) + 1
  const backoff =
    now + Math.min(MAX_BACKOFF_SECONDS, REFRESH_SECONDS * failures)
  switch (result.status) {
    case 'read':
      return {
        ...base,
        ...(result.message ? { message: result.message } : {}),
        lastSuccessAt: now,
        authentication: 'authenticated',
        health: 'healthy',
        failures: 0,
        retryAt: 0,
        lastError: null,
      }
    case 'auth-required':
      return {
        ...base,
        authentication: 'auth-required',
        health: 'healthy',
        failures: 0,
        retryAt: now + SIGN_IN_RETRY_SECONDS,
        lastError: { reason: 'auth-required', at: now },
      }
    case 'unsupported':
      return {
        ...base,
        authentication: 'unknown',
        health: 'unsupported',
        failures: 0,
        retryAt: Infinity,
        lastError: null,
      }
    case 'rate-limited':
      return {
        ...base,
        authentication,
        health: 'failing',
        failures,
        retryAt: result.retryAt ?? backoff,
        lastError: { reason: 'rate-limited', at: now, ...message },
      }
    case 'failed':
      return {
        ...base,
        authentication,
        health: 'failing',
        failures,
        retryAt: backoff,
        lastError: { reason: 'reader-failed', at: now, ...message },
      }
  }
}

/** A reset that passed since the last attempt is read without waiting out a failure. */
function resetSinceAttempt(
  state: ReaderState,
  rows: readonly LedgerRow[],
  now: number
): boolean {
  return (
    state.lastError?.reason === 'reader-failed' &&
    rows.some(
      (row) =>
        row.resetsAt !== null &&
        row.resetsAt > state.attemptedAt &&
        row.resetsAt <= now
    )
  )
}

function freshness(observedAt: number | null, now: number): Freshness {
  if (observedAt === null) return 'stale'
  const { ageSeconds, stale } = usageReadingAge(observedAt, now)
  return stale ? 'stale' : ageSeconds <= REFRESH_SECONDS ? 'fresh' : 'aging'
}

/** A reading the latest read failed to renew is never `available`; a spent window stays spent until its reset. */
function quotaOf(row: LedgerRow, now: number): Quota {
  if (row.resetsAt !== null && row.resetsAt <= now) return 'unknown'
  if (row.state === 'exhausted' && row.resetsAt !== null) return 'exhausted'
  if (usageWindowStatus(row, now).status === 'unreadable') return 'unknown'
  return freshness(row.observedAt, now) !== 'fresh' ? 'unknown' : row.state
}

function accountQuota(rows: readonly LedgerRow[], now: number): Quota {
  const exhausted = rows.filter(
    (row) => row.scopeModel === null && quotaOf(row, now) === 'exhausted'
  )
  if (
    rows.some(
      (row) =>
        quotaOf(row, now) === 'available' &&
        !exhausted.some((spent) => spent.bucket === row.bucket)
    )
  )
    return 'available'
  return rows.length &&
    rows.every((row) => exhausted.some((spent) => spent.bucket === row.bucket))
    ? 'exhausted'
    : 'unknown'
}

/**
 * A complete read supersedes previous windows, including windows it no longer
 * reports. So does any read of a different sign-in: the old rows are not its own.
 */
function reconcileUsage(
  previous: readonly LedgerRow[],
  result: UsageRead,
  now: number,
  replaced: boolean
): LedgerRow[] {
  const rows =
    result.status === 'read' || result.status === 'failed'
      ? (result.rows ?? [])
      : []
  if (!replaced && (result.status !== 'read' || result.complete === false))
    return rows
  const returned = new Set(rows.map(rowKey))
  return [
    ...rows,
    ...previous
      .filter(
        (row) =>
          !row.cleared &&
          row.provenance !== 'manual' &&
          row.observedAt <= now &&
          !returned.has(rowKey(row))
      )
      .map(
        ({
          unreadableReason: _reason,
          unreadableAt: _at,
          receivedAt: _received,
          ...row
        }): LedgerRow => ({
          ...row,
          cleared: true,
          observedAt: now,
          used: null,
          limit: null,
          usedPercent: null,
          resetsAt: null,
        })
      ),
  ]
}

/** The last good readings a failed read could not replace, marked with why. */
function unreadableRows(
  previous: readonly LedgerRow[],
  next: readonly LedgerRow[],
  error: ReaderState['lastError']
): LedgerRow[] {
  if (!error) return []
  const replaced = new Set(next.map(rowKey))
  return currentUsageReadings(previous)
    .filter(
      (row) =>
        isLiveReading(row) &&
        row.observedAt <= error.at &&
        !replaced.has(rowKey(row))
    )
    .map((row) => ({
      ...row,
      unreadableReason: error.reason,
      unreadableAt: error.at,
    }))
}

export async function collectUsageSnapshot(
  deps: UsageReaderDeps,
  options: {
    now?: () => number
    signal?: AbortSignal
    routes?: Record<string, InstallRoute>
    readerState?: UsageReaderState
    runtimeDir?: string
    record?: boolean
    reuseFresh?: boolean
    /** Someone asked for this read: no other machine's lease applies, and it waits for a running collection. */
    onDemand?: boolean
    serverRoutes?: readonly AgentRouteHealth[]
  } = {}
) {
  const now = options.now ?? nowSeconds
  const routes = options.routes ?? (await readInstallRoutes(deps.host.homeDir))
  // Naming routes reads only those; otherwise every install found here is read too.
  const installs = options.routes ? [] : await discoveredInstalls(deps.host)
  const sources: [string | null, InstallRoute][] = [
    ...Object.entries(routes),
    ...installs.map((route): [null, InstallRoute] => [null, route]),
  ]
  const groups = new Map<
    string,
    {
      installs: string[]
      route: InstallRoute
      resolved: Awaited<ReturnType<typeof resolveRouteAccount>>
      env: Record<string, string>
      location: string | null
      configRequired: string | null
      canRead: boolean
    }
  >()
  for (const [name, route] of sources) {
    const env = profileEnvironment(route, deps.host.homeDir)
    const configRequired = await missingAccountConfig(deps.host, route)
    const resolved = await resolveRouteAccount(
      deps.host,
      { ...route, env },
      { readOnly: true }
    )
    const location = accountInstance(route.harness, env, deps.host.homeDir)
    const key = JSON.stringify([
      route.harness,
      resolved.accountRef,
      resolved.confidence === 'low' ? location : null,
    ])
    if (
      name === null &&
      [...groups.values()].some(
        (entry) =>
          entry.route.harness === route.harness && entry.location === location
      )
    )
      continue
    const existing = groups.get(key)
    const canRead =
      !configRequired &&
      (route.runtime !== 't3' ||
        Boolean(resolved.instance?.t3InstanceId && deps.t3Source))
    const names = name === null ? [] : [name]
    const entry = {
      installs: [...(existing?.installs ?? []), ...names],
      route,
      resolved,
      env,
      location,
      configRequired,
      canRead,
    }
    if (!existing || (!existing.canRead && canRead)) groups.set(key, entry)
    else existing.installs.push(...names)
  }

  const read = deps.reader ?? readHarnessUsage
  const readings: LedgerRow[] = []
  const marks: LedgerRow[] = []
  const wakeTimes: number[] = []
  const detectedPlans: Record<string, DetectedPlan> = {}
  let detectedPlansChanged = false
  const accounts = []
  const dir =
    options.runtimeDir ?? daemonPaths(deps.host.homeDir, process.env).dir
  const lock = join(dir, 'usage-reader.lock')
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const lockDeadline = Date.now() + (options.onDemand ? LOCK_WAIT_MS : 0)
  let locked = !options.signal?.aborted && (await acquireLock(lock))
  while (!locked && !options.signal?.aborted && Date.now() < lockDeadline) {
    await delay(500)
    locked = await acquireLock(lock)
  }
  try {
    // Only the long-running collector keeps its own state and backs off; a one-shot read reads now.
    const scheduled = options.readerState !== undefined
    const states: UsageReaderState = options.readerState ?? new Map()
    await loadReaderState(dir, states)
    const keyOf = (
      entry: typeof groups extends Map<string, infer Entry> ? Entry : never
    ) =>
      JSON.stringify([
        entry.route.harness,
        entry.resolved.accountRef,
        entry.location,
        entry.resolved.instance?.t3InstanceId,
      ])
    // Only a recording refresh takes leases: a status view reads what the ledger
    // holds. An account this machine cannot or failed to read is left to others.
    let leased: Set<string> | null = null
    if (
      options.record &&
      !options.onDemand &&
      deps.lease &&
      !options.signal?.aborted
    ) {
      const wanted = [...groups.values()].filter((entry) => {
        const state = states.get(keyOf(entry))
        return (
          entry.canRead &&
          entry.resolved.account?.status !== 'disabled' &&
          !(state?.lastError || state?.health === 'unsupported')
        )
      })
      // The server takes no empty request; wanting nothing is being granted nothing.
      leased = wanted.length
        ? await deps
            .lease(
              [...new Set(wanted.map((entry) => entry.resolved.accountRef))],
              options.signal
            )
            .catch(() => null)
        : new Set<string>()
    }
    const cached = options.record
      ? await deps.ledger.read().catch(() => deps.ledger.cached())
      : await deps.ledger.cached()
    const allRouteRecords = async () => [
      ...(options.serverRoutes ?? []),
      ...(await deps.ledger.routes().catch(() => [])),
    ]
    let routeRecords = await allRouteRecords()
    for (const entry of groups.values()) {
      const { route, env, configRequired } = entry
      let resolved = entry.resolved
      const install = installScope(
        deps.machineId,
        route.harness,
        env,
        deps.host.homeDir
      )
      let previous = cached.filter(
        (row) =>
          row.harnessKey === route.harness &&
          row.accountRef === resolved.accountRef
      )
      const key = keyOf(entry)
      const startedAt = now()
      let state = states.get(key)
      let status: UsageRead['status'] | 'paused' = 'paused'
      let next: LedgerRow[] = []
      let marked: LedgerRow[] = []
      let verifiedEmptyAt: number | null = null
      const disabled = resolved.account?.status === 'disabled'
      const current = currentUsageReadings(previous).filter(isLiveReading)
      // A spent window is read like any other: the provider may reopen it early.
      const hasDueBucket =
        !current.length ||
        !options.reuseFresh ||
        current.some(
          (row) =>
            freshness(row.observedAt, startedAt) !== 'fresh' ||
            quotaOf(row, startedAt) === 'unknown' ||
            usageWindowStatus(row, startedAt).status === 'unreadable'
        )
      // Without the lease, this machine stays out only while another one delivers:
      // a holder whose reader fails must not leave the account unread.
      const yielded =
        leased !== null &&
        !leased.has(resolved.accountRef) &&
        current.length > 0 &&
        current.every(
          (row) => usageWindowStatus(row, startedAt).status !== 'unreadable'
        ) &&
        current.some((row) => startedAt - row.observedAt <= DELIVERY_SECONDS)
      const paused =
        !locked ||
        options.signal?.aborted ||
        configRequired ||
        disabled ||
        !hasDueBucket ||
        yielded
      if (state) await wakeOnSignIn(state)
      const due =
        !state ||
        (scheduled
          ? state.retryAt <= startedAt ||
            resetSinceAttempt(state, current, startedAt)
          : state.lastError?.reason !== 'rate-limited' ||
            state.retryAt <= startedAt)
      if (!paused && due) {
        const timeoutMs = readerTimeoutMs(route.harness)
        const deadline = AbortSignal.timeout(timeoutMs)
        const signal = options.signal
          ? AbortSignal.any([options.signal, deadline])
          : deadline
        const identity = await signedInIdentity(
          route.harness,
          env,
          deps.host.homeDir
        )
        const replaced = Boolean(
          identity && state?.identity && identity !== state.identity
        )
        // The first command is the usage read; a later one only checks the sign-in.
        let command: RunResult | undefined
        const run: typeof deps.run = async (...args) => {
          const output = await deps.run(...args)
          command ??= output
          return output
        }
        const result: UsageRead =
          route.runtime === 't3' &&
          !(resolved.instance?.t3InstanceId && deps.t3Source)
            ? { status: 'unsupported' }
            : await read(
                {
                  harness: route.harness,
                  model: route.model,
                  accountRef: resolved.accountRef,
                  account: resolved.label,
                  confidence: resolved.confidence,
                  env,
                  apiKeyEnv: resolved.instance?.apiKeyEnv,
                  usageSource: resolved.instance?.usageSource,
                  t3InstanceId:
                    route.runtime === 't3'
                      ? resolved.instance?.t3InstanceId
                      : undefined,
                },
                { ...deps, run, now: startedAt, timeoutMs, signal }
              ).catch((error: unknown) => ({
                status: 'failed' as const,
                message:
                  usageErrorMessage(
                    error instanceof Error ? error.message : String(error)
                  ) ?? 'The reader failed',
              }))
        if (!options.signal?.aborted) {
          status = result.status
          const before =
            replaced && state ? { ...state, lastSuccessAt: null } : state
          state = {
            ...readerState(
              before,
              result,
              startedAt,
              command ? readerFailureCause(command) : null
            ),
            identity: identity ?? state?.identity ?? null,
          }
          if (result.status === 'auth-required') {
            // Stamped after the read, so a file the reader rewrote does not wake it.
            const files = signInFiles(route.harness, env)
            state.signIn = { files, stamp: await signInStamp(files) }
          }
          states.set(key, state)
          if (replaced) {
            // Refusals learned for the previous sign-in do not bind the new one.
            const lifted = activeQuotaRefusals(
              routeRecords,
              resolved.accountRef,
              startedAt
            )
              .filter((record) => record.harnessKey === route.harness)
              .map((record): AgentRouteHealth => ({
                ...record,
                status: 'healthy',
                observedByExecutionId: null,
                observedAt: startedAt,
                updatedAt: startedAt,
              }))
            if (options.record)
              for (const record of lifted) await deps.ledger.recordRoute(record)
            routeRecords = [...routeRecords, ...lifted]
          }
          if (
            result.status === 'read' &&
            result.accountRef &&
            result.accountRef !== resolved.accountRef
          ) {
            // The principal was learned on this read. Drop the placeholder so it
            // does not remain a second account beside the real one.
            if (options.record) {
              for (const row of previous) {
                if (row.cleared || row.provenance === 'manual') continue
                readings.push({ ...row, cleared: true, observedAt: startedAt })
              }
            }
            resolved = {
              ...resolved,
              accountRef: result.accountRef,
              confidence: 'high',
            }
            previous = []
          }
          if (result.status === 'read' && options.record) {
            // A readable quota proves the account works again.
            const cleared = await clearAccountRefusal(
              deps.ledger,
              route.harness,
              resolved.accountRef,
              install,
              startedAt,
              options.serverRoutes
            ).catch(() => false)
            if (cleared) routeRecords = await allRouteRecords()
          }
          if (result.status === 'read' && result.detectedPlan) {
            detectedPlans[resolved.accountRef] = result.detectedPlan
          }
          if (
            result.status === 'read' &&
            result.complete !== false &&
            result.rows.length === 0
          )
            verifiedEmptyAt = startedAt
          next = reconcileUsage(previous, result, startedAt, replaced)
          marked = replaced
            ? []
            : unreadableRows(previous, next, state.lastError)
          // A classified execution failure is evidence that the route cannot run
          // until its known reset. Do not let a collector publish an optimistic
          // reading that clears that suspension on the server.
          const learned = activeQuotaRefusals(
            routeRecords,
            resolved.accountRef,
            startedAt
          ).filter(
            (record) =>
              record.harnessKey === route.harness &&
              record.observedByExecutionId &&
              record.resetAt !== null
          )
          readings.push(
            ...next.filter(
              (row) =>
                !learned.some(
                  (record) =>
                    (!record.bucket || record.bucket === row.bucket) &&
                    (row.state === 'available' || row.cleared)
                )
            )
          )
          marks.push(
            ...marked.filter(
              (row) =>
                !learned.some(
                  (record) =>
                    (!record.bucket || record.bucket === row.bucket) &&
                    row.observedAt >= record.observedAt
                )
            )
          )
        }
      }
      // Another machine's good reading stands; this one's older failure is not shown over it.
      if (yielded) state = undefined
      const observedAt = now()
      if (state && state.retryAt > observedAt && Number.isFinite(state.retryAt))
        wakeTimes.push(state.retryAt)
      const merged = mergeRows(previous, next, marked).filter(
        (row) => row.provenance !== 'probed'
      )
      const rows = currentUsageReadings(merged).filter(
        (row) => row.windowKind !== 'successful_turn'
      )
      const quotaRefusals = activeQuotaRefusals(
        routeRecords,
        resolved.accountRef,
        observedAt
      ).filter((record) => record.harnessKey === route.harness)
      const windows = rows.map((row) => {
        const refusal = quotaRefusals.find(
          (record) => !record.bucket || record.bucket === row.bucket
        )
        const needsVerification =
          row.resetsAt !== null && row.resetsAt <= observedAt
        if (!disabled && row.resetsAt !== null && row.resetsAt > observedAt)
          wakeTimes.push(row.resetsAt + RESET_READ_DELAY_SECONDS)
        return {
          ...row,
          ...usageReadingAge(row.observedAt, observedAt),
          freshness: freshness(row.observedAt, observedAt),
          quota: refusal ? ('exhausted' as const) : quotaOf(row, observedAt),
          ...usageWindowStatus(row, observedAt),
          state: refusal
            ? ('exhausted' as const)
            : needsVerification
              ? ('needs-verification' as const)
              : row.state,
          usedPercent: refusal ? 100 : row.usedPercent,
          resetsAt: refusal?.resetAt ?? row.resetsAt,
        }
      })
      const latest = rows.reduce<number | null>(
        (time, row) =>
          time === null ? row.observedAt : Math.max(time, row.observedAt),
        verifiedEmptyAt
      )
      // A one-shot view has no reader state: the marks on the stored rows still say why they are unreadable.
      const unreadable = rows.find(
        (row) =>
          row.unreadableReason &&
          usageWindowStatus(row, observedAt).status === 'unreadable'
      )
      const lastError =
        state?.lastError ??
        (unreadable?.unreadableReason
          ? {
              reason: unreadable.unreadableReason,
              at: unreadable.unreadableAt ?? unreadable.observedAt,
            }
          : null)
      const refusal = accountRefusal(
        routeRecords,
        route.harness,
        resolved.accountRef,
        install
      )
      const health: CollectorHealth =
        state?.health === 'failing' || unreadable
          ? 'failing'
          : paused
            ? 'paused'
            : (state?.health ?? 'paused')
      accounts.push({
        account: resolved.label,
        accountRef: resolved.accountRef,
        harness: route.harness,
        installs: entry.installs,
        status,
        configRequired,
        observedAt: latest,
        authentication: state?.authentication ?? ('unknown' as const),
        lastError,
        ...(state?.message ? { message: state.message } : {}),
        lastSuccessAt: lastError ? (state?.lastSuccessAt ?? latest) : null,
        nextRetryAt:
          state?.lastError &&
          Number.isFinite(state.retryAt) &&
          state.retryAt > 0
            ? state.retryAt
            : null,
        refusal: refusal ? (refusal.detail ?? 'authentication refusal') : null,
        collectorHealth: health,
        freshness: freshness(latest, observedAt),
        quota: quotaRefusals.length
          ? ('exhausted' as const)
          : accountQuota(rows, observedAt),
        ageSeconds:
          latest === null
            ? null
            : usageReadingAge(latest, observedAt).ageSeconds,
        stale:
          latest === null ? null : usageReadingAge(latest, observedAt).stale,
        windows,
        quotaRefusals: quotaRefusals.map((record) => ({
          bucket: record.bucket,
          harness: record.harnessKey,
          resetsAt: record.resetAt,
          error: record.detail,
          observedAt: record.observedAt,
        })),
      })
    }
    if (locked) await saveReaderState(dir, states)
    if (locked && options.record && !options.signal?.aborted) {
      await deps.ledger.record([...readings, ...marks])
      if (Object.keys(detectedPlans).length > 0) {
        detectedPlansChanged = await mergeDetectedPlans(
          deps.host.homeDir,
          detectedPlans
        )
      }
    }
  } finally {
    if (locked) await rm(lock, { force: true })
  }
  return {
    readings,
    detectedPlans,
    detectedPlansChanged,
    /** The earliest retry or reset worth waking for, or null. */
    nextReadAt: wakeTimes.length ? Math.min(...wakeTimes) : null,
    snapshot: { generatedAt: new Date(now() * 1000).toISOString(), accounts },
  }
}

const isoOf = (seconds: number) => new Date(seconds * 1000).toISOString()

/** Why the account's quota is unknown: the reason, the reader's message, and when it last worked and retries. */
function describeLastError(
  { reason, cause, message, at }: NonNullable<ReaderState['lastError']>,
  account: { lastSuccessAt: number | null; nextRetryAt: number | null },
  now: number
): string {
  return [
    `last error ${reason}${cause ? ` (${cause})` : ''}${message ? `: ${message}` : ''} (${isoOf(at)})`,
    `last success ${account.lastSuccessAt === null ? 'never seen' : isoOf(account.lastSuccessAt)}`,
    account.nextRetryAt === null
      ? 'retries at the next collection'
      : account.nextRetryAt <= now
        ? 'retry due now'
        : `next retry ${isoOf(account.nextRetryAt)}`,
  ].join(' · ')
}

type Snapshot = Awaited<ReturnType<typeof collectUsageSnapshot>>['snapshot']

function describeWindow(
  account: Snapshot['accounts'][number],
  window: Snapshot['accounts'][number]['windows'][number]
): string {
  if (window.state === 'needs-verification')
    return account.refusal
      ? `refused: ${account.refusal}`
      : 'needs verification'
  const age = formatResetDuration(window.ageSeconds)
  // A failed read is shown as the error; the number it could not renew is labelled old.
  if (window.status === 'unreadable')
    return `error ${window.reason} · old reading ${formatLimitQuantity(window)}, ${age} old${window.quota === 'exhausted' ? ' · spent until its reset' : ''}`
  return window.quota === 'unknown'
    ? 'unknown'
    : `${formatLimitQuantity(window)} · ${window.quota}`
}

export function formatUsageSnapshot(snapshot: Snapshot): string {
  const now = Math.floor(Date.parse(snapshot.generatedAt) / 1000)
  return [
    `Quota snapshot ${snapshot.generatedAt}`,
    ...snapshot.accounts.flatMap((account) => [
      `${account.account} (${account.harness}) [${account.installs.join(', ') || 'no install'}] · auth ${account.authentication} · quota ${account.quota} · ${account.freshness} · collector ${account.collectorHealth}${account.lastError ? ` · ${describeLastError(account.lastError, account, now)}` : ''}${account.message ? ` · ${account.message}` : ''}${account.refusal ? ` · refused: ${account.refusal}` : ''}${account.configRequired ? ` · set ${account.configRequired}` : ''}`,
      ...account.windows.map(
        (window) =>
          `  ${window.bucket}/${window.windowKind}: ${describeWindow(account, window)} · ${new Date(window.observedAt * 1000).toISOString()} (${formatResetDuration(window.ageSeconds)} ago, ${formatUsageWindowStatus(window, window.observedAt + window.ageSeconds)})`
      ),
    ]),
    ...(snapshot.accounts.length ? [] : ['No accounts found.']),
  ].join('\n')
}
