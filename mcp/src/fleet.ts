import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  agentLine,
  formatLimitQuantity,
  formatResetDuration,
  machineSummary,
  machinesSummary,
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
        ? nowSeconds - row.observedAt <= 1800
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
            nowSeconds - row.observedAt > 1800 &&
            !(
              row.state === 'exhausted' &&
              row.resetsAt !== null &&
              row.resetsAt <= nowSeconds
            )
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
      : nowSeconds - latestObservedAt > 1800)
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
    tightestPart = `tightest=${tightest.windowKind} (${formatLimitQuantity(tightest)}${resetSuffix})`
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
    const age = Math.max(0, nowSeconds - row.observedAt)
    const state = resetPassed
      ? 'presumed-available'
      : age > 1800 &&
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
      `    ${row.harnessKey}/${row.bucket} (${row.windowKind}${row.windowMinutes === null ? '~' : ''})${scopeLabel}: ${state}, ${formatLimitQuantity(row)}, reset=${resetText}, provenance=${provenance}, confidence=${row.confidence}, age=${Math.floor(age / 60)}m`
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
    const head = `${machine.label} (${machine.role}, ${machine.online ? 'online' : 'offline'}): ${summary}; limits ${machine.learnedLimits.join(', ') || 'unknown'}`
    const line = [
      head,
      ...machine.agents.map((agent) => agentLine(agent, nowSeconds)),
    ].join('\n')
    return detail
      ? `${line}\n${JSON.stringify({ id: machine.id, sampledAt: machine.sampledAt, facts: machine.facts, snapshot: machine.snapshot, inventories: machine.inventories })}`
      : line
  })
  if (!lines.length) lines.push('No machines enrolled.')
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

export async function fleetSummary(
  client: ProjectsOperatorClient,
  organizationId: string
): Promise<string> {
  try {
    const result = await client.delivery.fleet.retrieve(organizationId, {
      signal: AbortSignal.timeout(3000),
    })
    return result.error ? 'Machines: unavailable' : machinesSummary(result.data)
  } catch {
    return 'Machines: unavailable'
  }
}
