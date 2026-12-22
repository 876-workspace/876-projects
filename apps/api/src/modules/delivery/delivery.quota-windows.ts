import {
  accountRefResolver,
  mergeFleetAccounts,
  preferUsageReading,
} from '@876/projects/contracts'
import type {
  AccountKind,
  AccountPlanSummary,
  AccountStatus,
  AgentRouteHealth,
  FleetAccount,
  LimitConfidence,
  LimitProvenance,
  LimitState,
  UsageAccountLimits,
  UsageLimitReading,
} from '@876/projects/contracts'
import {
  currentUsageReadings,
  usageReadingAge,
  type UsageUnreadableReason,
} from '@876/projects/usage-ledger'
import {
  fromDbUnixSeconds,
  nullableFromDbUnixSeconds,
} from '../../platform/timestamps.js'
import type { AccountWithInstancesRow } from './delivery.accounts-repository.js'

export type QuotaSnapshotRow = {
  harnessKey: string
  accountRef: string
  bucket: string
  windowKind: string
  windowMinutes: number | null
  scope?: string | null
  rawId?: string | null
  scopeModel: string | null
  unit?: string | null
  used?: number | null
  limit?: number | null
  usedPercent: number | null
  state: string
  cleared?: boolean
  provenance: string
  confidence?: string | null
  resetsAt: bigint | number | null
  observedAt: bigint | number
  receivedAt?: bigint | number | null
  unreadableReason?: string | null
  unreadableAt?: bigint | number | null
  observedOnMachineId: string | null
}

/** Converts a raw database limit snapshot row into the shared quota reading contract. */
export function toUsageLimitReading(
  row: QuotaSnapshotRow,
  now: number
): UsageLimitReading {
  const resetsAt = nullableFromDbUnixSeconds(row.resetsAt)
  return {
    harnessKey: row.harnessKey,
    accountRef: row.accountRef,
    bucket:
      row.harnessKey === 'agy' && row.bucket === 'argon'
        ? 'gemini'
        : row.bucket,
    windowKind: row.windowKind,
    windowMinutes: row.windowMinutes,
    scope: row.scope ?? 'account',
    rawId: row.rawId ?? null,
    scopeModel: row.scopeModel ?? null,
    unit: row.unit ?? null,
    used: row.used ?? null,
    limit: row.limit ?? null,
    usedPercent: row.usedPercent ?? null,
    state: row.state as LimitState,
    ...(row.cleared ? { cleared: true as const } : {}),
    provenance: row.provenance as LimitProvenance,
    confidence: (row.confidence ?? 'medium') as LimitConfidence,
    resetsAt,
    resetsIn: resetsAt === null ? null : Math.max(0, resetsAt - now),
    observedAt: fromDbUnixSeconds(row.observedAt),
    ...(row.receivedAt != null
      ? { receivedAt: fromDbUnixSeconds(row.receivedAt) }
      : {}),
    ...(row.unreadableReason && row.unreadableAt != null
      ? {
          unreadableReason: row.unreadableReason as UsageUnreadableReason,
          unreadableAt: fromDbUnixSeconds(row.unreadableAt),
        }
      : {}),
    observedOnMachineId: row.observedOnMachineId ?? null,
  }
}

export function isWindowExhausted(
  reading: UsageLimitReading,
  now: number
): boolean {
  return (
    reading.state === 'exhausted' &&
    (reading.resetsAt === null
      ? !usageReadingAge(reading.observedAt, now).stale
      : reading.resetsAt > now)
  )
}

function effectiveUsedPercent(reading: UsageLimitReading): number {
  if (reading.usedPercent !== null) return reading.usedPercent
  if (reading.used !== null && reading.limit !== null && reading.limit > 0) {
    return Math.min(100, Math.max(0, (reading.used / reading.limit) * 100))
  }
  return -1
}

function compareReadingsByTightness(
  a: UsageLimitReading,
  b: UsageLimitReading,
  now: number
): number {
  const exhaustedDiff =
    Number(isWindowExhausted(b, now)) - Number(isWindowExhausted(a, now))
  if (exhaustedDiff !== 0) return exhaustedDiff

  const pctDiff = effectiveUsedPercent(b) - effectiveUsedPercent(a)
  if (pctDiff !== 0) return pctDiff

  const aMinutes = a.windowMinutes ?? Number.MAX_SAFE_INTEGER
  const bMinutes = b.windowMinutes ?? Number.MAX_SAFE_INTEGER
  if (aMinutes !== bMinutes) return aMinutes - bMinutes

  const aResetsIn = a.resetsIn ?? Number.MAX_SAFE_INTEGER
  const bResetsIn = b.resetsIn ?? Number.MAX_SAFE_INTEGER
  if (aResetsIn !== bResetsIn) return aResetsIn - bResetsIn

  if (b.observedAt !== a.observedAt) return b.observedAt - a.observedAt
  const bucketCmp = a.bucket.localeCompare(b.bucket)
  if (bucketCmp !== 0) return bucketCmp
  const kindCmp = a.windowKind.localeCompare(b.windowKind)
  if (kindCmp !== 0) return kindCmp
  return (a.scopeModel ?? '').localeCompare(b.scopeModel ?? '')
}

