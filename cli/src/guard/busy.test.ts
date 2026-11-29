import { describe, expect, it } from 'vitest'
import {
  MIN_RETRY_AFTER_SEC,
  computeRetryAfterSec,
  formatElapsedAge,
  formatHostBusyBlock,
} from './busy.js'

describe('host-busy formatter and retry-after computation', () => {
  it('computes retry-after as rounded-up p90 minus elapsed with a 60s minimum', () => {
    expect(computeRetryAfterSec({ p90DurationMs: 420_000, elapsedMs: 180_000 })).toBe(240)
    expect(computeRetryAfterSec({ p90DurationMs: 120_100, elapsedMs: 0 })).toBe(121)
    expect(computeRetryAfterSec({ p90DurationMs: 70_000, elapsedMs: 50_000 })).toBe(MIN_RETRY_AFTER_SEC)
    expect(computeRetryAfterSec({ p90DurationMs: null, elapsedMs: 10_000 })).toBe(MIN_RETRY_AFTER_SEC)
    expect(computeRetryAfterSec({ p90DurationMs: 30_000, elapsedMs: 45_000 })).toBe(MIN_RETRY_AFTER_SEC)
  })

  it('formats elapsed durations concisely', () => {
    expect(formatElapsedAge(0)).toBe('0s')
    expect(formatElapsedAge(45_900)).toBe('45s')
    expect(formatElapsedAge(180_000)).toBe('3m')
    expect(formatElapsedAge(3_900_000)).toBe('1h 5m')
    expect(formatElapsedAge(7_200_000)).toBe('2h')
  })

  it('formats the exact 5-line exit-75 block with holder details', () => {
    const block = formatHostBusyBlock({
      machine: 'worker-1',
      jobClass: 'check',
      key: 'tsc:apps-api',
      waitedMs: 90_000,
      holder: {
        command: 'tsc --noEmit -p apps/api',
        pid: 41822,
        rssMb: 2.9 * 1024,
        elapsedMs: 180_000,
        who: 'orchestrator in 876-projects',
        p90DurationMs: 420_000,
      },
    })

    expect(block).toBe(
      [
        '876-host-busy: machine=worker-1 class=check key=tsc:apps-api waited=90s retry-after=240s',
        'holder: tsc --noEmit -p apps/api (pid 41822, 2.9 GB, running 3m, orchestrator in 876-projects)',
        'This command did NOT run. Do not retry it right away and do not start another heavy command.',
        'Do other work that does not compile, test or build, then run the same command again after retry-after.',
        'If you have nothing else to do, stop and report this check as: could-not-run-here: host busy.',
      ].join('\n'),
    )
  })

  it('handles missing holders and overrides retryAfterSec while enforcing the 60s minimum', () => {
    const block = formatHostBusyBlock({
      machine: 'dev box',
      jobClass: 'build',
      key: 'next-build:web',
      waitedMs: 90_000,
      retryAfterSec: 12,
      holder: null,
      reason: 'MemAvailable below reserve',
    })

    expect(block.split('\n')).toEqual([
      '876-host-busy: machine=dev-box class=build key=next-build:web waited=90s retry-after=60s',
      'holder: none (MemAvailable below reserve)',
      'This command did NOT run. Do not retry it right away and do not start another heavy command.',
      'Do other work that does not compile, test or build, then run the same command again after retry-after.',
      'If you have nothing else to do, stop and report this check as: could-not-run-here: host busy.',
    ])
  })
})
