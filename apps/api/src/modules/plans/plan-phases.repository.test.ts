import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ groupBy: vi.fn() }))

vi.mock('../../db/index.js', () => ({
  prisma: { brief: { groupBy: mocks.groupBy } },
}))

import { countBriefsByPhase } from './plan-phases.repository.js'

describe('countBriefsByPhase', () => {
  it('groups Brief counts by Phase within the tenant', async () => {
    mocks.groupBy.mockResolvedValue([
      { phaseId: 'p1', status: 'completed', _count: { _all: 2 } },
      { phaseId: 'p1', status: 'running', _count: { _all: 1 } },
      { phaseId: 'p2', status: 'failed', _count: { _all: 3 } },
      { phaseId: null, status: 'ready', _count: { _all: 9 } },
    ])
    const counts = await countBriefsByPhase('ten_1', ['p1', 'p2'])
    expect(mocks.groupBy).toHaveBeenCalledWith({
      by: ['phaseId', 'status'],
      where: { tenantId: 'ten_1', phaseId: { in: ['p1', 'p2'] } },
      _count: { _all: true },
    })
    expect(counts.get('p1')).toEqual([
      { status: 'completed', count: 2 },
      { status: 'running', count: 1 },
    ])
    expect(counts.get('p2')).toEqual([{ status: 'failed', count: 3 }])
  })

  it('does not query without Phases', async () => {
    mocks.groupBy.mockClear()
    expect((await countBriefsByPhase('ten_1', [])).size).toBe(0)
    expect(mocks.groupBy).not.toHaveBeenCalled()
  })
})