/** Selects the highest-pressure quota window among an account's windows. */
export function selectTightestWindow(
  windows: UsageLimitReading[],
  now: number
): UsageLimitReading | null {
  if (windows.length === 0) return null
  const sorted = [...windows].sort((a, b) =>
    compareReadingsByTightness(a, b, now)
  )
  return sorted[0] ?? null
}

function dedupeSnapshotsByWindow(
  snapshots: QuotaSnapshotRow[],
  now: number
): UsageLimitReading[] {
  const latest = new Map<string, UsageLimitReading>()
  for (const snap of snapshots) {
    const reading = toUsageLimitReading(snap, now)
    const key = `${reading.harnessKey}\0${reading.accountRef}\0${reading.bucket}\0${reading.windowKind}\0${reading.scopeModel ?? ''}`
    const prev = latest.get(key)
    latest.set(key, prev ? preferUsageReading(prev, reading, now) : reading)
  }
  return currentUsageReadings([...latest.values()])
}

type AccountSummaryGroup = {
  accountRef: string
  aliasRefs?: string[]
  label: string
  displayName: string | null
  providerKey: string
  kind: AccountKind
  planLabel: string | null
  plan: AccountPlanSummary | null
  status: AccountStatus
  machines: string[]
  installs: { machineId: string; harnessKey: string; configLocation: string }[]
  duplicateLabels?: string[]
  tightestWindow: UsageLimitReading | null
  suspendedModels: string[]
  stale: boolean
  nextAvailableAt: number | null
  windows: UsageLimitReading[]
}

function computeNextAvailableAt(params: {
  windows: UsageLimitReading[]
  routes: AgentRouteHealth[]
  now: number
}): number | null {
  const accountBlockedWithoutReset = params.routes.some(
    (route) =>
      !route.bucket &&
      !route.model &&
      (route.resetAt === null || route.resetAt <= params.now)
  )
  if (accountBlockedWithoutReset) return null

  // Within a single bucket/scope, all exhausted windows and suspensions must clear
  // (max); across independent buckets or models, the earliest to clear frees a route (min).
  const maxResetByScope = new Map<string, number | null>()
  const recordBlocker = (scopeKey: string, resetAt: number | null) => {
    const existing = maxResetByScope.get(scopeKey)
    if (existing === null) return
    if (resetAt !== null && resetAt > params.now) {
      maxResetByScope.set(
        scopeKey,
        existing === undefined ? resetAt : Math.max(existing, resetAt)
      )
    } else {
      maxResetByScope.set(scopeKey, null)
    }
  }

  for (const window of params.windows) {
    if (!isWindowExhausted(window, params.now)) continue
    const scopeKey = `${window.harnessKey}\0${window.bucket}\0${window.scopeModel ?? ''}`
    recordBlocker(scopeKey, window.resetsAt)
  }
  for (const route of params.routes) {
    const scopeKey = route.bucket
      ? `${route.harnessKey}\0${route.bucket}\0`
      : `${route.harnessKey}\0\0${route.model ?? ''}`
    recordBlocker(scopeKey, route.resetAt)
  }

  const knownResets = [...maxResetByScope.values()].filter(
    (value): value is number => value !== null
  )
  return knownResets.length > 0 ? Math.min(...knownResets) : null
}

const ORPHAN_READING_MAX_AGE_SECONDS = 24 * 60 * 60

