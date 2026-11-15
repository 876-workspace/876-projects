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
    const head = `${machine.label} (${machine.role}, ${machine.online ? 'online' : 'offline'}): ${summary}; limits ${machine.learnedLimits.join(', ') || 'unknown'}`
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
    const line = [
      head,
      ...machine.agents.map((agent) => agentLine(agent, nowSeconds)),
      ...heavyLines,
      ...(machine.locks ?? []).map((lock) =>
        operationLockLine(lock, nowSeconds)
      ),
    ].join('\n')
    return detail
      ? `${line}\n${JSON.stringify({ id: machine.id, sampledAt: machine.sampledAt, facts: machine.facts, snapshot: machine.snapshot, inventories: machine.inventories, ...(machine.locks !== undefined ? { locks: machine.locks } : {}) })}`
      : line
  })
  if (!lines.length) lines.push('No machines enrolled.')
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
