import { describe, expect, it } from 'vitest'

import {
  availableMemoryMb,
  capacityWarnings,
  decideAdmission,
  defaultWorkerCap,
  defaultWorkerMemoryMaxMb,
  memoryPressure,
} from './queue.js'

describe('admission', () => {
  it('reads MemAvailable from meminfo', async () => {
    expect(
      await availableMemoryMb(
        async () => 'MemTotal: 8000000 kB\nMemAvailable: 2097152 kB\n'
      )
    ).toBe(2048)
  })

  it('queues while memory is short and admits when it recovers', () => {
    const base = { minMemoryMb: 1500, after: [], isTerminal: () => true }
    expect(decideAdmission({ ...base, availableMb: 1000 })).toEqual({
      admit: false,
      reason: '1000 MB available, 1500 MB required',
    })
    expect(decideAdmission({ ...base, availableMb: 1600 })).toEqual({
      admit: true,
    })
  })

  it('waits for dependencies to finish first', () => {
    const decision = decideAdmission({
      minMemoryMb: 100,
      availableMb: 5000,
      after: ['agex_a', 'agex_b'],
      isTerminal: (id) => id === 'agex_a',
    })
    expect(decision).toEqual({ admit: false, reason: 'waiting for agex_b' })
  })

  it('admits at the machine limit and warns instead of holding', () => {
    const base = {
      minMemoryMb: 100,
      availableMb: 5000,
      after: [],
      isTerminal: () => true,
    }
    expect(decideAdmission(base)).toEqual({ admit: true })
    expect(
      capacityWarnings({ workers: 2, maxWorkers: 2, orchestratorQueued: 0 })
    ).toEqual([
      {
        code: 'MACHINE_AT_CAPACITY',
        message: '2 workers running, this machine allows 2; launching anyway.',
      },
    ])
    expect(
      capacityWarnings({ workers: 1, maxWorkers: 2, orchestratorQueued: 0 })
    ).toEqual([])
    expect(
      capacityWarnings({ workers: 0, maxWorkers: 2, orchestratorQueued: 2 })
    ).toEqual([
      expect.objectContaining({
        code: 'FAIR_SHARE',
        message: expect.stringContaining('already has 2 queued requests'),
      }),
    ])
  })

  it('counts memory promised to workers that just started', () => {
    expect(
      decideAdmission({
        minMemoryMb: 1500,
        availableMb: 2000,
        reservedMb: 1500,
        after: [],
        isTerminal: () => true,
      })
    ).toEqual({ admit: false, reason: '500 MB available, 1500 MB required' })
  })

  it('queues new workers under memory pressure even when MemAvailable looks fine (PROJ-216)', () => {
    const base = {
      minMemoryMb: 1500,
      availableMb: 5000,
      after: [],
      isTerminal: () => true,
    }
    expect(decideAdmission({ ...base, pressure: 35.5 })).toEqual({
      admit: false,
      reason: 'memory pressure 35.5% (launches pause at 20% or higher)',
    })
    expect(decideAdmission({ ...base, pressure: 4 })).toEqual({ admit: true })
  })

  it('reads memory pressure from PSI, and 0 where there is none', async () => {
    expect(
      await memoryPressure(
        async () =>
          'some avg10=27.31 avg60=3.00 avg300=1.00 total=1\nfull avg10=9.00'
      )
    ).toBe(27.31)
    expect(
      await memoryPressure(async () => {
        throw new Error('ENOENT')
      })
    ).toBe(0)
  })

  it('caps each worker below the machine so one build cannot take it all (PROJ-216)', () => {
    // A runner with 7.7 GB and a 1.5 GB reserve has room for one more 2 GB worker.
    expect(defaultWorkerMemoryMaxMb(7745)).toBe(4161)
    expect(defaultWorkerMemoryMaxMb(32_768)).toBe(29_184)
    expect(defaultWorkerMemoryMaxMb(3000)).toBe(2048)
  })

  it('sizes the default limit from cores and memory', () => {
    expect(defaultWorkerCap(16_384, 8)).toBe(4)
    expect(defaultWorkerCap(8192, 16)).toBe(3)
    expect(defaultWorkerCap(1024, 1)).toBe(1)
  })
})
