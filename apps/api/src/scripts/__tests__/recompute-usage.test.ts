import { beforeEach, describe, expect, it, vi } from 'vitest'

const { queryRaw, recomputeExecutionUsage } = vi.hoisted(() => ({
  queryRaw: vi.fn(),
  recomputeExecutionUsage: vi.fn(),
}))

vi.mock('../../db/index.js', () => ({
  prisma: { $queryRaw: queryRaw },
  disconnectDb: vi.fn(),
}))
vi.mock('../../modules/delivery/delivery.usage.js', () => ({
  recomputeExecutionUsage,
}))

import {
  parseRecomputeUsageArgs,
  recomputeUsageBackfill,
} from '../recompute-usage.js'

beforeEach(() => {
  vi.clearAllMocks()
  recomputeExecutionUsage.mockResolvedValue({})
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

  it('pages through matching executions and only recomputes when apply is true', async () => {
    queryRaw
      .mockResolvedValueOnce([
        { tenant_id: 't1', execution_id: 'ex1' },
        { tenant_id: 't1', execution_id: 'ex2' },
      ])
      .mockResolvedValueOnce([{ tenant_id: 't2', execution_id: 'ex3' }])

    const dry = await recomputeUsageBackfill({
      since: '2026-12-01',
      apply: false,
      pageSize: 2,
    })
    expect(dry).toEqual({
      apply: false,
      since: '2026-12-01',
      pages: 2,
      examined: 3,
      recomputed: 0,
    })
    expect(recomputeExecutionUsage).not.toHaveBeenCalled()

    queryRaw
      .mockResolvedValueOnce([
        { tenant_id: 't1', execution_id: 'ex1' },
        { tenant_id: 't1', execution_id: 'ex2' },
      ])
      .mockResolvedValueOnce([{ tenant_id: 't2', execution_id: 'ex3' }])

    const applied = await recomputeUsageBackfill({
      since: '2026-12-01',
      apply: true,
      pageSize: 2,
    })
    expect(applied).toEqual({
      apply: true,
      since: '2026-12-01',
      pages: 2,
      examined: 3,
      recomputed: 3,
    })
    expect(recomputeExecutionUsage).toHaveBeenCalledTimes(3)
    expect(recomputeExecutionUsage).toHaveBeenNthCalledWith(1, 't1', 'ex1')
    expect(recomputeExecutionUsage).toHaveBeenNthCalledWith(2, 't1', 'ex2')
    expect(recomputeExecutionUsage).toHaveBeenNthCalledWith(3, 't2', 'ex3')
  })
})
