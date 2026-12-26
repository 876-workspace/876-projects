import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  queryRaw: vi.fn(),
  assignMissingFunding: vi.fn(),
  isUsageOutdated: vi.fn(),
  recomputeExecutionUsage: vi.fn(),
}))

vi.mock('../../db/index.js', () => ({
  prisma: {
    $queryRaw: m.queryRaw,
    $transaction: (work: (tx: unknown) => unknown) => work('tx'),
  },
  disconnectDb: vi.fn(),
}))
vi.mock('../../modules/delivery/delivery.usage.js', () => ({
  isUsageOutdated: m.isUsageOutdated,
  recomputeExecutionUsage: m.recomputeExecutionUsage,
}))
vi.mock('../../modules/delivery/delivery.usage-records.js', () => ({
  assignMissingFunding: m.assignMissingFunding,
  lockExecutions: vi.fn(),
}))

import {
  parseRecomputeUsageArgs,
  recomputeUsageBackfill,
} from '../recompute-usage.js'

beforeEach(() => {
  vi.clearAllMocks()
  m.assignMissingFunding.mockResolvedValue(0)
  m.isUsageOutdated.mockImplementation(async (_tenant, id) => id !== 'ex2')
})

describe('recompute-usage script', () => {
  it('parses --since and --apply flags and rejects invalid calendar dates', () => {
    expect(parseRecomputeUsageArgs([])).toEqual({ since: null, apply: false })
    expect(
      parseRecomputeUsageArgs(['--since', '2026-12-01', '--apply'])
    ).toEqual({ since: '2026-12-01', apply: true })
    expect(parseRecomputeUsageArgs(['--since=2026-12-06'])).toEqual({
      since: '2026-12-06',
      apply: false,
    })
    expect(() => parseRecomputeUsageArgs(['--since', '2026-02-30'])).toThrow(
      /Invalid --since/
    )
  })

  it.each([false, true])(
    'pages through the executions and writes only outdated ones (apply: %s)',
    async (apply) => {
      m.queryRaw
        .mockResolvedValueOnce([
          { tenant_id: 't1', execution_id: 'ex1' },
          { tenant_id: 't1', execution_id: 'ex2' },
        ])
        .mockResolvedValueOnce([{ tenant_id: 't2', execution_id: 'ex3' }])
      expect(
        await recomputeUsageBackfill({
          since: '2026-12-01',
          apply,
          pageSize: 2,
        })
      ).toEqual({
        apply,
        since: '2026-12-01',
        pages: 2,
        examined: 3,
        changed: 2,
      })
      expect(m.recomputeExecutionUsage.mock.calls.map(([, id]) => id)).toEqual(
        apply ? ['ex1', 'ex3'] : []
      )
      expect(m.assignMissingFunding).toHaveBeenCalledWith('t1', 'ex1', apply)
    }
  )
})
