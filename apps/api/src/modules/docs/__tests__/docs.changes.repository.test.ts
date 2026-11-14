import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ findMany: vi.fn() }))
vi.mock('../../../db/index.js', () => ({
  prisma: { run: { findMany: mocks.findMany } },
}))
vi.mock('../docs.requirements.repository.js', () => ({
  ownerEntitiesForPaths: vi.fn(),
}))

import { listCompletedRuns } from '../docs.changes.repository.js'

beforeEach(() => {
  vi.resetAllMocks()
  mocks.findMany.mockResolvedValue([])
})

describe('listCompletedRuns', () => {
  it('selects only completed Runs, newest first', async () => {
    await listCompletedRuns('tenant', 'project', null, 50)
    const args = mocks.findMany.mock.calls[0]![0]
    expect(args.where).toMatchObject({
      tenantId: 'tenant',
      projectId: 'project',
      status: 'completed',
      completedAt: { not: null },
    })
    expect(args.orderBy).toEqual([{ completedAt: 'desc' }, { id: 'desc' }])
    expect(args.take).toBe(50)
  })

  it('continues strictly after the cursor', async () => {
    await listCompletedRuns(
      'tenant',
      'project',
      { completedAt: 7n, id: 'r' },
      5
    )
    const args = mocks.findMany.mock.calls[0]![0]
    expect(args.where.completedAt).toEqual({ lte: 7n })
    expect(args.where.NOT).toEqual({ completedAt: 7n, id: { gte: 'r' } })
  })
})
