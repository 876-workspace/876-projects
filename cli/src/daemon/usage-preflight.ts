import type { AgentRouteHealth } from '@876/projects/route-health'
import { buildRouteHealthScopeKey } from '@876/projects/route-health'
import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'
import type { ProjectsClient } from '@876/projects'
import { join } from 'node:path'

import type { HostEnvironment } from '../env.js'
import { OperationLease, resolveLockHttp } from './operation-lock.js'
import {
  createBucketMap,
  readBucketOverrides,
  suspectBucketPairs,
  type BucketMap,
} from './buckets.js'
import { resolveProfileAccount } from './accounts.js'
import { type T3UsageWindowSource } from './usage-readers.js'
import { isRouteSuspended, type LaunchProfileEntry } from './profiles.js'
import {
  bucketStatus,
  normalizeLedgerRow,
  type BucketStatus,
  type LedgerRow,
  UsageLedger,
} from './usage-ledger.js'
import {
  probeBucket,
  readHarnessUsage,
  ProbeBudget,
  type ProbeLock,
  type ProbeTokens,
  type RunCommand,
  type RunResult,
  type UsageSubject,
  spawnRunner,
  localProbeLock,
} from './usage-probe.js'

export const AUTH_CHECK_TIMEOUT_MS = 10_000

const binaryOf = (harness: string): string =>
  (HARNESS_LAUNCH_PROFILES as Record<string, { binaries: string[] }>)[harness]
    ?.binaries[0] ?? harness

/** Built-in login status command for a harness when a profile sets no `authCheck`. */
export function getHarnessAuthCheckCommand(harness: string): string[] | null {
  const bin = binaryOf(harness)
  switch (harness) {
    case 'codex':
      return [bin, 'login', 'status']
    case 'claude':
      return [bin, 'auth', 'status']
    case 'agy':
      return [bin, 'models']
    case 'opencode':
      return [bin, 'auth', 'list']
    case 'command-code':
      return [bin, 'status']
    default:
      return null
  }
}

function authCheckSucceeded(
  harness: string,
  explicit: boolean,
  checked: RunResult | null | undefined
): boolean {
  if (!checked || checked.exitCode !== 0 || checked.timedOut) return false
  if (explicit) return true
  if (harness === 'claude') {
    const trimmed = checked.stdout.trim()
    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed) as { loggedIn?: unknown }
        if (parsed.loggedIn === false) return false
      } catch {
        // Non-JSON output falls back to exit status.
      }
    }
  }
  if (harness === 'opencode') {
    const text = `${checked.stdout}\n${checked.stderr}`
    if (
      /\b0\s+credentials\b/i.test(text) &&
      !/\b[1-9]\d*\s+(?:credentials?|environment)\b/i.test(text)
    ) {
      return false
    }
  }
  return true
}

export type UsageCandidate = {
  name: string
  profile: LaunchProfileEntry
  accountRef?: string
  accountLabel?: string
}

/** The ledger's label for a profile's account: its `account`, else the harness itself. */
export const usageAccountLabel = (profile: LaunchProfileEntry): string =>
  profile.account ?? profile.harness

export type UsageStepDeps = {
  ledger: UsageLedger
  buckets?: BucketMap
  host: HostEnvironment
  run: RunCommand
  budget: ProbeBudget
  lock: ProbeLock
  suspendedRoutes?: AgentRouteHealth[]
  /** Routes freshly refused by the harness itself during this launch/retry. */
  freshRefusals?: AgentRouteHealth[]
  /** Unix seconds. */
  now: number
  log?: (message: string) => void
  onTokens?: (tokens: ProbeTokens) => void | Promise<void>
  recoverAuth?: (candidate: UsageCandidate, route: AgentRouteHealth) => Promise<boolean>
  machineId?: string
  t3Source?: T3UsageWindowSource
  fetch?: typeof fetch
  /** Tests replace the reader and the probe. */
  reader?: typeof readHarnessUsage
  probe?: typeof probeBucket
}

