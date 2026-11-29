import { describe, expect, it } from 'vitest'
import type { AgentSession } from '@876/projects/contracts'
import { machine } from '@/features/fleet/fleet-fixtures'
import { groupSessionsByMachine } from './group-by-machine'

const session = (id: string, machineId: string | null): AgentSession =>
  ({
    id,
    runtime: machineId
      ? {
          provider: 'local',
          authority: 'projects',
          accessMode: null,
          machineId,
        }
      : null,
  }) as AgentSession

describe('groupSessionsByMachine', () => {
  it('groups by machine in fleet order with a last group for sessions without one', () => {
    const groups = groupSessionsByMachine(
      [
        session('a', 'm2'),
        session('b', null),
        session('c', 'm1'),
        session('d', 'm2'),
        session('e', 'gone'),
      ],
      [
        machine({ id: 'm1', label: 'worker-1' }),
        machine({ id: 'm2', label: 'worker-2', online: false }),
      ]
    )
    expect(
      groups.map((group) => [
        group.label,
        group.state,
        group.sessions.map((s) => s.id),
      ])
    ).toEqual([
      ['worker-1', 'Online', ['c']],
      ['worker-2', 'Offline', ['a', 'd']],
      ['gone', null, ['e']],
      ['No machine', null, ['b']],
    ])
  })

  it('returns no groups for no sessions', () => {
    expect(groupSessionsByMachine([], [machine()])).toEqual([])
  })
})
