import { describe, expect, it, vi } from 'vitest'

vi.mock('../../db/index.js', () => ({ prisma: {} }))
vi.mock('../execution-requests/index.js', () => ({ executionBoard: vi.fn() }))
vi.mock('../delivery/delivery.accounts-repository.js', () => ({}))
vi.mock('../delivery/delivery.machine-repository.js', () => ({}))
vi.mock('../delivery/delivery.quota-windows.js', () => ({}))

import type { ExecutionBoard } from '@876/projects/contracts'
import {
  boardRequests,
  confirmedRunning,
  freeSlots,
  queuedByReason,
  quotaWindows,
  remainingBasisPoints,
  requestsInScope,
} from './fleet-metric-runners.js'

const request = (
  over: Record<string, unknown>
): ExecutionBoard['machines'][number]['requests'][number] =>
  ({
    id: 'r',
    key: 'k',
    state: 'running',
    reasonCode: null,
    reasonDetail: null,
    machineId: 'm1',
    orchestratorId: 'o',
    runId: 'run_1',
    issueId: 'i',
    issueIdentifier: null,
    memoryMb: null,
    accountRef: null,
    ageSeconds: 0,
    expiresAt: null,
    ...over,
  }) as never

const board: ExecutionBoard = {
  machines: [
    {
      machineId: 'm1',
      label: 'main',
      online: true,
      slotsFree: 2,
      requests: [
        request({ state: 'running', runId: 'run_1' }),
        request({ state: 'recovering', reasonCode: 'MACHINE_OFFLINE' }),
        request({ state: 'starting' }),
        request({ state: 'queued', reasonCode: 'MACHINE_AT_CAPACITY' }),
        request({ state: 'blocked', reasonCode: 'ISSUE_CLAIMED' }),
        request({ state: 'queued', reasonCode: 'MACHINE_AT_CAPACITY' }),
        request({ state: 'queued' }),
      ],
    },
    {
      machineId: 'm2',
      label: 'foxy',
      online: true,
      slotsFree: 1,
      requests: [request({ state: 'running', runId: 'run_2' })],
    },
    { machineId: 'm3', label: 'old', online: false, slotsFree: 4, requests: [] },
    { machineId: 'm4', label: 'unknown', online: true, slotsFree: null, requests: [] },
  ],
}

describe('confirmed running workers', () => {
  const all = boardRequests(board)

  it('counts only requests the board confirms as running', () => {
    const result = confirmedRunning(all, 10)
    expect(result.value).toBe(2)
    expect(result.breakdown).toEqual([
      { key: 'm1', label: 'main', value: 1 },
      { key: 'm2', label: 'foxy', value: 1 },
    ])
  })

  it('scopes to a Project, a user and the caller access', () => {
    const runs = new Map([
      ['run_1', { projectId: 'prj_1', createdByUserId: 'usr_1' }],
      ['run_2', { projectId: 'prj_2', createdByUserId: 'usr_2' }],
    ])
    const access = { projectIds: ['prj_1', 'prj_2'], allowShared: false, teamIds: undefined }
    const scoped = (scope: never, a: typeof access | null = access) =>
      confirmedRunning(requestsInScope(all, runs, { scope, access: a }), 10).value
    expect(scoped({ type: 'project', id: 'prj_1' } as never)).toBe(1)
    expect(scoped({ type: 'user', id: 'usr_2' } as never)).toBe(1)
    expect(scoped({ type: 'organization' } as never)).toBe(2)
    expect(
      scoped({ type: 'organization' } as never, { ...access, projectIds: ['prj_2'] })
    ).toBe(1)
  })
})

describe('queued requests', () => {
  it('counts waiting requests by hold reason and names a missing reason None', () => {
    const result = queuedByReason(boardRequests(board), 10)
    expect(result.value).toBe(4)
    expect(result.breakdown).toEqual([
      { key: 'machine-at-capacity', label: 'Machine at capacity', value: 2 },
      { key: 'issue-claimed', label: 'Issue claimed', value: 1 },
      { key: 'none', label: 'None', value: 1 },
    ])
  })
})

describe('free worker slots', () => {
  it('sums online machines with a known size and skips the others', () => {
    const result = freeSlots(board, 10)
    expect(result.value).toBe(3)
    expect(result.breakdown?.map((row) => row.key)).toEqual(['m1', 'm2'])
  })

  it('is unavailable when no machine reports its size', () => {
    expect(() => freeSlots({ machines: [] }, 10)).toThrow(
      expect.objectContaining({ code: 'metrics/nothing-to-measure' })
    )
  })
})

describe('quota remaining', () => {
  const reading = (over: Record<string, unknown>) =>
    ({
      harnessKey: 'claude',
      accountRef: 'a1',
      bucket: 'claude',
      windowKind: 'five_hour',
      scopeModel: null,
      usedPercent: 40,
      state: 'available',
      observedAt: 1_700_000_000 - 120,
      ...over,
    }) as never
  const now = 1_700_000_000

  it('takes the lowest remaining and never sums or averages windows', () => {
    const result = quotaWindows(
      [
        {
          accountRef: 'a1',
          label: 'claude2',
          windows: [
            reading({ usedPercent: 40 }),
            reading({ windowKind: 'weekly', usedPercent: 90 }),
          ],
        },
        {
          accountRef: 'a2',
          label: 'codex',
          windows: [reading({ accountRef: 'a2', harnessKey: 'codex', usedPercent: 10 })],
        },
      ],
      now,
      10
    )
    expect(result.value).toBe(1000)
    expect(result.breakdown?.map((row) => row.value)).toEqual([1000, 6000, 9000])
    expect(result.breakdown![0]!.label).toContain('claude2, weekly')
    expect(result.breakdown![0]!.label).toContain('2m ago')
  })

  it('counts an exhausted window as nothing left and skips one without a reading', () => {
    expect(remainingBasisPoints(reading({ state: 'exhausted', usedPercent: null }))).toBe(0)
    expect(remainingBasisPoints(reading({ usedPercent: null }))).toBeNull()
    expect(remainingBasisPoints(reading({ usedPercent: 130 }))).toBe(0)
  })

  it('is unavailable without a reading', () => {
    expect(() => quotaWindows([{ accountRef: 'a', label: 'a', windows: [] }], now, 10)).toThrow(
      expect.objectContaining({ code: 'metrics/nothing-to-measure' })
    )
  })
})
