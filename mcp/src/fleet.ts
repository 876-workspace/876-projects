import { buildFleetContext } from '@876/agent-runtime'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  agentLine,
  formatLimitQuantity,
  formatResetDuration,
  formatUsageWindowStatus,
  quotaCheckIn,
  readFleetDigest as readFleetDigestFrom,
  readPlacement as readPlacementFrom,
  type FleetDigestCaller,
  usageReadingAge,
  heavyEntryLine,
  heavyWaiterLine,
  machineSummary,
  machinesSummary,
  operationLockLine,
  outsidePullRequestsLine,
  type FleetAccount,
  type FleetStatus,
  type UsageLimitReading,
} from '@876/projects'

function resolveWindowResetStatus(
  window: UsageLimitReading,
  nowSeconds: number
): { resetsIn: number | null; passed: boolean } {
  if (window.resetsAt !== null) {
    const remaining = window.resetsAt - nowSeconds
    return remaining <= 0
      ? { resetsIn: 0, passed: true }
      : { resetsIn: remaining, passed: false }
  }
  return window.resetsIn !== null
    ? { resetsIn: Math.max(0, window.resetsIn), passed: false }
    : { resetsIn: null, passed: false }
}

function accountNextAvailableText(
  account: FleetAccount,
  fleet: FleetStatus,
  stale: boolean,
  nowSeconds: number
): string {
  const authSuspended = fleet.suspendedRoutes.some(
    (route) =>
      route.status === 'suspended' &&
      route.reason === 'auth' &&
      route.accountRef === account.accountRef
  )
  if (authSuspended) return 'signed out'
  if (account.nextAvailableAt !== null && account.nextAvailableAt > nowSeconds) {
    return `at ${new Date(account.nextAvailableAt * 1000).toISOString().slice(11, 16)}Z (in ${formatResetDuration(account.nextAvailableAt - nowSeconds)})`
  }
  const blocked = account.windows.filter(
    (row) =>
      row.state === 'exhausted' &&
      (row.resetsAt === null
        ? !usageReadingAge(row.observedAt, nowSeconds).stale
        : row.resetsAt > nowSeconds)
  )
  if (blocked.length > 0) {
    const scopeResets = new Map<string, number | null>()
    for (const row of blocked) {
      const key = `${row.harnessKey}\0${row.bucket}\0${row.scopeModel ?? ''}`
      if (row.resetsAt === null) {
        scopeResets.set(key, null)
        continue
      }
      const prev = scopeResets.get(key)
      if (prev === null) continue
      scopeResets.set(
        key,
        prev === undefined ? row.resetsAt : Math.max(prev, row.resetsAt)
      )
    }
    const knownResets = [...scopeResets.values()].filter(
      (value): value is number => value !== null
    )
    const until = knownResets.length > 0 ? Math.min(...knownResets) : null
    return until
      ? `at ${new Date(until * 1000).toISOString().slice(11, 16)}Z (in ${formatResetDuration(until - nowSeconds)})`
      : 'reset unknown'
  }
  if (account.status === 'exhausted') return 'reset unknown'
  const hasUnverifiedWindow =
    account.windows.length === 0
      ? stale
      : account.windows.some(
          (row) =>
            usageReadingAge(row.observedAt, nowSeconds).stale ||
            (row.state === 'exhausted' && row.resetsAt !== null && row.resetsAt <= nowSeconds)
        )
  return hasUnverifiedWindow ? 'unverified' : 'now'
}

