import { describe, expect, it } from 'vitest'
import type { ExecutionRequest } from '@876/projects/contracts'
import { account, machine, NOW, reading } from './fleet-fixtures'
import {
  collectorOf,
  formatPlanMonthlyPrice,
  freshnessOf,
  groupByProvider,
  installedToolTooltip,
  machineLoad,
  machineState,
  planBucketNote,
  queueRows,
  shortenBucketNote,
  sparklinePath,
  waitText,
  windowUsages,
} from './fleet-view-model'

const request = (extra: Partial<ExecutionRequest> = {}): ExecutionRequest => ({
  id: 'r1',
  key: 'k1',
  state: 'running',
  reasonCode: null,
  reasonDetail: null,
  machineId: 'machine_1',
  orchestratorId: 'orch_1',
  runId: 'run_1',
  issueId: 'iss_1',
  issueIdentifier: 'PROJ-1',
  memoryMb: 2048,
  accountRef: null,
  ageSeconds: 120,
  expiresAt: null,
  leaseId: null,
  attemptNumber: 1,
  ...extra,
})

describe('machineState', () => {
  it('ranks offline, stale, draining, at capacity, degraded, online', () => {
    const waiting = request({
      state: 'queued',
      reasonCode: 'MACHINE_AT_CAPACITY',
    })
    expect(machineState(machine({ online: false }), [], NOW)).toBe('offline')
    expect(machineState(machine({ lastHeartbeatAt: NOW - 400 }), [], NOW)).toBe(
      'stale'
    )
    expect(machineState(machine({ draining: true }), [waiting], NOW)).toBe(
      'draining'
    )
    expect(machineState(machine(), [waiting], NOW)).toBe('at-capacity')
    expect(
      machineState(machine({ cleanup: { diskAlert: true } as never }), [], NOW)
    ).toBe('degraded')
    expect(machineState(machine(), [request()], NOW)).toBe('online')
  })
  it('does not call a lock wait capacity', () => {
    expect(
      machineState(
        machine(),
        [request({ state: 'blocked', reasonCode: 'OPERATION_LOCK_HELD' })],
        NOW
      )
    ).toBe('online')
  })
})

describe('machineLoad', () => {
  it('counts holding and waiting requests and sums reserved memory', () => {
    const load = machineLoad(machine(), [
      request(),
      request({ id: 'r2', state: 'reserved', memoryMb: 1024 }),
      request({ id: 'r3', state: 'queued', memoryMb: 4096 }),
      request({ id: 'r4', state: 'completed' }),
    ])
    expect(load).toMatchObject({ running: 2, waiting: 1, reservedMb: 3072 })
    expect(load.loadPercent).toBe(13)
  })
})

describe('queue', () => {
  it('lists holding requests first, then the longest waiting, with the reason', () => {
    const rows = queueRows({
      machines: [
        {
          machineId: 'machine_1',
          label: 'worker-1',
          online: true,
          requests: [
            request({
              id: 'a',
              state: 'queued',
              ageSeconds: 10,
              reasonCode: 'FAIR_SHARE',
            }),
            request({
              id: 'b',
              state: 'queued',
              ageSeconds: 90,
              reasonCode: 'MACHINE_AT_CAPACITY',
              reasonDetail: '2 workers running (limit 2)',
            }),
            request({ id: 'c', state: 'running' }),
          ],
        },
      ],
    })
    expect(rows.map((row) => row.id)).toEqual(['c', 'b', 'a'])
    expect(waitText(rows[1]!)).toBe(
      'The machine has no free slot: 2 workers running (limit 2)'
    )
    expect(waitText(rows[0]!)).toBeNull()
  })
})

