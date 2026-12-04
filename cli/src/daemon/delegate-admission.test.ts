import { describe, expect, it } from 'vitest'

import { evaluateMachineAdmission } from './delegate-admission.js'

const machine = (extra: Record<string, unknown> = {}) =>
  ({
    id: 'm1',
    label: 'box',
    online: true,
    draining: false,
    agents: [],
    facts: { totalMemoryBytes: 8 * 1024 ** 3, cpuCount: 4 },
    snapshot: { availableMemoryBytes: 4 * 1024 ** 3, memoryPressure: 1 },
    ...extra,
  }) as never

const board = (requests: Record<string, unknown>[]) =>
  ({ machines: [{ machineId: 'm1', label: 'box', requests }] }) as never

describe('machine admission', () => {
  it('rejects an offline or draining machine', () => {
    expect(
      evaluateMachineAdmission(machine({ online: false }), null)
    ).toMatchObject({ decision: 'rejected', reasonCode: 'MACHINE_OFFLINE' })
    expect(
      evaluateMachineAdmission(machine({ draining: true }), null)
    ).toMatchObject({ decision: 'rejected' })
  })

  it('holds for memory pressure and for too little memory', () => {
    expect(
      evaluateMachineAdmission(
        machine({
          snapshot: { availableMemoryBytes: 4 * 1024 ** 3, memoryPressure: 40 },
        }),
        null
      )
    ).toMatchObject({ decision: 'queued', reasonCode: 'MEMORY_PRESSURE' })
    expect(
      evaluateMachineAdmission(
        machine({
          snapshot: { availableMemoryBytes: 10 * 1024 ** 2, memoryPressure: 1 },
        }),
        null
      )
    ).toMatchObject({ decision: 'queued', reasonCode: 'INSUFFICIENT_MEMORY' })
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

  it('admits at the slot limit with a MACHINE_AT_CAPACITY warning', () => {
    const running = Array.from({ length: 64 }, (_, i) => ({
      id: `r${i}`,
      state: 'running',
      orchestratorId: 'other',
    }))
    const result = evaluateMachineAdmission(machine(), board(running))
    expect(result).toMatchObject({ decision: 'admitted' })
    expect(result.warnings?.map((w) => w.code)).toEqual(['MACHINE_AT_CAPACITY'])
  })
})
