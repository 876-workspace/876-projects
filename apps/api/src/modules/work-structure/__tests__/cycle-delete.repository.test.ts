import { expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const tx = {
    $queryRaw: vi.fn(),
    issue: { findFirst: vi.fn() },
    cycle: { update: vi.fn() },
  }
  return {
    tx,
    prisma: {
      $transaction: vi.fn(
        async (run: (client: typeof tx) => Promise<unknown>) => run(tx)
      ),
    },
  }
})
vi.mock('../../../db/index.js', () => ({ prisma: mocks.prisma }))
vi.mock('../../issues/index.js', () => ({ assignIssueStructure: vi.fn() }))

import { softDeleteCycle } from '../cycles.repository.js'

it('locks a tenant-owned live cycle before testing membership and refuses nonempty cycles', async () => {
  mocks.tx.$queryRaw.mockResolvedValue([{ id: 'cyc_1' }])
  mocks.tx.issue.findFirst.mockResolvedValue({ id: 'iss_1' })

  await expect(softDeleteCycle('tnt_1', 'cyc_1', 123n)).resolves.toBe(
    'assigned-issues'
  )
  expect(mocks.tx.$queryRaw.mock.calls[0]?.[0].join('')).toContain('FOR UPDATE')
  expect(mocks.tx.$queryRaw.mock.calls[0]?.slice(1)).toEqual(['tnt_1', 'cyc_1'])
  expect(mocks.tx.issue.findFirst).toHaveBeenCalledExactlyOnceWith({
    where: { tenantId: 'tnt_1', cycleId: 'cyc_1' },
    select: { id: true },
  })
  expect(mocks.tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
    mocks.tx.issue.findFirst.mock.invocationCallOrder[0]!
  )
  expect(mocks.tx.cycle.update).not.toHaveBeenCalled()
})

it('soft-deletes only an empty cycle and never writes an Issue', async () => {
  mocks.tx.$queryRaw.mockResolvedValue([{ id: 'cyc_1' }])
  mocks.tx.issue.findFirst.mockResolvedValue(null)
  await expect(softDeleteCycle('tnt_1', 'cyc_1', 123n)).resolves.toBe('deleted')
  expect(mocks.tx.cycle.update).toHaveBeenCalledExactlyOnceWith({
    where: { tenantId_id: { tenantId: 'tnt_1', id: 'cyc_1' } },
    data: { deletedAt: 123n, updatedAt: 123n },
  })
})

it('does not check membership or mutate a missing or foreign cycle', async () => {
  mocks.tx.$queryRaw.mockResolvedValue([])
  await expect(softDeleteCycle('tnt_1', 'foreign', 123n)).resolves.toBe(
    'missing'
  )
  expect(mocks.tx.issue.findFirst).not.toHaveBeenCalled()
  expect(mocks.tx.cycle.update).not.toHaveBeenCalled()
})
