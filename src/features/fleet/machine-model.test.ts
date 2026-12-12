import { describe, expect, it } from 'vitest'
import type { FleetAgent } from '@876/projects/contracts'
import { machine, NOW } from './fleet-fixtures'
import {
  machinesSummary,
  machineStatusReason,
  splitAgents,
} from './machine-model'
import type { MachineLoad } from './fleet-view-model'

const idle = { running: 0, waiting: 0, reservedMb: 0 } as MachineLoad

describe('machine model', () => {
  it('gives each state a plain reason', () => {
    const box = machine({ lastHeartbeatAt: NOW - 360 })
    expect(machineStatusReason(box, 'stale', idle, [], NOW)).toBe(
      'No heartbeat for 6 min'
    )
    expect(machineStatusReason(box, 'online', idle, [], NOW)).toBe(
      'Idle, ready for work'
    )
    expect(machineStatusReason(box, 'draining', idle, [], NOW)).toBe(
      'Finishing its work and taking no new work'
    )
  })

  it('moves processes the workspace did not start out of the active list', () => {
    const agent = (extra: Partial<FleetAgent>) =>
      ({ provenance: 'managed', linked: true, ...extra }) as FleetAgent
    const { active, other } = splitAgents([
      agent({}),
      agent({ provenance: 'observed', linked: false }),
      agent({ provenance: 'observed', linked: true }),
    ])
    expect(active).toHaveLength(2)
    expect(other).toHaveLength(1)
  })

  it('opens with how many are online and what needs a look', () => {
    expect(
      machinesSummary([
        { machine: machine({ label: 'a' }), state: 'online', reason: '' },
        { machine: machine({ label: 'b' }), state: 'offline', reason: '' },
      ])
    ).toBe('1 of 2 machines online. Nothing needs you.')
    expect(
      machinesSummary([
        {
          machine: machine({ label: 'a', stuckAgents: [{} as FleetAgent] }),
          state: 'degraded',
          reason: 'Disk 94% used',
        },
      ])
    ).toBe(
      '1 machine online. a needs attention: disk 94% used. 1 stuck agent can be marked ended.'
    )
  })
})
