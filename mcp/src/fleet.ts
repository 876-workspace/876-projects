import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  machineSummary,
  machinesSummary,
  type FleetStatus,
} from '@876/projects'

export function formatFleet(fleet: FleetStatus, detail = false): string {
  const lines = fleet.machines.map((machine) => {
    const summary = machineSummary(machine).slice(machine.label.length + 1)
    const line = `${machine.label} (${machine.role}, ${machine.online ? 'online' : 'offline'}): ${summary}; limits ${machine.learnedLimits.join(', ') || 'unknown'}`
    return detail
      ? `${line}\n${JSON.stringify({ id: machine.id, sampledAt: machine.sampledAt, facts: machine.facts, snapshot: machine.snapshot, inventories: machine.inventories })}`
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
