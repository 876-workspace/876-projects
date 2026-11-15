import type { AgentSession, Machine } from '@876/projects/contracts'
import { machineStateLabel } from '@/features/fleet/fleet-model'

export type MachineGroup = {
  id: string | null
  label: string
  state: 'Online' | 'Draining' | 'Offline' | null
  sessions: AgentSession[]
}

/**
 * Groups lead sessions by the machine they run on. A session with no machine
 * (or one the fleet does not list) goes in a last "No machine" group; machines
 * keep the order the fleet reports them in.
 */
export function groupSessionsByMachine(
  sessions: readonly AgentSession[],
  machines: readonly Machine[]
): MachineGroup[] {
  const known = new Map(machines.map((machine) => [machine.id, machine]))
  const groups = new Map<string, MachineGroup>()
  const none: MachineGroup = {
    id: null,
    label: 'No machine',
    state: null,
    sessions: [],
  }
  for (const session of sessions) {
    const id = session.runtime?.machineId ?? null
    if (!id) {
      none.sessions.push(session)
      continue
    }
    const machine = known.get(id)
    const group = groups.get(id) ?? {
      id,
      label: machine?.label ?? id,
      state: machine ? machineStateLabel(machine) : null,
      sessions: [],
    }
    group.sessions.push(session)
    groups.set(id, group)
  }
  const order = machines.map((machine) => machine.id)
  const ordered = [...groups.values()].sort(
    (a, b) =>
      (order.indexOf(a.id!) === -1 ? order.length : order.indexOf(a.id!)) -
      (order.indexOf(b.id!) === -1 ? order.length : order.indexOf(b.id!))
  )
  return none.sessions.length ? [...ordered, none] : ordered
}
