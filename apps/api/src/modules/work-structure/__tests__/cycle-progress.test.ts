import { describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  issue: { findMany: vi.fn() },
  issueEvent: { findMany: vi.fn() },
}))
vi.mock('../../../db/index.js', () => ({ prisma: db }))
vi.mock('../../issues/index.js', () => ({ assignIssueStructure: vi.fn() }))

import { cycleProgress } from '../cycles.repository.js'

describe('cycle progress', () => {
  it('derives counts, estimates and scope changes from Issue state and history', async () => {
    db.issue.findMany.mockResolvedValue([
      { estimate: 3, workflowState: { category: 'started' } },
      { estimate: 5, workflowState: { category: 'completed' } },
      { estimate: null, workflowState: { category: 'unstarted' } },
    ])
    db.issueEvent.findMany.mockResolvedValue([
      { fromValue: null, toValue: 'cycle_1' },
      { fromValue: 'cycle_1', toValue: 'cycle_2' },
    ])
    expect(await cycleProgress('tenant_1', 'cycle_1', 100, 200)).toEqual({
      total: 3, started: 1, completed: 1, estimatePoints: 8,
      startedEstimatePoints: 3, completedEstimatePoints: 5,
      scopeAdded: 1, scopeRemoved: 1,
    })
    expect(db.issueEvent.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ tenantId: 'tenant_1', createdAt: { gte: 100n, lt: 200n } }),
    }))
  })
})