type Verdict = {
  candidate: UsageCandidate
  account: string
  bucket: string
  outcome: 'go' | 'unverified' | 'exhausted' | 'auth'
  status: BucketStatus | null
  /** Where an exhausted candidate reopens, when known. */
  resetsAt: number | null
  windowKind: string | null
  windowInferred: boolean
}

export type UsageStepResult =
  | {
      ok: true
      chosen: UsageCandidate
      /** `chose claude2 (agy* claude exhausted)` when an earlier candidate was refused. */
      chose: string | null
      /** No reading answered; the launch goes ahead on trust. */
      unverified: boolean
    }
  | { ok: false; reason: 'auth' | 'quota'; message: string; details: Record<string, unknown> }

export function formatDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60))
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours >= 48) return `${Math.floor(hours / 24)}d${hours % 24}h`
  return `${hours}h${minutes % 60}m`
}

/** `18:42Z` within six hours, else the full UTC time. */
export function formatReset(epoch: number, now: number): string {
  const iso = new Date(epoch * 1000).toISOString()
  return epoch - now < 6 * 3600
    ? `${iso.slice(11, 16)}Z`
    : `${iso.slice(0, 16)}Z`
}

const windowText = (verdict: Verdict) =>
  verdict.windowKind
    ? `${verdict.bucket}, ${verdict.windowKind}${verdict.windowInferred ? '~' : ''}`
    : verdict.bucket

function verdictLine(verdict: Verdict, width: number, now: number): string {
  const head = `  ${verdict.account.padEnd(width)} (${windowText(verdict)})`
  if (verdict.outcome === 'auth')
    return `${head}  signed out (next launch re-checks login)`
  return verdict.resetsAt === null
    ? `${head}  exhausted, reset unknown`
    : `${head}  exhausted, resets ${formatReset(verdict.resetsAt, now)} (in ${formatDuration(verdict.resetsAt - now)})`
}

/** One line per candidate the preflight refused, the accounts free now, and what to do. */
export function formatNoQuota(
  model: string,
  refused: readonly Verdict[],
  available: readonly { account: string; model: string; info: string }[],
  alternatives: readonly string[],
  now: number
): string {
  const width = Math.max(...refused.map((verdict) => verdict.account.length))
  const grouped = new Map<string, { accounts: string[]; model: string; info: string }>()
  for (const entry of available) {
    const key = `${entry.model}|${entry.info}`
    const group = grouped.get(key) ?? { accounts: [], model: entry.model, info: entry.info }
    if (!group.accounts.includes(entry.account)) group.accounts.push(entry.account)
    grouped.set(key, group)
  }
  const free = [...grouped.values()].map(
    (group) =>
      `${group.accounts.join('/')} ${group.model}${group.info ? ` (${group.info})` : ''}`
  )
  const soonest = refused
    .filter((verdict) => verdict.resetsAt !== null)
    .sort((a, b) => a.resetsAt! - b.resetsAt!)[0]
  const authAccounts = [
    ...new Set(
      refused
        .filter((verdict) => verdict.outcome === 'auth')
        .map((verdict) => verdict.account)
    ),
  ]
  const authGuidance = authAccounts.length
    ? `sign in to ${authAccounts.join(' / ')} (next launch re-checks login and clears the suspension)`
    : null
  const wait = authGuidance
    ? soonest
      ? `wait ${formatDuration(soonest.resetsAt! - now)} for ${soonest.account}, or ${authGuidance}`
      : authGuidance
    : soonest
      ? `wait ${formatDuration(soonest.resetsAt! - now)} for ${soonest.account}`
      : 'no reset time is known'
  const next = alternatives.length
    ? `${wait}, or delegate with target ${alternatives.slice(0, 3).join(' / ')}.`
    : `${wait}, or add another account.`
  return [
    `876-no-quota: ${model}`,
    ...refused.map((verdict) => verdictLine(verdict, width, now)),
    `available now: ${free.length ? free.join(', ') : 'none'}`,
    `next: ${next}`,
  ].join('\n')
}