function formatAccountSection(
  account: FleetAccount,
  fleet: FleetStatus,
  machineLabelById: Map<string, string>,
  nowSeconds: number
): string[] {
  const latestObservedAt = account.windows.reduce<number | null>(
    (max, row) => (max === null || row.observedAt > max ? row.observedAt : max),
    null
  )
  const stale =
    account.stale ||
    (latestObservedAt === null
      ? account.kind !== 'api'
      : usageReadingAge(latestObservedAt, nowSeconds).stale)
  const machineLabels = account.machines.map(
    (id) => machineLabelById.get(id) ?? id
  )
  const tightest = account.tightestWindow
  let tightestPart = 'tightest=none'
  if (tightest) {
    const { resetsIn, passed } = resolveWindowResetStatus(tightest, nowSeconds)
    const resetSuffix = passed
      ? ', reset passed'
      : resetsIn !== null
        ? `, resets in ${formatResetDuration(resetsIn)}`
        : ''
    const staleSuffix = usageReadingAge(tightest.observedAt, nowSeconds).stale ? ', stale' : ''
    tightestPart = `tightest=${tightest.windowKind} (${formatLimitQuantity(tightest)}${resetSuffix}${staleSuffix})`
  }
  const suspendedPart = account.suspendedModels.length
    ? account.suspendedModels.join(', ')
    : 'none'
  const nextAvailable = accountNextAvailableText(
    account,
    fleet,
    stale,
    nowSeconds
  )
  const lines = [
    `  ${account.label} (${account.providerKey}, ${account.kind}, ${account.status}${stale ? ', stale' : ''}): machines=${machineLabels.join(', ') || 'none'}; ${tightestPart}; suspendedModels=${suspendedPart}; nextAvailable=${nextAvailable}`,
  ]
  for (const row of account.windows) {
    const resetPassed =
      row.state === 'exhausted' &&
      row.resetsAt !== null &&
      row.resetsAt <= nowSeconds
    const { ageSeconds: age, stale: rowStale } = usageReadingAge(row.observedAt, nowSeconds)
    const state = resetPassed
      ? 'unknown'
      : rowStale &&
          !(
            row.state === 'exhausted' &&
            row.resetsAt !== null &&
            row.resetsAt > nowSeconds
          )
        ? 'unknown'
        : row.state
    const provenance = resetPassed ? 'inferred' : row.provenance
    const { resetsIn, passed } = resolveWindowResetStatus(row, nowSeconds)
    const scopeParts = [
      row.scope !== 'account' ? row.scope : null,
      row.scopeModel,
      row.rawId,
    ].filter((part): part is string => Boolean(part))
    const scopeLabel = scopeParts.length ? ` [${scopeParts.join(':')}]` : ''
    const resetText = row.resetsAt
      ? `${new Date(row.resetsAt * 1000).toISOString()}${passed ? ' (passed)' : resetsIn !== null ? ` (in ${formatResetDuration(resetsIn)})` : ''}`
      : resetsIn !== null
        ? `in ${formatResetDuration(resetsIn)}`
        : 'unknown'
    lines.push(
      `    ${row.harnessKey}/${row.bucket} (${row.windowKind}${row.windowMinutes === null ? '~' : ''})${scopeLabel}: ${state}, ${formatLimitQuantity(row)}, reset=${resetText}, provenance=${provenance}, confidence=${row.confidence}, age=${Math.floor(age / 60)}m${rowStale ? ' (stale)' : ''}, status=${formatUsageWindowStatus(row, nowSeconds)}`
    )
  }
  return lines
}

export function formatFleet(
  fleet: FleetStatus,
  detail = false,
  nowSeconds = Math.floor(Date.now() / 1000)
): string {
  const machineLabelById = new Map(
    fleet.machines.map((machine) => [machine.id, machine.label])
  )
  const accountLabelByRef = new Map(
    (fleet.accounts ?? []).map((account) => [account.accountRef, account.label])
  )
  const lines = fleet.machines.map((machine) => {
    const summary = machineSummary(machine).slice(machine.label.length + 1)
    const t3Parts = [
      machine.t3EnvironmentId ? `env ${machine.t3EnvironmentId}` : null,
      machine.t3Version ? `v${machine.t3Version}` : null,
      machine.t3LinkedEnvironments?.length
        ? `linked ${machine.t3LinkedEnvironments
            .map((env) => {
              const name = env.label ? `${env.label} (${env.id})` : env.id
              const meta = [env.status, env.url].filter(Boolean).join(' ')
              return meta ? `${name} [${meta}]` : name
            })
            .join(', ')}`
        : null,
    ].filter(Boolean)
    const head = `${machine.label} (${machine.role}, ${machine.online ? 'online' : 'offline'}): ${summary}; limits ${machine.learnedLimits.join(', ') || 'unknown'}${t3Parts.length ? `; t3 ${t3Parts.join(' · ')}` : ''}`
    const heavy = machine.snapshot?.heavy
    const heavyLines = heavy
      ? [
          heavy.entries.length || heavy.waiters.length
            ? `  heavy: ${heavy.entries.length} running, ${heavy.waiters.length} waiting (${(heavy.memAvailableMb / 1024).toFixed(1)} GB avail, PSI ${heavy.memoryPressure === null ? 'unknown' : `${heavy.memoryPressure}%`})`
            : `  heavy: idle (${(heavy.memAvailableMb / 1024).toFixed(1)} GB avail, PSI ${heavy.memoryPressure === null ? 'unknown' : `${heavy.memoryPressure}%`})`,
          ...heavy.entries.map((entry) => heavyEntryLine(entry, nowSeconds)),
          ...heavy.waiters.map((waiter) => heavyWaiterLine(waiter)),
        ]
      : []
    const cleanup = machine.cleanup
      ? `  cleanup ${machine.cleanup.trigger} ${new Date(machine.cleanup.finishedAt * 1000).toISOString()}: ${machine.cleanup.actions} actions, ${machine.cleanup.proposals} proposals; disk ${machine.cleanup.diskUsedPercent ?? '?'}% used${machine.cleanup.diskAlert ? ' (ALERT)' : ''}`
      : null
    const line = [
      head,
      ...machine.agents.map((agent) => agentLine(agent, nowSeconds)),
      ...heavyLines,
      ...machine.stopCandidates.map(
        (candidate) =>
          `  stop candidate ${candidate.pid}:${candidate.startTime} ${candidate.harness ?? 'process'}${candidate.cwd ? ` in ${candidate.cwd}` : ''}: ${candidate.reason} (eight76 fleet stop ${machine.label} ${candidate.pid}:${candidate.startTime})`
      ),
      ...(cleanup ? [cleanup] : []),
      ...(machine.locks ?? []).map((lock) =>
        operationLockLine(lock, nowSeconds)
      ),
    ].join('\n')
    return detail
      ? `${line}\n${JSON.stringify({
          id: machine.id,
          sampledAt: machine.sampledAt,
          facts: machine.facts,
          snapshot: machine.snapshot,
          inventories: machine.inventories,
          cleanupReport: machine.cleanupReport,
          ...(machine.locks !== undefined ? { locks: machine.locks } : {}),
          ...(machine.t3EnvironmentId !== undefined
            ? { t3EnvironmentId: machine.t3EnvironmentId }
            : {}),
          ...(machine.t3Version !== undefined
            ? { t3Version: machine.t3Version }
            : {}),
          ...(machine.t3LinkedEnvironments !== undefined
            ? { t3LinkedEnvironments: machine.t3LinkedEnvironments }
            : {}),
        })}`
      : line
  })
  if (!lines.length) lines.push('No machines enrolled.')
  lines.push(`Never stopped: ${fleet.protectedRules.join(', ')}.`)
  const accounts = fleet.accounts ?? []
  if (accounts.length === 0) {
    lines.push('Accounts: none.')
  } else {
    lines.push('Accounts:')
    for (const account of accounts) {
      lines.push(
        ...formatAccountSection(account, fleet, machineLabelById, nowSeconds)
      )
    }
  }
  lines.push(
    fleet.suspendedRoutes.length
      ? `Suspended routes: ${fleet.suspendedRoutes
          .map((route) => {
            const accountLabel = route.accountRef
              ? (accountLabelByRef.get(route.accountRef) ?? route.accountRef)
              : null
            return `${route.harnessKey}${accountLabel ? `/${accountLabel}` : ''}${route.model ? `/${route.model}` : ''} (${route.reason ?? 'unknown'}${route.resetAt ? `, resets ${new Date(route.resetAt * 1000).toISOString()}` : ''})`
          })
          .join('; ')}`
      : 'Suspended routes: none.'
  )
  return lines.join('\n')
}

