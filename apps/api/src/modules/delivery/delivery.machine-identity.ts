/**
 * Canonical machine registry identity (PROJ-246).
 *
 * A physical host can accumulate multiple rows in `projects_machines` when its
 * `~/.876/machine-id` is regenerated, when a legacy backfilled row (null
 * `osFingerprint`) predates enrollment, or after an enrollment is revoked.
 * Historical rows stay in the table because runtime bindings reference them
 * with `ON DELETE RESTRICT`, so registry reads collapse duplicates to one
 * canonical row per physical machine and roll aliased IDs onto it.
 */

export type MachineIdentityRow = {
  id: string
  label: string
  osFingerprint?: string | null
  lastHeartbeatAt: bigint | null
  sampledAt?: bigint | null
  updatedAt?: bigint | null
  createdAt?: bigint | null
  enrollments?: readonly { revokedAt: bigint | null }[]
}

/** Returns the newer of two optional Unix-second timestamps, or null. */
export function latestTimestamp(
  a: bigint | null | undefined,
  b: bigint | null | undefined
): bigint | null {
  if (a == null) return b ?? null
  if (b == null) return a
  return a >= b ? a : b
}

const MACHINE_ONLINE_TTL_SECONDS = 180

/** Whether the machine reported within the last three minutes. */
export function isMachineOnline(
  row: Pick<MachineIdentityRow, 'sampledAt' | 'lastHeartbeatAt'>,
  now: number
): boolean {
  const freshAt = latestTimestamp(row.lastHeartbeatAt, row.sampledAt)
  return freshAt !== null && now - Number(freshAt) <= MACHINE_ONLINE_TTL_SECONDS
}

/** Extracts live Execution IDs and PIDs from a Machine's `observedProcesses` JSON. */
export function observedProcessIds(observedProcesses: unknown): {
  executionIds: Set<string>
  pids: Set<number>
} {
  const executionIds = new Set<string>()
  const pids = new Set<number>()
  if (!Array.isArray(observedProcesses)) return { executionIds, pids }
  for (const process of observedProcesses) {
    if (!process || typeof process !== 'object' || Array.isArray(process))
      continue
    const record = process as { executionId?: unknown; pid?: unknown }
    if (typeof record.executionId === 'string' && record.executionId)
      executionIds.add(record.executionId)
    if (typeof record.pid === 'number' && Number.isInteger(record.pid))
      pids.add(record.pid)
  }
  return { executionIds, pids }
}

/** True when a machine had enrollments and every one of them has been revoked. */
export function isRevokedMachine(
  row: Pick<MachineIdentityRow, 'enrollments'>
): boolean {
  return Boolean(
    row.enrollments &&
      row.enrollments.length > 0 &&
      row.enrollments.every((enrollment) => enrollment.revokedAt !== null)
  )
}

function hasActiveEnrollment(
  row: Pick<MachineIdentityRow, 'enrollments'>
): boolean {
  return Boolean(
    row.enrollments?.some((enrollment) => enrollment.revokedAt === null)
  )
}

function compareBigIntDesc(
  a: bigint | null | undefined,
  b: bigint | null | undefined
): number {
  const left = a ?? -1n
  const right = b ?? -1n
  if (left === right) return 0
  return left > right ? -1 : 1
}

function comparePreference<T extends MachineIdentityRow>(
  a: T,
  b: T,
  isOnline: (row: T) => boolean
): number {
  const revokedDiff = Number(isRevokedMachine(a)) - Number(isRevokedMachine(b))
  if (revokedDiff !== 0) return revokedDiff

  const onlineDiff = Number(isOnline(b)) - Number(isOnline(a))
  if (onlineDiff !== 0) return onlineDiff

  const enrolledDiff =
    Number(hasActiveEnrollment(b)) - Number(hasActiveEnrollment(a))
  if (enrolledDiff !== 0) return enrolledDiff

  const fpDiff =
    Number(Boolean(b.osFingerprint)) - Number(Boolean(a.osFingerprint))
  if (fpDiff !== 0) return fpDiff

  const heartbeatDiff = compareBigIntDesc(a.lastHeartbeatAt, b.lastHeartbeatAt)
  if (heartbeatDiff !== 0) return heartbeatDiff

  const sampleDiff = compareBigIntDesc(a.sampledAt, b.sampledAt)
  if (sampleDiff !== 0) return sampleDiff

  const updatedDiff = compareBigIntDesc(a.updatedAt, b.updatedAt)
  if (updatedDiff !== 0) return updatedDiff

  const createdDiff = compareBigIntDesc(a.createdAt, b.createdAt)
  if (createdDiff !== 0) return createdDiff

  return a.id.localeCompare(b.id)
}

export type CanonicalMachinesResult<T extends MachineIdentityRow> = {
  machines: T[]
  /** Maps every superseded, backfilled or revoked machine ID to its canonical ID. */
  aliasToCanonical: Map<string, string>
}