function chooseLine(chosen: UsageCandidate, refused: readonly Verdict[]): string {
  const groups = new Map<string, { harness: string; accounts: Set<string>; bucket: string }>()
  for (const verdict of refused) {
    const key = `${verdict.candidate.profile.harness}|${verdict.bucket}`
    const group = groups.get(key) ?? {
      harness: verdict.candidate.profile.harness,
      accounts: new Set<string>(),
      bucket: verdict.bucket,
    }
    group.accounts.add(verdict.account)
    groups.set(key, group)
  }
  const refusedText = [...groups.values()]
    .map(
      (group) =>
        `${group.accounts.size > 1 ? `${group.harness}*` : [...group.accounts][0]} ${group.bucket}`
    )
    .join(', ')
  return `chose ${chosen.accountLabel ?? usageAccountLabel(chosen.profile)} (${refusedText} exhausted)`
}

async function evaluate(
  candidate: UsageCandidate,
  deps: UsageStepDeps,
  buckets: BucketMap,
  rows: LedgerRow[]
): Promise<Verdict> {
  const { profile } = candidate
  const resolvedInfo =
    candidate.accountRef &&
    candidate.accountLabel &&
    !(profile.runtime === 't3' && deps.t3Source)
      ? null
      : await resolveProfileAccount(deps.host, profile)
  const account =
    candidate.accountLabel ?? resolvedInfo?.label ?? usageAccountLabel(profile)
  const accountRef =
    candidate.accountRef ?? resolvedInfo?.accountRef ?? account
  const bucket = buckets.bucketOf(profile.harness, profile.model)
  const scope = {
    harnessKey: profile.harness,
    accountRef,
    bucket,
    model: profile.model,
  }
  const verdict = (
    outcome: Verdict['outcome'],
    status: BucketStatus | null,
    extra: Partial<Verdict> = {}
  ): Verdict => ({
    candidate,
    account,
    bucket,
    outcome,
    status,
    resetsAt: status?.state === 'exhausted' ? status.resetsAt : null,
    windowKind: status?.state === 'exhausted' ? status.windowKind : null,
    windowInferred:
      status?.state === 'exhausted' ? status.windowInferred : false,
    ...extra,
  })
  const auth = async (evidence: string) => {
    const scopeKey = buildRouteHealthScopeKey({
      harnessKey: profile.harness,
      accountRef,
      model: null,
      bucket: null,
    })
    await deps.ledger.recordRoute({
      id: `local:${scopeKey}`,
      scopeKey,
      harnessKey: profile.harness,
      accountRef,
      model: null,
      bucket: null,
      status: 'suspended',
      reason: 'auth',
      resetAt: null,
      detail: evidence,
      observedAt: deps.now,
      observedByExecutionId: null,
      createdAt: deps.now,
      updatedAt: deps.now,
    })
    return verdict('auth', null)
  }

  let status = bucketStatus(rows, scope, deps.now)
  const freshRefusals = deps.freshRefusals ?? []
  if (freshRefusals.length) {
    const normalizedFresh = freshRefusals.map((route) =>
      route.resetAt !== null && route.resetAt <= deps.now
        ? { ...route, resetAt: null, observedAt: deps.now }
        : { ...route, observedAt: deps.now }
    )
    const freshRefusal = isRouteSuspended(
      profile.harness,
      accountRef,
      profile.model,
      normalizedFresh,
      deps.now,
      buckets
    )
    if (freshRefusal.suspended && freshRefusal.record) {
      const original = freshRefusals.find(
        (route) => route.scopeKey === freshRefusal.record!.scopeKey
      )
      return verdict(
        freshRefusal.record.reason === 'auth' ? 'auth' : 'exhausted',
        status.state === 'exhausted' ? status : null,
        {
          resetsAt:
            original?.resetAt ??
            (status.state === 'exhausted' ? status.resetsAt : null),
          windowKind: status.windowKind,
          windowInferred: status.windowInferred,
        }
      )
    }
  }
  const suspension = isRouteSuspended(
    profile.harness,
    accountRef,
    profile.model,
    deps.suspendedRoutes ?? [],
    deps.now,
    buckets
  )
  if (
    suspension.suspended &&
    suspension.record?.reason === 'auth' &&
    !(await deps.recoverAuth?.(candidate, suspension.record))
  )
    return verdict('auth', status.state === 'exhausted' ? status : null, {
      resetsAt: suspension.record.resetAt,
      windowKind: status.windowKind,
      windowInferred: status.windowInferred,
    })

  // Recorded quota is a hint, never a refusal (PROJ-169): an exhausted record
  // or a quota-suspended route is read or probed live; only a fresh refusal
  // stops the launch, and no answer launches on trust.
  const quotaSuspended =
    suspension.suspended &&
    suspension.record?.reason !== 'auth' &&
    !(
      status.state === 'available' &&
      status.observedAt !== null &&
      suspension.record !== undefined &&
      status.observedAt > suspension.record.observedAt
    )
  const recordedExhausted = status.state === 'exhausted' || quotaSuspended
  if (!recordedExhausted && status.settled) return verdict('go', status)
  const freshSince = deps.now
  // The runtime of a T3 profile owns its own readings; nothing local can ask
  // unless a T3 usage window source is provided.
  if (profile.runtime === 't3' && !deps.t3Source) {
    return verdict('unverified', status)
  }

  const subject: UsageSubject = {
    harness: profile.harness,
    accountRef,
    account,
    model: profile.model,
    env: profile.env ?? {},
    ...(resolvedInfo?.instance?.apiKeyEnv
      ? { apiKeyEnv: resolvedInfo.instance.apiKeyEnv }
      : {}),
    ...(resolvedInfo?.instance?.t3InstanceId
      ? { t3InstanceId: resolvedInfo.instance.t3InstanceId }
      : {}),
    ...(resolvedInfo ? { confidence: resolvedInfo.confidence } : {}),
  }
  const read = deps.reader ?? readHarnessUsage
  const reading = await read(subject, {
    host: deps.host,
    run: deps.run,
    buckets,
    now: deps.now,
    machineId: deps.machineId,
    t3Source: deps.t3Source,
    fetch: deps.fetch,
  }).catch(() => null)
  if (reading && !Array.isArray(reading)) return auth(reading.auth)
  if (reading) {
    await deps.ledger.record(reading)
    // Judge on this reading alone; older records are only hints.
    status = bucketStatus(reading, scope, deps.now)
    if (status.state === 'exhausted') return verdict('exhausted', status)
    if (status.settled) return verdict('go', status)
  }
  const probeStartedAt = Date.now()
  const outcome = await (deps.probe ?? probeBucket)(subject, bucket, {
    host: deps.host,
    run: deps.run,
    ledger: deps.ledger,
    budget: deps.budget,
    lock: deps.lock,
    buckets,
    now: () => deps.now + Math.floor((Date.now() - probeStartedAt) / 1000),
    onTokens: deps.onTokens,
  }).catch(() => ({ kind: 'failed' as const, evidence: 'probe failed' }))
  if (outcome.kind === 'auth') {
    return auth(outcome.evidence)
  }
  if (outcome.kind === 'available') return verdict('go', status)
  if (outcome.kind === 'exhausted' || outcome.kind === 'shared') {
    status = bucketStatus(
      outcome.rows.filter((row) => row.observedAt >= freshSince),
      scope,
      deps.now
    )
    return status.state === 'exhausted'
      ? verdict('exhausted', status)
      : verdict('go', status)
  }
  return verdict('unverified', status)
}

