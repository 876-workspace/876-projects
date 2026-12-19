import { buildFleetDigest, type FleetStatus } from '@876/projects'
import { describe, expect, it } from 'vitest'

import type { HostEnvironment } from './env.js'
import { commandWaitFleet } from './fleet-wait.js'

const env = { homeDir: '/home/u' } as HostEnvironment
const machine = (online: boolean, freeGb: number) =>
  ({
    object: 'machine',
    id: 'm1',
    label: 'hz-main',
    role: 'agents',
    online,
    draining: false,
    snapshot: {
      availableMemoryBytes: freeGb * 1024 ** 3,
      totalMemoryBytes: 8 * 1024 ** 3,
    },
  }) as unknown as FleetStatus['machines'][number]
const digestOf = (online: boolean, freeGb: number) =>
  buildFleetDigest({
    fleet: {
      object: 'fleet',
      machines: [machine(online, freeGb)],
      protectedRules: [],
      suspendedRoutes: [],
      accounts: [],
    },
    claims: [],
    board: null,
  })

function run(sequence: ReturnType<typeof digestOf>[], args: string[] = []) {
  const logs: string[] = []
  let clock = 0
  let reads = 0
  const code = commandWaitFleet(
    env,
    { log: (m) => logs.push(m) },
    ['--fleet', ...args],
    {
      read: async () => sequence[Math.min(reads++, sequence.length - 1)]!,
      sleep: async (ms) => void (clock += ms),
      now: () => clock,
      intervalMs: 60_000,
    }
  )
  return { code, logs, reads: () => reads }
}

describe('eight76 wait --fleet', () => {
  it('wakes once when a machine goes offline and prints the event', async () => {
    const { code, logs } = run([
      digestOf(true, 3),
      digestOf(true, 3.4),
      digestOf(false, 3.4),
    ])
    expect(await code).toBe(0)
    expect(logs).toHaveLength(1)
    expect(logs[0]).toContain('machine.offline')
    expect(logs[0]).toContain('Fleet context')
  })

  it('routine memory samples never wake it, and it times out quietly', async () => {
    const { code, logs, reads } = run(
      [digestOf(true, 3), digestOf(true, 3.5), digestOf(true, 3.9)],
      ['--timeout', '180000']
    )
    expect(await code).toBe(2)
    expect(logs[0]).toContain('No fleet events before the timeout.\nFleet context')
    expect(reads()).toBeGreaterThanOrEqual(3)
  })

  it('--on filters to the named kinds', async () => {
    const { code, logs } = run(
      [digestOf(true, 3), digestOf(false, 3)],
      ['--on', 'claim', '--timeout', '120000']
    )
    expect(await code).toBe(2)
    expect(logs[0]).toContain('No fleet events before the timeout.\nFleet context')
  })
})
