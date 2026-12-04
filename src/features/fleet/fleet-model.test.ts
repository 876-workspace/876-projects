import { describe, expect, it } from 'vitest'
import {
  accountIsStale,
  availabilityOf,
  bucketView,
  capacityView,
  diskView,
  formatGiB,
  machineStateLabel,
  nextAvailableByFamily,
  windowLabel,
} from './fleet-model'
import { NOW, account, fleet, machine, reading } from './fleet-fixtures'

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

  it('shows a countdown only while exhausted, and presumes a passed reset available', () => {
    const blocked = bucketView(
      reading({ state: 'exhausted', resetsAt: NOW + 3600 }),
      NOW
    )
    expect(blocked).toMatchObject({
      state: 'exhausted',
      resetsIn: 3600,
      resetCountdown: '1h',
    })
    const passed = bucketView(
      reading({ state: 'exhausted', resetsAt: NOW - 5 }),
      NOW
    )
    expect(passed).toMatchObject({
      state: 'available',
      provenance: 'inferred',
      resetCountdown: null,
    })
    expect(passed.window.startsWith('~')).toBe(true)
  })

  it('says why a window cannot be read after a later read failed', () => {
    expect(bucketView(reading({ observedAt: NOW - 60 }), NOW).status).toBe(
      'fresh'
    )
    expect(bucketView(reading({ observedAt: NOW - 700 }), NOW).status).toBe(
      'stale'
    )
    expect(
      bucketView(
        reading({
          observedAt: NOW - 60,
          unreadableReason: 'auth-required',
          unreadableAt: NOW - 30,
        }),
        NOW
      ).status
    ).toBe('unreadable: sign-in required')
  })

  it('reads an old available reading as unknown and flags it stale', () => {
    const view = bucketView(reading({ observedAt: NOW - 4000 }), NOW)
    expect(view).toMatchObject({ state: 'unknown', stale: true })
  })

  it('treats an account with no recent window as stale unless it is an API key', () => {
    expect(accountIsStale(account(), NOW)).toBe(true)
    expect(accountIsStale(account({ kind: 'api' }), NOW)).toBe(false)
    expect(accountIsStale(account({ windows: [reading()] }), NOW)).toBe(false)
    expect(
      accountIsStale(account({ stale: true, windows: [reading()] }), NOW)
    ).toBe(true)
  })
})

describe('availability', () => {
  it('is now when nothing blocks and the soonest reset of a blocked account otherwise', () => {
    expect(availabilityOf([reading()], NOW)).toEqual({ kind: 'now' })
    expect(
      availabilityOf(
        [
          reading({ state: 'exhausted', resetsAt: NOW + 600, bucket: 'a' }),
          reading({ state: 'exhausted', resetsAt: NOW + 7200, bucket: 'b' }),
        ],
        NOW
      )
    ).toEqual({ kind: 'at', at: NOW + 600 })
  })

  it('waits for the last window of a bucket and reports unknown without a reset time', () => {
    expect(
      availabilityOf(
        [
          reading({ state: 'exhausted', resetsAt: NOW + 600 }),
          reading({
            state: 'exhausted',
            resetsAt: NOW + 7200,
            windowKind: 'weekly',
          }),
        ],
        NOW
      )
    ).toEqual({ kind: 'at', at: NOW + 7200 })
    expect(
      availabilityOf([reading({ state: 'exhausted', resetsAt: null })], NOW)
    ).toEqual({ kind: 'unknown' })
  })
})

describe('next available per model family', () => {
  it('lists now first, then the others by reset time', () => {
    const resetAt = Date.UTC(2026, 10, 15, 18, 42) / 1000
    const families = nextAvailableByFamily(
      fleet({
        accounts: [
          account({
            label: 'account-2',
            accountRef: 'a',
            windows: [
              reading({ scopeModel: 'claude-sonnet', accountRef: 'a' }),
            ],
          }),
          account({
            label: 'agy',
            accountRef: 'b',
            windows: [
              reading({
                scopeModel: 'claude-sonnet',
                accountRef: 'b',
                state: 'exhausted',
                resetsAt: resetAt,
                observedAt: resetAt - 100,
              }),
            ],
          }),
        ],
      }),
      resetAt - 3600
    )
    expect(families).toHaveLength(1)
    expect(families[0]!.text).toBe(
      'claude-sonnet: now on account-2; agy at 18:42Z'
    )
  })

  it('shows a signed-out account as signed out and an unscoped one under its harness', () => {
    const families = nextAvailableByFamily(
      fleet({
        accounts: [
          account({
            label: 'codex1',
            accountRef: 'c',
            windows: [reading({ harnessKey: 'codex', accountRef: 'c' })],
          }),
          account({
            label: 'claude3',
            accountRef: 'd',
            windows: [reading({ accountRef: 'd' })],
          }),
        ],
        suspendedRoutes: [
          {
            id: 'r',
            scopeKey: 'k',
            harnessKey: 'claude',
            accountRef: 'd',
            model: null,
            bucket: null,
            status: 'suspended',
            reason: 'auth',
            resetAt: null,
            detail: null,
            observedAt: NOW,
            observedByExecutionId: null,
            createdAt: NOW,
            updatedAt: NOW,
          },
        ],
      }),
      NOW
    )
    expect(families.map((family) => family.text)).toEqual([
      'claude: claude3 signed out',
      'codex: now on codex1',
    ])
  })
})
