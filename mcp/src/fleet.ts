import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  agentLine,
  machineSummary,
  machinesSummary,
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
    const cleanup = machine.cleanup
      ? `  cleanup ${machine.cleanup.trigger} ${new Date(machine.cleanup.finishedAt * 1000).toISOString()}: ${machine.cleanup.actions} actions, ${machine.cleanup.proposals} proposals; disk ${machine.cleanup.diskUsedPercent ?? '?'}% used${machine.cleanup.diskAlert ? ' (ALERT)' : ''}`
      : null
    const line = [
      head,
      ...machine.agents.map((agent) => agentLine(agent, nowSeconds)),
      ...machine.stopCandidates.map(
        (candidate) =>
          `  stop candidate ${candidate.pid}:${candidate.startTime} ${candidate.harness ?? 'process'}${candidate.cwd ? ` in ${candidate.cwd}` : ''}: ${candidate.reason} (eight76 fleet stop ${machine.label} ${candidate.pid}:${candidate.startTime})`
      ),
      ...(cleanup ? [cleanup] : []),
    ].join('\n')
    return detail
      ? `${line}\n${JSON.stringify({ id: machine.id, sampledAt: machine.sampledAt, facts: machine.facts, snapshot: machine.snapshot, inventories: machine.inventories, cleanupReport: machine.cleanupReport })}`
      : line
  })
  if (!lines.length) lines.push('No machines enrolled.')
  lines.push(`Never stopped: ${fleet.protectedRules.join(', ')}.`)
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
