import { describe, expect, it } from 'vitest'
import {
  capacityView,
  diskView,
  formatGiB,
  machineStateLabel,
  windowLabel,
} from './fleet-model'
import { machine, reading } from './fleet-fixtures'

describe('machine state and capacity', () => {
  it('labels offline before draining, and draining before online', () => {
    expect(machineStateLabel({ online: true, draining: false })).toBe('Online')
    expect(machineStateLabel({ online: true, draining: true })).toBe('Draining')
    expect(machineStateLabel({ online: false, draining: true })).toBe('Offline')
  })

  it('reads memory use and pressure from the snapshot', () => {
    expect(capacityView(machine())).toMatchObject({
      usedPercent: 63,
      pressure: 2,
      pressureLabel: 'Low',
    })
    const high = machine()
    high.snapshot!.memoryPressure = 25
    expect(capacityView(high).pressureLabel).toBe('High')
  })

  it('says unknown, not zero, when no snapshot was sent', () => {
    const view = capacityView(machine({ snapshot: null }))
    expect(view).toMatchObject({ usedPercent: null, pressureLabel: 'Unknown' })
    expect(view.totalBytes).toBe(8 * 1024 ** 3)
  })

  it('computes disk use and carries the cleanup alert', () => {
    expect(diskView(machine())).toMatchObject({ usedPercent: 60, alert: false })
    expect(
      diskView(
        machine({
          cleanup: {
            trigger: 'hourly',
            finishedAt: 1,
            actions: 0,
            proposals: 0,
            diskUsedPercent: 91,
            diskAlert: true,
          },
        })
      ).alert
    ).toBe(true)
  })

  it('formats sizes', () => {
    expect(formatGiB(3.5 * 1024 ** 3)).toBe('3.5 GB')
    expect(formatGiB(null)).toBe('Unknown')
  })
})

describe('quota buckets', () => {
  it('marks a window whose length is unknown or inferred with a tilde', () => {
    expect(windowLabel(reading())).toBe('5-hour')
    expect(windowLabel(reading({ windowMinutes: null }))).toBe('~5-hour')
    expect(windowLabel(reading({ provenance: 'inferred' }))).toBe('~5-hour')
  })
})
