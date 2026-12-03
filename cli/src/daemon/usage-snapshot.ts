import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'

import { daemonPaths } from '@876/projects/agent-daemon'
import {
  currentUsageReadings,
  formatLimitQuantity,
  formatResetDuration,
  usageReadingAge,
} from '@876/projects/usage-ledger'

import { expandConfigLocation, missingAccountConfig, resolveProfileAccount } from './accounts.js'
import { acquireLock } from './lock.js'
import { accountInstance } from './observer.js'
import { readProfilesConfig, type LaunchProfileEntry } from './profiles.js'
import { isLiveReading, mergeRows, rowKey, type LedgerRow } from './usage-ledger.js'
import { readHarnessUsage, type UsageRead } from './usage-collector.js'
import type { UsageReaderDeps } from './usage-preflight.js'

export const USAGE_REFRESH_MS = 5 * 60_000
const REFRESH_SECONDS = USAGE_REFRESH_MS / 1000
const MAX_BACKOFF_SECONDS = 60 * 60
const READER_TIMEOUT_MS: Record<string, number> = {
  agy: 15_000, claude: 15_000, codex: 20_000, openrouter: 10_000,
}
const nowSeconds = () => Math.floor(Date.now() / 1000)

export function usageRefreshDelay(random = Math.random): number {
  return Math.round(USAGE_REFRESH_MS * (0.9 + random() * 0.2))
}

type Authentication = 'authenticated' | 'auth-required' | 'unknown'
type CollectorHealth = 'healthy' | 'failing' | 'unsupported' | 'paused'
type Quota = 'available' | 'exhausted' | 'unknown'
type Freshness = 'fresh' | 'aging' | 'stale'

type ReaderState = {
  authentication: Authentication
  health: Exclude<CollectorHealth, 'paused'>
  failures: number
  retryAt: number
}
export type UsageReaderState = Map<string, ReaderState>

export function profileEnvironment(profile: LaunchProfileEntry, home: string): Record<string, string> {
  const env = { ...profile.env }
  env.HOME = expandConfigLocation(env.HOME?.trim() || home, home)
  if (profile.harness === 'claude') {
    env.CLAUDE_CONFIG_DIR = expandConfigLocation(env.CLAUDE_CONFIG_DIR?.trim() || join(env.HOME, '.claude'), home)
  }
  if (profile.harness === 'codex') {
    env.CODEX_HOME = expandConfigLocation(env.CODEX_HOME?.trim() || join(env.HOME, '.codex'), home)
  }
  return env
}

function readerState(previous: ReaderState | undefined, result: UsageRead, now: number): ReaderState {
  switch (result.status) {
    case 'read': return { authentication: 'authenticated', health: 'healthy', failures: 0, retryAt: 0 }
    case 'auth-required': return { authentication: 'auth-required', health: 'healthy', failures: 0, retryAt: Infinity }
    case 'unsupported': return { authentication: 'unknown', health: 'unsupported', failures: 0, retryAt: Infinity }
    case 'failed': {
      const failures = (previous?.failures ?? 0) + 1
      return {
        authentication: previous?.authentication ?? 'unknown',
        health: 'failing',
        failures,
        retryAt: now + Math.min(MAX_BACKOFF_SECONDS, REFRESH_SECONDS * 2 ** (failures - 1)),
      }
    }
  }
}

function freshness(observedAt: number | null, now: number): Freshness {
  if (observedAt === null) return 'stale'
  const { ageSeconds, stale } = usageReadingAge(observedAt, now)
  return stale ? 'stale' : ageSeconds <= REFRESH_SECONDS ? 'fresh' : 'aging'
}

function quotaOf(row: LedgerRow, now: number): Quota {
  if (row.resetsAt !== null && row.resetsAt <= now) return 'unknown'
  if (row.state === 'exhausted' && row.resetsAt !== null) return 'exhausted'
  return freshness(row.observedAt, now) === 'stale' ? 'unknown' : row.state
}

function accountQuota(rows: readonly LedgerRow[], now: number): Quota {
  const exhausted = rows.filter((row) => row.scopeModel === null && quotaOf(row, now) === 'exhausted')
  if (rows.some((row) => quotaOf(row, now) === 'available' &&
    !exhausted.some((spent) => spent.bucket === row.bucket))) return 'available'
  return rows.length && rows.every((row) => exhausted.some((spent) => spent.bucket === row.bucket))
    ? 'exhausted' : 'unknown'
}