function buildGroupedAccounts(params: {
  accounts: AccountWithInstancesRow[]
  snapshots: QuotaSnapshotRow[]
  suspendedRoutes?: AgentRouteHealth[]
  plansById?: ReadonlyMap<string, AccountPlanSummary>
  includeEmptyAccounts: boolean
  includeDisabled?: boolean
  /** Leaves out references that have readings but no account row and nothing recent. */
  dropOrphanReadings?: boolean
  now: number
}): AccountSummaryGroup[] {
  // One account can be stored under its full reference and a shortened one.
  const resolve = accountRefResolver([
    ...params.accounts,
    ...params.snapshots,
    ...(params.suspendedRoutes ?? []).flatMap((route) =>
      route.accountRef ? [{ accountRef: route.accountRef }] : []
    ),
  ])
  const aliases = new Map<string, Set<string>>()
  const canonical = (accountRef: string, providerKey?: string) => {
    const full = resolve(accountRef, providerKey)
    if (full !== accountRef)
      aliases.set(full, (aliases.get(full) ?? new Set()).add(accountRef))
    return full
  }

  const accountsByRef = new Map<string, AccountWithInstancesRow[]>()
  // The row stored under the full reference leads its account.
  const rows = params.accounts
    .map((row) => ({
      ...row,
      accountRef: canonical(row.accountRef, row.providerKey),
      shortened: resolve(row.accountRef, row.providerKey) !== row.accountRef,
    }))
    .sort((a, b) => Number(a.shortened) - Number(b.shortened))
  for (const account of rows) {
    const list = accountsByRef.get(account.accountRef)
    if (list) list.push(account)
    else accountsByRef.set(account.accountRef, [account])
  }

  const windowsByRef = new Map<string, UsageLimitReading[]>()
  const snapshots = params.snapshots.map((row) => ({
    ...row,
    accountRef: canonical(row.accountRef),
  }))
  for (const reading of dedupeSnapshotsByWindow(snapshots, params.now)) {
    const list = windowsByRef.get(reading.accountRef)
    if (list) list.push(reading)
    else windowsByRef.set(reading.accountRef, [reading])
  }

  const routesByRef = new Map<string, AgentRouteHealth[]>()
  for (const original of params.suspendedRoutes ?? []) {
    const route =
      original.harnessKey === 'agy' && original.bucket === 'argon'
        ? { ...original, bucket: 'gemini' }
        : original
    if (route.status !== 'suspended' || !route.accountRef) continue
    const accountRef = canonical(route.accountRef)
    const list = routesByRef.get(accountRef)
    if (list) list.push(route)
    else routesByRef.set(accountRef, [route])
  }

  const refs = new Set<string>()
  for (const ref of windowsByRef.keys()) refs.add(ref)
  if (params.includeEmptyAccounts) {
    for (const account of rows) refs.add(account.accountRef)
    for (const ref of routesByRef.keys()) refs.add(ref)
  }

  const groups: AccountSummaryGroup[] = []
  for (const accountRef of refs) {
    const matchingAccounts = accountsByRef.get(accountRef) ?? []
    const account = matchingAccounts[0]
    if (
      matchingAccounts.length > 0 &&
      matchingAccounts.every((row) => row.status === 'disabled') &&
      !params.includeDisabled
    )
      continue
    const windows = [...(windowsByRef.get(accountRef) ?? [])].sort((a, b) =>
      compareReadingsByTightness(a, b, params.now)
    )
    if (
      params.dropOrphanReadings &&
      !account &&
      windows.length > 0 &&
      windows.every(
        (window) =>
          params.now - window.observedAt > ORPHAN_READING_MAX_AGE_SECONDS
      )
    )
      continue
    const routes = (routesByRef.get(accountRef) ?? []).filter(
      (route) =>
        route.reason !== 'quota' ||
        !windows.some(
          (window) =>
            window.harnessKey === route.harnessKey &&
            (!route.bucket || window.bucket === route.bucket) &&
            window.state === 'available' &&
            window.observedAt > route.observedAt
        )
    )

    const label = account?.label ?? accountRef
    const described = <K extends 'displayName' | 'planLabel' | 'planId'>(
      field: K
    ) => matchingAccounts.find((row) => row[field])?.[field] ?? null
    const planId = described('planId')
    const providerKey =
      account?.providerKey ??
      windows[0]?.harnessKey ??
      routes[0]?.harnessKey ??
      'unknown'
    const kind = (account?.kind ?? 'subscription') as AccountKind

    const installsByKey = new Map<
      string,
      { machineId: string; harnessKey: string; configLocation: string }
    >()
    for (const row of matchingAccounts) {
      for (const inst of row.instances ?? []) {
        const key = `${inst.machineId}\0${inst.harnessKey}\0${inst.configLocation}`
        if (!installsByKey.has(key)) {
          installsByKey.set(key, {
            machineId: inst.machineId,
            harnessKey: inst.harnessKey,
            configLocation: inst.configLocation,
          })
        }
      }
    }
    const installs = [...installsByKey.values()].sort(
      (a, b) =>
        a.machineId.localeCompare(b.machineId) ||
        a.harnessKey.localeCompare(b.harnessKey) ||
        a.configLocation.localeCompare(b.configLocation)
    )

    // D02: An account's machines are only the machines with an install for it;
    // quota windows observed on another machine (e.g. a collector) never add it.
    const machines = [...new Set(installs.map((inst) => inst.machineId))].sort()

    const distinctAccountLabels = [
      ...new Set(
        matchingAccounts
          .map((row) => row.label.trim())
          .filter((value) => value.length > 0)
      ),
    ].sort()
    const duplicateLocations = new Set<string>()
    const locationsByMachineHarness = new Map<string, string[]>()
    for (const inst of installs) {
      const mhKey = `${inst.machineId}\0${inst.harnessKey}`
      const list = locationsByMachineHarness.get(mhKey)
      if (list) list.push(inst.configLocation)
      else locationsByMachineHarness.set(mhKey, [inst.configLocation])
    }
    for (const locations of locationsByMachineHarness.values()) {
      if (locations.length > 1) {
        for (const loc of locations) duplicateLocations.add(loc)
      }
    }
    const duplicateLabels =
      distinctAccountLabels.length > 1
        ? distinctAccountLabels
        : duplicateLocations.size > 1
          ? [...duplicateLocations].sort()
          : []

    const suspendedModels = [
      ...new Set(
        routes.map(
          (route) => route.model ?? (route.bucket ? `* (${route.bucket})` : '*')
        )
      ),
    ].sort()

    const hasExhaustedWindow = windows.some((w) =>
      isWindowExhausted(w, params.now)
    )
    const hasSuspendedRoute = routes.length > 0
    let status: AccountStatus
    if (account?.status === 'disabled') {
      status = 'disabled'
    } else if (hasSuspendedRoute || account?.status === 'suspended') {
      status = 'suspended'
    } else if (
      hasExhaustedWindow ||
      (windows.length === 0 && account?.status === 'exhausted')
    ) {
      status = 'exhausted'
    } else {
      status = 'active'
    }

    const latestObservedAt =
      windows.length > 0 ? Math.max(...windows.map((w) => w.observedAt)) : null
    const stale =
      latestObservedAt === null
        ? kind !== 'api'
        : usageReadingAge(latestObservedAt, params.now).stale

    const nextAvailableAt =
      hasExhaustedWindow || hasSuspendedRoute
        ? computeNextAvailableAt({ windows, routes, now: params.now })
        : null

    groups.push({
      accountRef,
      ...(aliases.has(accountRef)
        ? { aliasRefs: [...aliases.get(accountRef)!] }
        : {}),
      label,
      displayName: described('displayName'),
      providerKey,
      kind,
      planLabel: described('planLabel'),
      plan: (planId ? params.plansById?.get(planId) : null) ?? null,
      status,
      machines,
      installs,
      ...(duplicateLabels.length > 0 ? { duplicateLabels } : {}),
      tightestWindow: windows[0] ?? null,
      suspendedModels,
      stale,
      nextAvailableAt,
      windows,
    })
  }

  return groups.sort(
    (a, b) =>
      a.label.localeCompare(b.label) || a.accountRef.localeCompare(b.accountRef)
  )
}

/** Builds the account-grouped fleet status section including machines, staleness, and route suspensions. */
export function buildFleetAccounts(params: {
  accounts: AccountWithInstancesRow[]
  snapshots: QuotaSnapshotRow[]
  suspendedRoutes: AgentRouteHealth[]
  plansById?: ReadonlyMap<string, AccountPlanSummary>
  includeDisabled?: boolean
  now: number
}): FleetAccount[] {
  return mergeFleetAccounts(
    buildGroupedAccounts({
      ...params,
      includeEmptyAccounts: true,
      dropOrphanReadings: true,
    }),
    params.now
  )
}

/** Builds account-grouped quota limit summaries for eight76 usage. */
export function buildUsageAccountLimits(params: {
  accounts: AccountWithInstancesRow[]
  snapshots: QuotaSnapshotRow[]
  now: number
}): UsageAccountLimits[] {
  return buildGroupedAccounts({
    accounts: params.accounts,
    snapshots: params.snapshots,
    includeEmptyAccounts: false,
    now: params.now,
  }).map((group) => ({
    accountRef: group.accountRef,
    label: group.label,
    providerKey: group.providerKey,
    kind: group.kind,
    status: group.status,
    tightestWindow: group.tightestWindow,
    windows: group.windows,
  }))
}