export async function fleetCheckIn(
  client: ProjectsOperatorClient,
  organizationId: string
) {
  try {
    const result = await client.delivery.fleet.retrieve(organizationId, {
      signal: AbortSignal.timeout(3000),
    })
    if (!result.error) {
      const quota = quotaCheckIn(result.data.accounts ?? [])
      return { machines: machinesSummary(result.data), quota, fleetContext: buildFleetContext(result.data) }
    }
  } catch {
    // Fleet information is advisory for both context and delegation.
  }
  return { machines: 'Machines: unavailable', quota: quotaCheckIn([]), fleetContext: buildFleetContext(null) }
}

export async function fleetSummary(client: ProjectsOperatorClient, organizationId: string): Promise<string> {
  return (await fleetCheckIn(client, organizationId)).machines
}

/**
 * Quota and the fleet digest read the same fleet; one read serves both when
 * they arrive within a moment of each other (one `projects_context` call).
 */
export function createFleetReader(
  client: ProjectsOperatorClient,
  organizationId: string
) {
  let recent: { at: number; read: Promise<FleetStatus | null> } | null = null
  const fleet = () => {
    if (!recent || Date.now() - recent.at > 2000)
      recent = {
        at: Date.now(),
        read: client.delivery.fleet
          .retrieve(organizationId, { signal: AbortSignal.timeout(3000) })
          .then((result) => result.data)
          .catch(() => null),
      }
    return recent.read
  }
  return {
    async context() { return buildFleetContext(await fleet()) },
    async quota() {
      const data = await fleet()
      return data ? quotaCheckIn(data.accounts ?? []) : quotaCheckIn([])
    },
    digest: (caller: FleetDigestCaller) =>
      readFleetDigestFrom(client, organizationId, caller, fleet()),
    /** Left out, like the rest of the fleet, when it cannot be read. */
    async outsidePullRequests(projectId?: string) {
      const result = await client.delivery.workHandoffs
        .listOutside(organizationId, {
          ...(projectId ? { projectId } : {}),
          signal: AbortSignal.timeout(3000),
        })
        .catch(() => null)
      return result?.data ? outsidePullRequestsLine(result.data.data) : null
    },
  }
}

/** Where a delegated worker went and why, or what it waits for. */
export const readPlacement = (
  client: ProjectsOperatorClient,
  organizationId: string,
  executionId: string,
  queuedReason?: string | null
) => readPlacementFrom(client, organizationId, executionId, queuedReason)
