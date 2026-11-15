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
    const line = [
      head,
      ...machine.agents.map((agent) => agentLine(agent, nowSeconds)),
    ].join('\n')
    return detail
      ? `${line}\n${JSON.stringify({
          id: machine.id,
          sampledAt: machine.sampledAt,
          facts: machine.facts,
          snapshot: machine.snapshot,
          inventories: machine.inventories,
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