export function canonicalizeMachines<T extends MachineIdentityRow>(
  rows: readonly T[],
  options: {
    isOnline: (row: T) => boolean
    /** Machine IDs that still own open work and must not vanish when no successor exists. */
    keepIds?: ReadonlySet<string>
  }
): CanonicalMachinesResult<T> {
  const { isOnline, keepIds } = options
  const aliasToCanonical = new Map<string, string>()

  const active: T[] = []
  const revoked: T[] = []
  for (const row of rows) {
    if (isRevokedMachine(row)) revoked.push(row)
    else active.push(row)
  }

  // 1. Collapse non-revoked rows sharing a physical osFingerprint.
  const byFingerprint = new Map<string, T[]>()
  const withoutFingerprint: T[] = []
  for (const row of active) {
    if (row.osFingerprint) {
      const list = byFingerprint.get(row.osFingerprint)
      if (list) list.push(row)
      else byFingerprint.set(row.osFingerprint, [row])
    } else {
      withoutFingerprint.push(row)
    }
  }

  const keptWithFingerprint: T[] = []
  for (const group of byFingerprint.values()) {
    if (group.length === 1) {
      keptWithFingerprint.push(group[0]!)
      continue
    }
    // Always collapse duplicates that share both osFingerprint and label.
    const byLabel = new Map<string, T[]>()
    for (const row of group) {
      const list = byLabel.get(row.label)
      if (list) list.push(row)
      else byLabel.set(row.label, [row])
    }
    const labelWinners: T[] = []
    for (const sameLabel of byLabel.values()) {
      const sorted = [...sameLabel].sort((a, b) =>
        comparePreference(a, b, isOnline)
      )
      const winner = sorted[0]!
      labelWinners.push(winner)
      for (const loser of sorted.slice(1)) {
        aliasToCanonical.set(loser.id, winner.id)
      }
    }
    if (labelWinners.length === 1) {
      keptWithFingerprint.push(labelWinners[0]!)
      continue
    }
    // Different labels on the same OS fingerprint: keep multiple only when
    // multiple distinct labels are online simultaneously; collapse offline
    // predecessors onto the best winner.
    const sortedWinners = [...labelWinners].sort((a, b) =>
      comparePreference(a, b, isOnline)
    )
    const primary = sortedWinners[0]!
    const onlineWinners = sortedWinners.filter((row) => isOnline(row))
    if (onlineWinners.length <= 1) {
      keptWithFingerprint.push(primary)
      for (const loser of sortedWinners.slice(1)) {
        aliasToCanonical.set(loser.id, primary.id)
      }
    } else {
      for (const candidate of sortedWinners) {
        if (isOnline(candidate)) keptWithFingerprint.push(candidate)
        else aliasToCanonical.set(candidate.id, primary.id)
      }
    }
  }

  // 2. Collapse un-enrolled legacy/backfilled rows (osFingerprint === null)
  // whose label already has a real enrolled machine, or duplicate un-heartbeated rows.
  const enrolledByLabel = new Map<string, T[]>()
  for (const row of keptWithFingerprint) {
    const list = enrolledByLabel.get(row.label)
    if (list) list.push(row)
    else enrolledByLabel.set(row.label, [row])
  }
  for (const list of enrolledByLabel.values()) {
    list.sort((a, b) => comparePreference(a, b, isOnline))
  }

  const keptWithoutFingerprint: T[] = []
  const unEnrolledByLabel = new Map<string, T[]>()
  for (const row of withoutFingerprint) {
    const enrolledMatch = !hasActiveEnrollment(row)
      ? enrolledByLabel.get(row.label)?.[0]
      : undefined
    if (enrolledMatch) {
      aliasToCanonical.set(row.id, enrolledMatch.id)
      continue
    }
    const list = unEnrolledByLabel.get(row.label)
    if (list) list.push(row)
    else unEnrolledByLabel.set(row.label, [row])
  }
  for (const group of unEnrolledByLabel.values()) {
    if (group.length === 1) {
      keptWithoutFingerprint.push(group[0]!)
      continue
    }
    const sorted = [...group].sort((a, b) => comparePreference(a, b, isOnline))
    const winner = sorted[0]!
    keptWithoutFingerprint.push(winner)
    for (const candidate of sorted.slice(1)) {
      const isGhost =
        candidate.lastHeartbeatAt === null &&
        (candidate.sampledAt ?? null) === null &&
        !hasActiveEnrollment(candidate)
      if (isGhost) aliasToCanonical.set(candidate.id, winner.id)
      else keptWithoutFingerprint.push(candidate)
    }
  }

  const kept: T[] = [...keptWithFingerprint, ...keptWithoutFingerprint]

  // 3. Map revoked rows to their active successor when one exists; keep a
  // revoked row only if it still owns open work with no successor.
  const keptByFingerprint = new Map<string, T>()
  const keptByLabel = new Map<string, T>()
  const keptSorted = [...kept].sort((a, b) => comparePreference(a, b, isOnline))
  for (const row of keptSorted) {
    if (row.osFingerprint && !keptByFingerprint.has(row.osFingerprint))
      keptByFingerprint.set(row.osFingerprint, row)
    if (!keptByLabel.has(row.label)) keptByLabel.set(row.label, row)
  }
  for (const row of revoked) {
    const successor =
      (row.osFingerprint ? keptByFingerprint.get(row.osFingerprint) : undefined) ??
      keptByLabel.get(row.label)
    if (successor) {
      aliasToCanonical.set(row.id, successor.id)
    } else if (keepIds?.has(row.id)) {
      kept.push(row)
    }
  }

  // Resolve any multi-hop aliases to the final kept canonical machine ID.
  for (const [alias, target] of aliasToCanonical) {
    let resolved = target
    const seen = new Set<string>([alias])
    while (aliasToCanonical.has(resolved) && !seen.has(resolved)) {
      seen.add(resolved)
      resolved = aliasToCanonical.get(resolved)!
    }
    aliasToCanonical.set(alias, resolved)
  }

  kept.sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id))
  return { machines: kept, aliasToCanonical }
}
