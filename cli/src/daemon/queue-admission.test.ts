import { describe, expect, it } from 'vitest'

import {
  availableMemoryMb,
  decideAdmission,
  defaultWorkerCap,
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

  it('queues past the machine limit and says why', () => {
    const base = {
      minMemoryMb: 100,
      availableMb: 5000,
      after: [],
      isTerminal: () => true,
    }
    expect(
      decideAdmission({ ...base, workers: { running: 2, max: 2 } })
    ).toEqual({
      admit: false,
      reason: '2 workers running, this machine allows 2',
    })
    expect(
      decideAdmission({ ...base, workers: { running: 1, max: 2 } })
    ).toEqual({ admit: true })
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

  it('sizes the default limit from cores and memory', () => {
    expect(defaultWorkerCap(16_384, 8)).toBe(4)
    expect(defaultWorkerCap(8192, 16)).toBe(3)
    expect(defaultWorkerCap(1024, 1)).toBe(1)
  })
})