describe('usage', () => {
  it('reads freshness from the newest window and says none when there is no reading', () => {
    const fresh = account({ windows: [reading({ observedAt: NOW - 60 })] })
    const aging = account({ windows: [reading({ observedAt: NOW - 1000 })] })
    const stale = account({ windows: [reading({ observedAt: NOW - 5000 })] })
    expect(freshnessOf(fresh, NOW).freshness).toBe('fresh')
    expect(freshnessOf(aging, NOW).freshness).toBe('aging')
    expect(freshnessOf(stale, NOW).freshness).toBe('stale')
    expect(freshnessOf(account(), NOW)).toEqual({
      freshness: 'none',
      observedAt: null,
    })
  })

  it('names the collector from the lease, and says when nobody reads the account', () => {
    const label = (id: string) => `label-${id}`
    expect(
      collectorOf(
        account({ collector: { machineId: 'm1', expiresAt: NOW + 500 } }),
        label
      ).label
    ).toBe('Read by label-m1')
    expect(collectorOf(account(), label).tone).toBe('warn')
  })

  it('shows percent left and the recorded history, and never invents a percent', () => {
    const subscription = reading({ usedPercent: 40, resetsAt: NOW + 3600 })
    const none = reading({
      windowKind: 'weekly',
      usedPercent: null,
      resetsAt: null,
    })
    const passed = reading({
      windowKind: 'monthly',
      usedPercent: 99,
      resetsAt: NOW - 5,
    })
    const [first, second, third] = windowUsages(
      account({
        windows: [subscription, none, passed],
        history: [
          {
            harnessKey: 'claude',
            bucket: 'subscription',
            windowKind: 'five_hour',
            scopeModel: null,
            points: [
              [NOW - 300, 10],
              [NOW - 200, null],
              [NOW - 100, 40],
            ],
          },
        ],
      }),
      NOW
    )
    expect(first).toMatchObject({
      name: '5-hour',
      remainingPercent: 60,
      resetText: '1h',
      history: [10, 40],
    })
    expect(second).toMatchObject({ remainingPercent: null, history: [] })
    expect(third).toMatchObject({ remainingPercent: null, resetText: null })
  })

  it('shows each account once under its provider', () => {
    const groups = groupByProvider([
      account({ accountRef: 'a', label: 'b-acct' }),
      account({ accountRef: 'a', label: 'b-acct' }),
      account({ accountRef: 'c', label: 'a-acct', providerKey: 'google' }),
    ])
    expect(groups.map((g) => [g.provider, g.accounts.length])).toEqual([
      ['anthropic', 1],
      ['google', 1],
    ])
  })

  it('draws a line only from two or more points', () => {
    expect(sparklinePath([50])).toBeNull()
    expect(sparklinePath([0, 100])).toBe('M0.0,24.0 L100.0,0.0')
  })

  it('formats plan monthly prices and falls back to other periods', () => {
    expect(
      formatPlanMonthlyPrice({
        prices: [
          { amount: '200', currency: 'USD', period: 'year' },
          { amount: '20', currency: 'USD', period: 'month' },
        ],
      })
    ).toBe('$20/mo')
    expect(
      formatPlanMonthlyPrice({
        prices: [{ amount: '19.99', currency: 'USD', period: 'month' }],
      })
    ).toBe('$19.99/mo')
    expect(
      formatPlanMonthlyPrice({
        prices: [{ amount: '200', currency: 'USD', period: 'year' }],
      })
    ).toBe('$200/yr')
    expect(formatPlanMonthlyPrice({ prices: [] })).toBeNull()
  })

  it('matches plan buckets to quota windows and shortens long bucket notes to one line', () => {
    const claudeUltra = {
      id: 'plan_claude_ultra',
      key: 'claude-ultra',
      name: 'Claude Ultra',
      prices: [{ amount: '200', currency: 'USD', period: 'month' }],
      buckets: [
        {
          key: 'weekly',
          windowMinutes: 10080,
          notes:
            '10x Pro usage every week*; No 5-hour limit for verified accounts (unverified accounts have a temporary 5-hour limit removed automatically once verified).',
        },
        {
          key: 'weekly_fable',
          windowMinutes: 10080,
          notes:
            'Fable included, up to half your weekly limit (50% of weekly limits*)',
        },
      ],
    }

    const weekly = planBucketNote(
      claudeUltra,
      reading({ windowKind: 'weekly', windowMinutes: 10080 })
    )
    expect(weekly).toEqual({
      summary:
        '10x Pro usage every week*; No 5-hour limit for verified accounts',
      full: '10x Pro usage every week*; No 5-hour limit for verified accounts (unverified accounts have a temporary 5-hour limit removed automatically once verified).',
    })
    expect(
      planBucketNote(
        claudeUltra,
        reading({ windowKind: 'five_hour', windowMinutes: 300 })
      )
    ).toBeNull()
    expect(
      planBucketNote(
        claudeUltra,
        reading({
          windowKind: 'weekly',
          windowMinutes: 10080,
          scopeModel: 'claude-fable-5-2',
        })
      )?.summary
    ).toBe(
      'Fable included, up to half your weekly limit (50% of weekly limits*)'
    )

    expect(
      shortenBucketNote(
        'A very long single clause without punctuation that keeps going past ninety six characters so it has to trim cleanly at a word boundary',
        60
      )
    ).toMatch(/^.{20,60}…$/)
  })

  it('formats installed tool tooltips with version when reported', () => {
    expect(
      installedToolTooltip(
        { harnessKey: 'claude-code', version: '2.1.10' },
        'Claude Code'
      )
    ).toBe('Claude Code 2.1.10')
    expect(
      installedToolTooltip(
        { harnessKey: 'antigravity', version: null },
        'Antigravity'
      )
    ).toBe('Antigravity')
    expect(
      installedToolTooltip(
        { harnessKey: 't3-code', version: '0.4.2' },
        't3-code'
      )
    ).toBe('T3 Code 0.4.2')
  })
})
