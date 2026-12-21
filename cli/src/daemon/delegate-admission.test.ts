import { describe, expect, it } from 'vitest'

import {
  detectRemoteDaemonHolds,
  evaluateMachineAdmission,
} from './delegate-admission.js'

const machine = (extra: Record<string, unknown> = {}) =>
  ({
    id: 'm1',
    label: 'box',
    online: true,
    draining: false,
    agents: [],
    facts: { totalMemoryBytes: 8 * 1024 ** 3, cpuCount: 4 },
    snapshot: {
      availableMemoryBytes: 4 * 1024 ** 3,
      memoryPressure: 1,
      workerHeadroom: { workers: 0, maxWorkers: 3 },
    },
    ...extra,
  }) as never

const board = (requests: Record<string, unknown>[]) =>
  ({ machines: [{ machineId: 'm1', label: 'box', requests }] }) as never

describe('machine admission', () => {
  it('uses the daemon headroom even when the CPU-derived limit differs', () => {
    expect(evaluateMachineAdmission(machine(), null).numbers).toMatchObject({
      workers: 0,
      maxWorkers: 3,
    })
    expect(
      evaluateMachineAdmission(machine(), {
        machines: [
          {
            machineId: 'm2',
            label: 'box',
            workerHeadroom: { workers: 4, maxWorkers: 4 },
            requests: [],
          },
          {
            machineId: 'm1',
            workerHeadroom: { workers: 2, maxWorkers: 5 },
            requests: [],
          },
        ],
      } as never).numbers
    ).toMatchObject({ workers: 2, maxWorkers: 5 })
    expect(
      evaluateMachineAdmission(machine({ snapshot: null }), null).numbers
    ).toMatchObject({ maxWorkers: null })
  })
  it('rejects an offline or draining machine', () => {
    expect(
      evaluateMachineAdmission(machine({ online: false }), null)
    ).toMatchObject({ decision: 'rejected', reasonCode: 'MACHINE_OFFLINE' })
    expect(
      evaluateMachineAdmission(machine({ draining: true }), null)
    ).toMatchObject({ decision: 'rejected' })
  })

  it('admits with zero available memory and 90% pressure', () => {
    const lowMemory = machine({
      snapshot: { availableMemoryBytes: 0, memoryPressure: 90 },
    })
    expect(evaluateMachineAdmission(lowMemory, null)).toMatchObject({
      decision: 'admitted',
      reasonCode: null,
      numbers: { availableMb: 0, pressure: 90 },
    })
    expect(
      evaluateMachineAdmission(lowMemory, null, { after: ['exe_first'] })
    ).toMatchObject({ decision: 'queued', reasonCode: 'DEPENDENCY_PENDING' })
  })

  it('admits a second launch of an orchestrator with a FAIR_SHARE warning', () => {
    const result = evaluateMachineAdmission(
      machine(),
      board([{ id: 'r1', state: 'queued', orchestratorId: 'exe_p' }]),
      { parentExecutionId: 'exe_p' }
    )
    expect(result).toMatchObject({ decision: 'admitted', reasonCode: null })
    expect(result.warnings?.map((w) => w.code)).toEqual(['FAIR_SHARE'])
  })

  it('admits at the worker limit with a capacity warning', () => {
    const running = Array.from({ length: 3 }, (_, i) => ({
      id: `r${i}`,
      state: 'running',
      orchestratorId: 'other',
    }))
    const result = evaluateMachineAdmission(machine(), board(running))
    expect(result).toMatchObject({
      decision: 'admitted',
      reasonCode: null,
      numbers: { workers: 3, maxWorkers: 3 },
      warnings: [expect.objectContaining({ code: 'MACHINE_AT_CAPACITY' })],
    })
  })

  it('names held remote launches when the daemon is not polling (>150s) or has a stale build (PROJ-706)', () => {
    const now = 1_765_100_000
    const stalePollAt = now - 155
    expect(
      detectRemoteDaemonHolds(
        machine({
          label: 'foxy-boxy',
          lastHeartbeatAt: stalePollAt,
          sampledAt: stalePollAt,
        }),
        { nowSeconds: now }
      )
    ).toEqual([
      {
        reasonCode: 'DAEMON_NOT_POLLING',
        line: `held: foxy-boxy daemon not polling since ${new Date(stalePollAt * 1000).toISOString()}`,
      },
    ])

    // An idle daemon polls every 60 s at most, so 2 minutes is still polling.
    expect(
      detectRemoteDaemonHolds(
        machine({
          label: 'foxy-boxy',
          lastHeartbeatAt: now - 120,
          sampledAt: now - 120,
        }),
        { nowSeconds: now }
      )
    ).toEqual([])

    expect(
      detectRemoteDaemonHolds(
        machine({
          label: 'foxy-boxy',
          lastHeartbeatAt: now - 10,
          daemonBuildStale: true,
        }),
        { nowSeconds: now }
      )
    ).toEqual([
      {
        reasonCode: 'DAEMON_BUILD_STALE',
        line: 'held: foxy-boxy daemon build is stale',
      },
    ])
  })
})
