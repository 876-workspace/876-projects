import {
  formatLimitQuantity,
  formatResetDuration,
  type FleetAccount,
  type FleetStatus,
  type Machine,
  type UsageLimitReading,
} from '@876/projects/contracts'
import { usageReadingAge } from '@876/projects/usage-ledger'

/** Pressure at or above this percentage is shown as high, as in the fleet text. */
export const HIGH_PRESSURE_PERCENT = 10

const GIB = 1024 ** 3

export function formatGiB(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return 'Unknown'
  return `${(bytes / GIB).toFixed(bytes >= 10 * GIB ? 0 : 1)} GB`
}

export function formatMb(mb: number): string {
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`
}

/** `90s`, `4m`, `1h20m` for a duration in milliseconds. */
export function formatMs(ms: number): string {
  if (!(ms > 0)) return 'None'
  return formatResetDuration(Math.round(ms / 1000))
}

/** `07:12Z` for a unix time in seconds. */
export function formatUtcClock(seconds: number): string {
  return `${new Date(seconds * 1000).toISOString().slice(11, 16)}Z`
}

export type MachineStateLabel = 'Offline' | 'Draining' | 'Online'

/** Offline wins: a machine that stopped reporting is not draining, it is gone. */
export function machineStateLabel(
  machine: Pick<Machine, 'online' | 'draining'>
): MachineStateLabel {
  if (!machine.online) return 'Offline'
  return machine.draining ? 'Draining' : 'Online'
}

export type CapacityView = {
  /** Share of memory in use, 0-100, or null when no snapshot was sent. */
  usedPercent: number | null
  availableBytes: number | null
  totalBytes: number | null
  pressure: number | null
  pressureLabel: 'High' | 'Low' | 'Unknown'
}

export function capacityView(machine: Machine): CapacityView {
  const snapshot = machine.snapshot
  if (!snapshot)
    return {
      usedPercent: null,
      availableBytes: null,
      totalBytes: machine.facts?.totalMemoryBytes ?? null,
      pressure: null,
      pressureLabel: 'Unknown',
    }
  const total = snapshot.totalMemoryBytes
  const available = snapshot.availableMemoryBytes
  const pressure =
    snapshot.memoryPressure === null && snapshot.cpuPressure === null
      ? null
      : Math.max(snapshot.memoryPressure ?? 0, snapshot.cpuPressure ?? 0)
  return {
    usedPercent:
      total > 0
        ? Math.min(100, Math.max(0, Math.round((1 - available / total) * 100)))
        : null,
    availableBytes: available,
    totalBytes: total,
    pressure,
    pressureLabel:
      pressure === null
        ? 'Unknown'
        : pressure >= HIGH_PRESSURE_PERCENT
          ? 'High'
          : 'Low',
  }
}

export function diskView(machine: Machine): {
  usedPercent: number | null
  freeBytes: number | null
  totalBytes: number | null
  alert: boolean
} {
  const total =
    machine.snapshot?.diskTotalBytes ?? machine.facts?.diskTotalBytes ?? null
  const free =
    machine.snapshot?.diskFreeBytes ?? machine.facts?.diskFreeBytes ?? null
  const usedPercent =
    total !== null && free !== null && total > 0
      ? Math.round((1 - free / total) * 100)
      : (machine.cleanup?.diskUsedPercent ?? null)
  return {
    usedPercent,
    freeBytes: free,
    totalBytes: total,
    alert: machine.cleanup?.diskAlert ?? false,
  }
}

/** Machine label for an id, falling back to the id so a row never goes blank. */
export function machineLabel(
  machines: readonly Pick<Machine, 'id' | 'label'>[],
  id: string
): string {
  return machines.find((machine) => machine.id === id)?.label ?? id
}

// ---- Quota -----------------------------------------------------------------

export type BucketState = 'available' | 'exhausted' | 'unknown'

/** Derive the current state from the dated observation and its reset. */
export function bucketState(
  reading: UsageLimitReading,
  now: number
): { state: BucketState; inferred: boolean } {
  const resetPassed =
    reading.state === 'exhausted' &&
    reading.resetsAt !== null &&
    reading.resetsAt <= now
  if (resetPassed) return { state: 'unknown', inferred: true }
  const stillBlocked =
    reading.state === 'exhausted' &&
    reading.resetsAt !== null &&
    reading.resetsAt > now
  if (usageReadingAge(reading.observedAt, now).stale && !stillBlocked)
    return { state: 'unknown', inferred: false }
  return { state: reading.state, inferred: false }
}

export type BucketView = {
  key: string
  bucket: string
  state: BucketState
  /** `5-hour` or `weekly`, with a leading `~` when the window length is inferred. */
  window: string
  usage: string
  /** Seconds until the reset, or null when none is known. */
  resetsIn: number | null
  resetCountdown: string | null
  provenance: string
  stale: boolean
}

export function windowLabel(
  reading: Pick<
    UsageLimitReading,
    'windowKind' | 'windowMinutes' | 'provenance'
  >
): string {
  const kind = reading.windowKind
    .replace(/_/g, ' ')
    .replace(/^five hour$/, '5-hour')
  return reading.windowMinutes === null || reading.provenance === 'inferred'
    ? `~${kind}`
    : kind
}

export function bucketView(
  reading: UsageLimitReading,
  now: number
): BucketView {
  const { state, inferred } = bucketState(reading, now)
  const resetsIn =
    reading.resetsAt !== null
      ? Math.max(0, reading.resetsAt - now)
      : reading.resetsIn
  const showReset = state === 'exhausted' && resetsIn !== null
  return {
    key: `${reading.harnessKey}/${reading.bucket}/${reading.scopeModel ?? ''}/${reading.windowKind}/${reading.rawId ?? ''}`,
    bucket: `${reading.harnessKey}/${reading.bucket}`,
    state,
    window: windowLabel(
      inferred ? { ...reading, provenance: 'inferred' } : reading
    ),
    usage: formatLimitQuantity(reading),
    resetsIn: showReset ? resetsIn : null,
    resetCountdown: showReset ? formatResetDuration(resetsIn!) : null,
    provenance: inferred ? 'inferred' : reading.provenance,
    stale: usageReadingAge(reading.observedAt, now).stale,
  }
}

export function accountIsStale(account: FleetAccount, now: number): boolean {
  if (account.stale) return true
  if (account.windows.length === 0) return account.kind !== 'api'
  const latest = Math.max(...account.windows.map((row) => row.observedAt))
  return usageReadingAge(latest, now).stale
}

export type Availability =
  | { kind: 'now' }
  | { kind: 'unverified' }
  | { kind: 'at'; at: number }
  | { kind: 'unknown' }
  | { kind: 'signed-out' }

/** When the given windows of one account let work run again. */
export function availabilityOf(
  windows: readonly UsageLimitReading[],
  now: number
): Availability {
  const blocked = windows.filter(
    (row) =>
      row.state === 'exhausted' &&
      (row.resetsAt === null
        ? !usageReadingAge(row.observedAt, now).stale
        : row.resetsAt > now)
  )
  if (blocked.length === 0)
    return windows.some((row) => bucketState(row, now).state === 'unknown')
      ? { kind: 'unverified' }
      : { kind: 'now' }
  // A bucket opens when its last window resets; the account opens with its first bucket.
  const perScope = new Map<string, number | null>()
  for (const row of blocked) {
    const key = `${row.harnessKey}\0${row.bucket}\0${row.scopeModel ?? ''}`
    const previous = perScope.get(key)
    if (row.resetsAt === null || previous === null) perScope.set(key, null)
    else
      perScope.set(
        key,
        previous === undefined ? row.resetsAt : Math.max(previous, row.resetsAt)
      )
  }
  const known = [...perScope.values()].filter(
    (value): value is number => value !== null
  )
  return known.length > 0
    ? { kind: 'at', at: Math.min(...known) }
    : { kind: 'unknown' }
}

export type FamilyAvailability = {
  family: string
  entries: { account: string; availability: Availability }[]
  /** `claude-sonnet: now on claude2; agy at 18:42Z` */
  text: string
}

/**
 * "Next available" per model family. A family is a model named by a window's
 * scope; accounts whose windows name no model count under their harness.
 * Blanket (account-scope) windows apply to every family of that account.
 */
export function nextAvailableByFamily(
  fleet: Pick<FleetStatus, 'accounts' | 'suspendedRoutes'>,
  now: number
): FamilyAvailability[] {
  const families = new Map<
    string,
    { account: string; availability: Availability }[]
  >()
  const add = (family: string, account: string, availability: Availability) => {
    const list = families.get(family) ?? []
    list.push({ account, availability })
    families.set(family, list)
  }
  for (const account of fleet.accounts) {
    const signedOut = fleet.suspendedRoutes.some(
      (route) =>
        route.status === 'suspended' &&
        route.reason === 'auth' &&
        route.accountRef === account.accountRef
    )
    const modelNames = new Set(
      account.windows
        .map((row) => row.scopeModel)
        .filter((name): name is string => Boolean(name))
    )
    const blanket = account.windows.filter((row) => !row.scopeModel)
    const harnesses = new Set(account.windows.map((row) => row.harnessKey))
    const names =
      modelNames.size > 0
        ? [...modelNames]
        : harnesses.size > 0
          ? [...harnesses]
          : [account.providerKey]
    for (const name of names) {
      const scoped = account.windows.filter((row) => row.scopeModel === name)
      const availability: Availability = signedOut
        ? { kind: 'signed-out' }
        : account.status === 'exhausted' && account.windows.length === 0
          ? { kind: 'unknown' }
          : availabilityOf(
              scoped.length > 0
                ? [...blanket, ...scoped]
                : blanket.length > 0
                  ? blanket
                  : account.windows,
              now
            )
      add(name, account.label, availability)
    }
  }
  const rank = (entry: { availability: Availability }) =>
    entry.availability.kind === 'now'
      ? 0
      : entry.availability.kind === 'unverified'
        ? 1
        : entry.availability.kind === 'at'
          ? 2 + entry.availability.at / 1e12
          : entry.availability.kind === 'unknown'
            ? 3
            : 4
  return [...families.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([family, entries]) => {
      const sorted = [...entries].sort((a, b) => rank(a) - rank(b))
      const now_ = sorted.filter((entry) => entry.availability.kind === 'now')
      const rest = sorted.filter((entry) => entry.availability.kind !== 'now')
      const parts = [
        now_.length
          ? `now on ${now_.map((entry) => entry.account).join(', ')}`
          : null,
        ...rest.map((entry) =>
          entry.availability.kind === 'unverified'
            ? `${entry.account} unverified`
            : entry.availability.kind === 'at'
              ? `${entry.account} at ${formatUtcClock(entry.availability.at)}`
              : entry.availability.kind === 'signed-out'
                ? `${entry.account} signed out`
                : `${entry.account} reset unknown`
        ),
      ].filter((part): part is string => part !== null)
      return { family, entries: sorted, text: `${family}: ${parts.join('; ')}` }
    })
}