/**
 * The usage step of the preflight: for each candidate in order, ask whether its
 * account has quota in its bucket now. A reader answers first, then a reset time
 * already known, then a budgeted probe. Recorded exhaustion is only a hint: it
 * is checked live, and only a fresh refusal (or missing sign-in) rejects a
 * candidate. The first candidate that passes wins; when none passes, the
 * launch is refused.
 */
export async function runUsageStep(
  input: {
    candidates: readonly UsageCandidate[]
    /** Every profile on the machine, for naming the accounts free now. */
    profiles?: Readonly<Record<string, LaunchProfileEntry>>
  },
  deps: UsageStepDeps
): Promise<UsageStepResult> {
  const startedAt = Date.now()
  const initialNow = deps.now
  const buckets = deps.buckets ?? createBucketMap()
  let rows = await deps.ledger.read()
  const routes = new Map<string, AgentRouteHealth>()
  for (const route of [...deps.suspendedRoutes ?? [], ...await deps.ledger.routes()]) {
    const previous = routes.get(route.scopeKey)
    if (!previous || route.observedAt >= previous.observedAt) routes.set(route.scopeKey, route)
  }
  const rawRecoverAuth = deps.recoverAuth
  const authRecoveryAttempts = new Map<string, boolean>()
  const recoverAuthOnce: UsageStepDeps['recoverAuth'] = rawRecoverAuth
    ? async (candidate, route) => {
        const scopeKey =
          route.scopeKey ??
          buildRouteHealthScopeKey({
            harnessKey: route.harnessKey,
            accountRef: route.accountRef,
            model: route.model,
            bucket: route.bucket,
          })
        const prior = authRecoveryAttempts.get(scopeKey)
        if (prior !== undefined) return prior
        const recovered = await rawRecoverAuth(candidate, route)
        authRecoveryAttempts.set(scopeKey, recovered)
        if (recovered) {
          for (const updated of await deps.ledger.routes()) {
            routes.set(updated.scopeKey, updated)
          }
          const current = routes.get(scopeKey)
          if (current?.status === 'suspended') {
            routes.set(scopeKey, {
              ...current,
              status: 'healthy',
              reason: null,
              resetAt: null,
              detail: null,
            })
          }
          deps = { ...deps, suspendedRoutes: [...routes.values()] }
        }
        return recovered
      }
    : undefined
  deps = {
    ...deps,
    suspendedRoutes: [...routes.values()],
    recoverAuth: recoverAuthOnce,
  }
  for (const scope of new Set(rows.map((row) => JSON.stringify([row.harnessKey, row.accountRef])))) {
    const resets = rows.filter((row) => JSON.stringify([row.harnessKey, row.accountRef]) === scope && row.state === 'exhausted' && row.resetsAt !== null && row.resetsAt > deps.now)
      .map((row) => ({ bucket: row.bucket, resetsAt: row.resetsAt! }))
    for (const [a, b] of suspectBucketPairs(resets))
      deps.log?.(`bucket-map-suspect: ${scope} ${a} and ${b} reset within 2 s of each other`)
  }

  const resolvedAccounts = new Map<
    LaunchProfileEntry,
    { accountRef: string; label: string }
  >()
  const refOf = (profile: LaunchProfileEntry, explicit?: string) =>
    explicit ?? resolvedAccounts.get(profile)?.accountRef ?? usageAccountLabel(profile)
  const labelOf = (profile: LaunchProfileEntry, explicit?: string) =>
    explicit ?? resolvedAccounts.get(profile)?.label ?? usageAccountLabel(profile)
  for (const candidate of input.candidates) {
    if (!resolvedAccounts.has(candidate.profile)) {
      const info = await resolveProfileAccount(deps.host, candidate.profile)
      resolvedAccounts.set(candidate.profile, {
        accountRef: candidate.accountRef ?? info.accountRef,
        label: candidate.accountLabel ?? info.label,
      })
    }
  }
  for (const profile of Object.values(input.profiles ?? {})) {
    if (!resolvedAccounts.has(profile)) {
      const info = await resolveProfileAccount(deps.host, profile)
      resolvedAccounts.set(profile, {
        accountRef: info.accountRef,
        label: info.label,
      })
    }
  }

  const freshRefusals = deps.freshRefusals ?? []
  const normalizedFreshRefusals = freshRefusals.map((route) =>
    route.resetAt !== null && route.resetAt <= deps.now
      ? { ...route, resetAt: null, observedAt: deps.now }
      : { ...route, observedAt: deps.now }
  )
  const classified = input.candidates.map((candidate, index) => {
    const profile = candidate.profile
    const accountRef = refOf(profile, candidate.accountRef)
    const bucket = buckets.bucketOf(profile.harness, profile.model)
    const status = bucketStatus(
      rows,
      { harnessKey: profile.harness, accountRef, bucket, model: profile.model },
      deps.now
    )
    const suspension = isRouteSuspended(
      profile.harness,
      accountRef,
      profile.model,
      deps.suspendedRoutes,
      deps.now,
      buckets
    )
    const freshRefused = isRouteSuspended(
      profile.harness,
      accountRef,
      profile.model,
      normalizedFreshRefusals,
      deps.now,
      buckets
    ).suspended
    const authSuspended =
      suspension.suspended && suspension.record?.reason === 'auth'
    const quotaSuspended =
      suspension.suspended &&
      suspension.record?.reason !== 'auth' &&
      !(
        status.state === 'available' &&
        status.observedAt !== null &&
        suspension.record !== undefined &&
        status.observedAt > suspension.record.observedAt
      )
    const recordedExhausted =
      !authSuspended && (status.state === 'exhausted' || quotaSuspended)
    // PROJ-169 ordering: known-available (0), then unknown (1), then recorded-exhausted (2).
    // Auth-suspended and freshly-refused routes come last.
    const tier =
      freshRefused || authSuspended
        ? 3
        : recordedExhausted
          ? 2
          : status.settled
            ? 0
            : 1
    return {
      candidate,
      index,
      accountRef,
      bucket,
      status,
      recordedExhausted,
      freshRefused,
      tier,
    }
  })
  const ordered = [...classified].sort(
    (a, b) => a.tier - b.tier || a.index - b.index
  )
  const refusedEntries: Array<{ index: number; verdict: Verdict }> = []
  for (const entry of ordered) {
    deps = { ...deps, now: initialNow + Math.floor((Date.now() - startedAt) / 1000) }
    const resolvedCandidate: UsageCandidate = {
      ...entry.candidate,
      accountRef: entry.accountRef,
      accountLabel: labelOf(entry.candidate.profile, entry.candidate.accountLabel),
    }
    const verdict = await evaluate(resolvedCandidate, deps, buckets, rows)
    if (verdict.outcome === 'go' || verdict.outcome === 'unverified') {
      const evaluatedIndices = new Set(refusedEntries.map((item) => item.index))
      const passedOver: Verdict[] = [
        ...refusedEntries.map((item) => item.verdict),
        ...classified
          .filter(
            (earlier) =>
              earlier.index < entry.index &&
              !evaluatedIndices.has(earlier.index) &&
              (earlier.recordedExhausted || earlier.freshRefused)
          )
          .map((earlier) => ({
            candidate: {
              ...earlier.candidate,
              accountRef: earlier.accountRef,
              accountLabel: labelOf(
                earlier.candidate.profile,
                earlier.candidate.accountLabel
              ),
            },
            account: labelOf(
              earlier.candidate.profile,
              earlier.candidate.accountLabel
            ),
            bucket: earlier.bucket,
            outcome: 'exhausted' as const,
            status:
              earlier.status.state === 'exhausted' ? earlier.status : null,
            resetsAt:
              earlier.status.state === 'exhausted'
                ? earlier.status.resetsAt
                : null,
            windowKind:
              earlier.status.state === 'exhausted'
                ? earlier.status.windowKind
                : null,
            windowInferred:
              earlier.status.state === 'exhausted'
                ? earlier.status.windowInferred
                : false,
          })),
      ]
      return {
        ok: true,
        chosen: resolvedCandidate,
        chose: passedOver.length
          ? chooseLine(resolvedCandidate, passedOver)
          : entry.index !== 0
            ? `chose ${resolvedCandidate.accountLabel} (recent quota reading)`
            : null,
        unverified: verdict.outcome === 'unverified',
      }
    }
    refusedEntries.push({ index: entry.index, verdict })
    rows = await deps.ledger.read()
    for (const route of await deps.ledger.routes()) routes.set(route.scopeKey, route)
    deps = { ...deps, suspendedRoutes: [...routes.values()] }
  }
  const refused = refusedEntries
    .sort((a, b) => a.index - b.index)
    .map((item) => item.verdict)

  // Accounts free now come from what the ledger already knows; nothing is probed for them.
  const refusedAccounts = new Set(
    refused.map(
      (verdict) =>
        `${refOf(verdict.candidate.profile, verdict.candidate.accountRef)}|${verdict.bucket}`
    )
  )
  const available: { account: string; model: string; info: string }[] = []
  const alternatives: string[] = []
  for (const [name, profile] of Object.entries(input.profiles ?? {})) {
    const account = labelOf(profile)
    const accountRef = refOf(profile)
    const bucket = buckets.bucketOf(profile.harness, profile.model)
    if (refusedAccounts.has(`${accountRef}|${bucket}`)) continue
    const suspended = isRouteSuspended(
      profile.harness,
      accountRef,
      profile.model,
      deps.suspendedRoutes ?? [],
      deps.now,
      buckets
    ).suspended
    const status = bucketStatus(
      rows,
      { harnessKey: profile.harness, accountRef, bucket, model: profile.model },
      deps.now
    )
    if (suspended || !status.settled || status.state === 'exhausted') continue
    available.push({
      account,
      model: profile.model,
      info:
        status.usedPercent !== null && status.windowKind
          ? `${status.windowKind} ${Math.round(status.usedPercent)}% used`
          : '',
    })
    alternatives.push(name)
  }
  const first = input.candidates[0]!
  return {
    ok: false,
    reason: refused.every((verdict) => verdict.outcome === 'auth') ? 'auth' : 'quota',
    message: formatNoQuota(first.profile.model, refused, available, alternatives, deps.now),
    details: {
      model: first.profile.model,
      refused: refused.map((verdict) => ({
        account: verdict.account,
        bucket: verdict.bucket,
        window: verdict.windowKind,
        windowInferred: verdict.windowInferred,
        outcome: verdict.outcome,
        resetsAt: verdict.resetsAt,
      })),
      alternatives,
    },
  }
}

