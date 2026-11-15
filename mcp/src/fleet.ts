import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  agentLine,
  heavyEntryLine,
  heavyWaiterLine,
  machineSummary,
  machinesSummary,
  operationLockLine,
  type FleetStatus,
} from '@876/projects'

export function formatFleet(
  fleet: FleetStatus,
  detail = false,
  nowSeconds = Math.floor(Date.now() / 1000)
): string {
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
  lines.push('Accounts and buckets:')
  for (const account of fleet.accounts ?? []) {
    const resetPassed = account.state === 'exhausted' && account.resetsAt !== null && account.resetsAt <= nowSeconds
    const age = Math.max(0, nowSeconds - account.observedAt)
    const state = resetPassed ? 'presumed-available' : age > 1800 && !(account.state === 'exhausted' && account.resetsAt && account.resetsAt > nowSeconds) ? 'unknown' : account.state
    lines.push(`  ${account.account} (${account.harness}/${account.bucket}, ${account.windowKind}${account.windowMinutes === null ? '~' : ''}): ${state}, reset=${account.resetsAt ? new Date(account.resetsAt * 1000).toISOString() : 'unknown'}, provenance=${resetPassed ? 'inferred' : account.provenance}, age=${Math.floor(age / 60)}m`)
  }
  const families = new Map<string, typeof fleet.accounts>()
  for (const account of fleet.accounts ?? []) {
    const family = account.bucket
    families.set(family, [...(families.get(family) ?? []), account])
  }
  for (const [family, readings] of families) {
    const accounts = [...new Set(readings.map((row) => row.account))]
    const next = accounts.map((account) => {
      const windows = readings.filter((row) => row.account === account)
      const auth = fleet.suspendedRoutes.some((route) => route.status === 'suspended' && route.reason === 'auth' &&
        (!route.account || route.account === '*' || route.account === account) && windows.some((row) => row.harness === route.harnessKey))
      if (auth) return `${account} signed out`
      const blocked = windows.filter((row) => row.state === 'exhausted' && (row.resetsAt === null ? nowSeconds - row.observedAt <= 1800 : row.resetsAt > nowSeconds))
      const until = blocked.some((row) => row.resetsAt === null) ? null : Math.max(...blocked.map((row) => row.resetsAt!))
      return blocked.length ? `${account} ${until ? `at ${new Date(until * 1000).toISOString().slice(11, 16)}Z` : 'reset unknown'}` : `${account} ${windows.some((row) => nowSeconds - row.observedAt > 1800 && !(row.state === 'exhausted' && row.resetsAt !== null && row.resetsAt <= nowSeconds)) ? 'unverified' : 'now'}`
    })
    lines.push(`next available ${family}: ${next.join('; ')}`)
  }
  lines.push(
    fleet.suspendedRoutes.length
      ? `Suspended routes: ${fleet.suspendedRoutes.map((route) => `${route.harnessKey}${route.account ? `/${route.account}` : ''}${route.model ? `/${route.model}` : ''} (${route.reason ?? 'unknown'}${route.resetAt ? `, resets ${new Date(route.resetAt * 1000).toISOString()}` : ''})`).join('; ')}`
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