function deferredBuckets(rows: readonly LedgerRow[], now: number): Set<string> {
  return new Set(rows.filter((row) =>
    row.scopeModel === null && row.state === 'exhausted' &&
    row.resetsAt !== null && row.resetsAt > now + REFRESH_SECONDS
  ).map((row) => row.bucket))
}

/** A complete read supersedes previous windows, including windows it no longer reports. */
function reconcileUsage(previous: readonly LedgerRow[], result: UsageRead, now: number): LedgerRow[] {
  if (result.status !== 'read') return result.status === 'failed' ? result.rows ?? [] : []
  if (result.complete === false) return result.rows
  const returned = new Set(result.rows.map(rowKey))
  return [
    ...result.rows,
    ...previous.filter((row) => !row.cleared && row.provenance !== 'manual' &&
      row.observedAt <= now && !returned.has(rowKey(row))
    ).map((row): LedgerRow => ({
      ...row, cleared: true, observedAt: now, used: null, limit: null, usedPercent: null, resetsAt: null,
    })),
  ]
}

export async function collectUsageSnapshot(deps: UsageReaderDeps, options: {
  now?: () => number
  signal?: AbortSignal
  profiles?: Record<string, LaunchProfileEntry>
  readerState?: UsageReaderState
  runtimeDir?: string
  record?: boolean
  reuseFresh?: boolean
} = {}) {
  const now = options.now ?? nowSeconds
  const profiles = options.profiles ?? (await readProfilesConfig(deps.host)).profiles
  const groups = new Map<string, {
    profiles: string[]
    profile: LaunchProfileEntry
    resolved: Awaited<ReturnType<typeof resolveProfileAccount>>
    env: Record<string, string>
    location: string | null
    configRequired: string | null
    canRead: boolean
  }>()
  for (const [name, profile] of Object.entries(profiles)) {
    const env = profileEnvironment(profile, deps.host.homeDir)
    const configRequired = await missingAccountConfig(deps.host, profile)
    const resolved = await resolveProfileAccount(deps.host, { ...profile, env }, { readOnly: true })
    const location = accountInstance(profile.harness, env, deps.host.homeDir)
    const key = JSON.stringify([profile.harness, resolved.accountRef,
      resolved.confidence === 'low' ? location : null])
    const existing = groups.get(key)
    const canRead = !configRequired && (profile.runtime !== 't3' ||
      Boolean(resolved.instance?.t3InstanceId && deps.t3Source))
    const entry = { profiles: [...existing?.profiles ?? [], name], profile, resolved, env, location, configRequired, canRead }
    if (!existing || (!existing.canRead && canRead)) groups.set(key, entry)
    else existing.profiles.push(name)
  }

  const read = deps.reader ?? readHarnessUsage
  // Only a recording refresh takes leases: a status view reads what the ledger holds.
  let leased: Set<string> | null = null
  if (options.record && deps.lease && !options.signal?.aborted)
    leased = await deps.lease(
      [...new Set([...groups.values()].map((entry) => entry.resolved.accountRef))],
      options.signal
    ).catch(() => null)
  const readings: LedgerRow[] = []
  const accounts = []
  const dir = options.runtimeDir ?? daemonPaths(deps.host.homeDir, process.env).dir
  const lock = join(dir, 'usage-reader.lock')
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const locked = !options.signal?.aborted && await acquireLock(lock)
  try {
    const cached = await deps.ledger.cached()
    for (const entry of groups.values()) {
      const { profile, resolved, env, configRequired } = entry
      const previous = cached.filter((row) => row.harnessKey === profile.harness && row.accountRef === resolved.accountRef)
      const key = JSON.stringify([profile.harness, resolved.accountRef, entry.location, resolved.instance?.t3InstanceId])
      const startedAt = now()
      let state = options.readerState?.get(key)
      let status: UsageRead['status'] | 'paused' = 'paused'
      let next: LedgerRow[] = []
      let verifiedEmptyAt: number | null = null
      const disabled = resolved.account?.status === 'disabled'
      const current = currentUsageReadings(previous).filter(isLiveReading)
      const deferred = options.readerState || options.reuseFresh ? deferredBuckets(current, startedAt) : new Set<string>()
      const hasDueBucket = !current.length || current.some((row) =>
        !deferred.has(row.bucket) &&
        (!options.reuseFresh || freshness(row.observedAt, startedAt) !== 'fresh' || quotaOf(row, startedAt) === 'unknown')
      )
      // Another machine holds this account's lease: it reads, this one does not.
      const heldElsewhere = leased !== null && !leased.has(resolved.accountRef)
      const paused = !locked || options.signal?.aborted || configRequired || disabled || !hasDueBucket || heldElsewhere
      if (!paused && (state?.retryAt ?? 0) <= startedAt) {
        const timeoutMs = READER_TIMEOUT_MS[profile.harness] ?? 15_000
        const deadline = AbortSignal.timeout(timeoutMs)
        const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline
        const result: UsageRead = profile.runtime === 't3' && !(resolved.instance?.t3InstanceId && deps.t3Source)
          ? { status: 'unsupported' }
          : await read({
              harness: profile.harness, model: profile.model, accountRef: resolved.accountRef,
              account: resolved.label, confidence: resolved.confidence, env,
              apiKeyEnv: resolved.instance?.apiKeyEnv,
              t3InstanceId: profile.runtime === 't3' ? resolved.instance?.t3InstanceId : undefined,
            }, { ...deps, now: startedAt, timeoutMs, signal }).catch(() => ({ status: 'failed' as const }))
        if (!options.signal?.aborted) {
          status = result.status
          state = readerState(state, result, now())
          options.readerState?.set(key, state)
          if (result.status === 'read' && result.complete !== false && result.rows.length === 0)
            verifiedEmptyAt = startedAt
          next = reconcileUsage(previous, result, startedAt)
          // Status commands return the whole account. Keep held buckets' last
          // observation unless a complete response drops a window entirely.
          const known = new Set(previous.filter((row) => !row.cleared).map(rowKey))
          next = next.filter((row) =>
            row.cleared || !deferred.has(row.bucket) || !known.has(rowKey(row))
          )
          readings.push(...next)
        }
      }
      const observedAt = now()
      const merged = mergeRows(previous, next).filter((row) => row.provenance !== 'probed')
      const rows = currentUsageReadings(merged).filter((row) => row.windowKind !== 'successful_turn')
      const windows = rows.map((row) => {
        const needsVerification = row.resetsAt !== null && row.resetsAt <= observedAt
        return {
          ...row, ...usageReadingAge(row.observedAt, observedAt),
          freshness: freshness(row.observedAt, observedAt), quota: quotaOf(row, observedAt),
          state: needsVerification ? 'needs-verification' as const : row.state,
        }
      })
      const latest = rows.reduce<number | null>((time, row) =>
        time === null ? row.observedAt : Math.max(time, row.observedAt), verifiedEmptyAt)
      const health: CollectorHealth = paused ? 'paused' : state?.health ?? 'paused'
      accounts.push({
        account: resolved.label, accountRef: resolved.accountRef, harness: profile.harness,
        profiles: entry.profiles, status, configRequired, observedAt: latest,
        authentication: state?.authentication ?? 'unknown' as const,
        collectorHealth: health, freshness: freshness(latest, observedAt), quota: accountQuota(rows, observedAt),
        ageSeconds: latest === null ? null : usageReadingAge(latest, observedAt).ageSeconds,
        stale: latest === null ? null : usageReadingAge(latest, observedAt).stale,
        windows,
      })
    }
    if (locked && options.record && !options.signal?.aborted) await deps.ledger.record(readings)
  } finally {
    if (locked) await rm(lock, { force: true })
  }
  return {
    readings,
    snapshot: { generatedAt: new Date(now() * 1000).toISOString(), accounts },
  }
}

export function formatUsageSnapshot(snapshot: Awaited<ReturnType<typeof collectUsageSnapshot>>['snapshot']): string {
  return [
    `Quota snapshot ${snapshot.generatedAt}`,
    ...snapshot.accounts.flatMap((account) => [
      `${account.account} (${account.harness}) [${account.profiles.join(', ')}] · auth ${account.authentication} · quota ${account.quota} · ${account.freshness} · collector ${account.collectorHealth}${account.configRequired ? ` · set ${account.configRequired}` : ''}`,
      ...account.windows.map((window) => {
        const reading = window.state === 'needs-verification'
          ? 'needs verification'
          : `${formatLimitQuantity(window)} · ${window.quota}`
        return `  ${window.bucket}/${window.windowKind}: ${reading} · ${new Date(window.observedAt * 1000).toISOString()} (${formatResetDuration(window.ageSeconds)} ago, ${window.freshness})`
      }),
    ]),
    ...(snapshot.accounts.length ? [] : ['No launch profiles configured.']),
  ].join('\n')
}