/** One cache and outbox per home; shared API reads have a 30-second TTL. */
export function createUsageDependencies(input: {
  host: HostEnvironment
  machineId: string
  projects?: ProjectsClient
  organizationId?: string
  executionId?: string
  lock?: ProbeLock
  run?: RunCommand
  log?: (message: string) => void
  t3Source?: T3UsageWindowSource
  fetch?: typeof fetch
}): Omit<UsageStepDeps, 'now' | 'suspendedRoutes'> {
  const { projects, organizationId, host } = input
  const run = input.run ?? spawnRunner(host)
  const ledger = new UsageLedger({
    homeDir: host.homeDir,
      readRemote:
        projects && organizationId
          ? async () => {
              const result = await projects.delivery.fleet.retrieve(
                organizationId,
                { signal: AbortSignal.timeout(3000) }
              )
              return (
                result.data?.accounts?.flatMap((account) =>
                  account.windows.map(
                    ({
                      resetsIn: _resetsIn,
                      observedOnMachineId: _machineId,
                      ...window
                    }) => normalizeLedgerRow(window)
                  )
                ) ?? null
              )
            }
          : undefined,
      writeRemote:
        projects && organizationId
          ? async (rows) => {
              for (let i = 0; i < rows.length; i += 50) {
                const result = await projects.delivery.usage.recordLimits(
                  organizationId,
                  {
                    snapshots: rows
                      .slice(i, i + 50)
                      .map((row) => ({
                        ...row,
                        observedOnMachineId: input.machineId,
                      })),
                  },
                  { signal: AbortSignal.timeout(5000) }
                )
                if (result.error) return false
              }
              return true
            }
          : undefined,
      writeRouteRemote:
        projects && organizationId
          ? async (route) => {
              const result = await projects.delivery.routeHealth.upsert(
                organizationId,
                {
                  harnessKey: route.harnessKey,
                  accountRef: route.accountRef,
                  model: route.model,
                  bucket: route.bucket,
                  status: route.status,
                  reason: route.reason,
                  resetAt: route.resetAt,
                  detail: route.detail,
                  observedAt: route.observedAt,
                  observedByExecutionId:
                    route.observedByExecutionId ?? undefined,
                },
                { signal: AbortSignal.timeout(5000) }
              )
              return !result.error
            }
          : undefined,
  })
  const local = localProbeLock(host.homeDir)
  return {
    host, run, ledger,
    buckets: createBucketMap(readBucketOverrides(host.homeDir)),
    budget: new ProbeBudget(join(host.homeDir, '.876', 'daemon', 'probe-budget.json')),
    // Never substitute a local lock for an unavailable shared lock while online.
    lock: input.lock ?? { acquire: async (scope, ttl) => {
      if (!ledger.remoteAvailable) return local.acquire(scope, ttl)
      const holderExecutionId = input.executionId ?? process.env.PROJECTS_EXECUTION_ID
      if (!holderExecutionId) return null
      const http = await resolveLockHttp(host.homeDir)
      if (!http) return null
      const result = await OperationLease.acquire(http, {
        scope, holderExecutionId, machineId: input.machineId, ttlSeconds: Math.ceil(ttl / 1000),
      })
      if (result.error) return result.error.code.startsWith('network/') ? local.acquire(scope, ttl) : null
      return { fencingToken: result.data.fencingToken, release: async () => { await result.data.release() } }
    } },
    machineId: input.machineId,
    t3Source: input.t3Source,
    fetch: input.fetch,
    log: input.log,
    recoverAuth: async ({ profile }, route) => {
      const explicit = Boolean(profile.authCheck?.length)
      if (!explicit && profile.runtime === 't3') return false
      const command = explicit
        ? profile.authCheck!
        : getHarnessAuthCheckCommand(profile.harness)
      if (!command?.length) return false
      const checked = await run(command, {
        env: profile.env ?? {},
        timeoutMs: AUTH_CHECK_TIMEOUT_MS,
      }).catch(() => null)
      if (!authCheckSucceeded(profile.harness, explicit, checked)) return false
      const recoveredAt = Math.max(
        Math.floor(Date.now() / 1000),
        route.observedAt ?? 0
      )
      const scopeKey =
        route.scopeKey ??
        buildRouteHealthScopeKey({
          harnessKey: route.harnessKey,
          accountRef: route.accountRef,
          model: route.model,
          bucket: route.bucket,
        })
      await ledger.recordRoute({
        ...route,
        id: route.id ?? `local:${scopeKey}`,
        scopeKey,
        status: 'healthy',
        reason: null,
        resetAt: null,
        detail: null,
        observedAt: recoveredAt,
        createdAt: route.createdAt ?? recoveredAt,
        updatedAt: recoveredAt,
      })
      return true
    },
    onTokens: input.executionId && projects && organizationId ? async (tokens) => {
      await projects.delivery.usage.record(organizationId, input.executionId!, { observations: [{
        ...tokens, source: 'probe', sourceEventId: `probe:${crypto.randomUUID()}`,
        quality: 'reported', observedAt: Math.floor(Date.now() / 1000),
      }] })
    } : undefined,
  }
}
