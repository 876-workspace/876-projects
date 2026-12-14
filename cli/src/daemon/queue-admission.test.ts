import { describe, expect, it } from 'vitest'

import {
  availableMemoryMb,
  capacityWarnings,
  heavyConcurrencyLimit,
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

  it('warns at the worker limit and for fair share', () => {
    const base = { workers: 2, maxWorkers: 2, orchestratorQueued: 0 }
    expect(capacityWarnings(base)).toEqual([
      {
        code: 'MACHINE_AT_CAPACITY',
        message: '2 workers running, this machine allows 2; new launches wait for a slot.',
      },
    ])
    expect(capacityWarnings({ ...base, workers: 1 })).toEqual([])
    expect(capacityWarnings({ ...base, workers: null })).toEqual([])
    expect(capacityWarnings({ ...base, maxWorkers: null })).toEqual([])
    expect(
      capacityWarnings({ ...base, workers: 0, orchestratorQueued: 2 })
    ).toEqual([
      expect.objectContaining({
        code: 'FAIR_SHARE',
        message: expect.stringContaining('already has 2 queued requests'),
      }),
    ])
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

  it('sizes the default limit from cores', () => {
    expect(heavyConcurrencyLimit(8)).toBe(4)
    expect(heavyConcurrencyLimit(16)).toBe(8)
    expect(heavyConcurrencyLimit(1)).toBe(1)
  })
})
