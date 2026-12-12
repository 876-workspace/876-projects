import type {
  ExecutionBoardRequest as ExecutionRequest,
  FleetAgent,
  Machine,
} from '@876/projects/contracts'

import { capacityView, diskView } from './fleet-model'
import { formatAgo, formatSpan } from './fleet-time'
import type { MachineLoad, MachineState } from './fleet-view-model'

/**
 * Why a machine is in its state, in plain words, so a badge never stands
 * alone: `Disk 94% used`, `2 waiting for a free slot`, `No heartbeat for 6 min`.
 */
export function machineStatusReason(
  machine: Machine,
  state: MachineState,
  load: MachineLoad,
  requests: readonly ExecutionRequest[],
  now: number
): string {
  const heard = machine.lastHeartbeatAt
  switch (state) {
    case 'offline':
      return heard !== null
        ? `Last heard ${formatAgo(heard, now)}`
        : 'Never heard from'
    case 'stale':
      return heard !== null
        ? `No heartbeat for ${formatSpan(now - heard)}`
        : 'No heartbeat'
    case 'draining':
      return 'Finishing its work and taking no new work'
    case 'at-capacity': {
      const waiting = requests.filter(
        (request) => request.reasonCode === 'MACHINE_AT_CAPACITY'
      ).length
      return `${waiting} waiting for a free slot`
    }
    case 'degraded': {
      const disk = diskView(machine)
      if (disk.alert)
        return disk.usedPercent !== null
          ? `Disk ${disk.usedPercent}% used`
          : 'Disk nearly full'
      return 'Memory pressure is high'
    }
    default:
      return load.running > 0
        ? `${load.running} running`
        : 'Idle, ready for work'
  }
}

export type MachineMeters = {
  cpu: number | null
  memory: number | null
  disk: number | null
}

export function machineMeters(
  machine: Machine,
  load: MachineLoad
): MachineMeters {
  return {
    cpu: load.loadPercent === null ? null : Math.min(100, load.loadPercent),
    memory: capacityView(machine).usedPercent,
    disk: diskView(machine).usedPercent,
  }
}

/** Agents doing work, and other agent processes the machine found running. */
export function splitAgents(agents: readonly FleetAgent[]): {
  active: FleetAgent[]
  other: FleetAgent[]
} {
  const other = agents.filter(
    (agent) => agent.provenance === 'observed' && !agent.linked
  )
  return {
    active: agents.filter((agent) => !other.includes(agent)),
    other,
  }
}

type SummaryEntry = {
  machine: Machine
  state: MachineState
  reason: string
}

/**
 * The one sentence at the top of Machines:
 * `3 of 4 machines online. hz-main needs attention: disk 94% used.`
 */
export function machinesSummary(entries: readonly SummaryEntry[]): string {
  const online = entries.filter((entry) => entry.state !== 'offline').length
  const attention = entries.filter((entry) =>
    ['degraded', 'at-capacity', 'stale'].includes(entry.state)
  )
  const stuck = entries.reduce(
    (sum, entry) => sum + (entry.machine.stuckAgents?.length ?? 0),
    0
  )
  const head =
    online === entries.length
      ? `${online} machine${online === 1 ? '' : 's'} online.`
      : `${online} of ${entries.length} machines online.`
  const parts = [head]
  if (attention.length === 1) {
    const [entry] = attention
    parts.push(
      `${entry!.machine.label} needs attention: ${entry!.reason.charAt(0).toLowerCase()}${entry!.reason.slice(1)}.`
    )
  } else if (attention.length > 1)
    parts.push(
      `${attention.length} need attention: ${attention.map((entry) => entry.machine.label).join(', ')}.`
    )
  if (stuck > 0)
    parts.push(
      `${stuck} stuck agent${stuck === 1 ? '' : 's'} can be marked ended.`
    )
  if (attention.length === 0 && stuck === 0 && online > 0)
    parts.push('Nothing needs you.')
  return parts.join(' ')
}
