import { beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const tx = { workflowState: { findMany: vi.fn(), update: vi.fn() } }
  return {
    tx,
    prisma: {
      $transaction: vi.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
    },
  }
})
vi.mock('../../../db/index.js', () => ({ prisma: mocks.prisma }))
vi.mock('../../issues/index.js', () => ({
  createIssueTransaction: vi.fn(),
  backfillIssueTypeReferences: vi.fn(),
}))

import { reorderWorkflowStates } from '../work-structure.repository.js'

const categories = ['unstarted', 'started', 'completed']
const states = [
  { id: 'a', category: 'unstarted', position: 0 },
  { id: 'b', category: 'unstarted', position: 1 },
  { id: 'c', category: 'completed', position: 2 },
]

beforeEach(() => {
  mocks.tx.workflowState.findMany.mockResolvedValue(states)
  mocks.tx.workflowState.update.mockImplementation(async ({ where, data }) => ({
    ...states.find((state) => state.id === where.tenantId_id.id),
    position: data.position,
  }))
})

it('reorders the complete tenant defaults atomically and leaves unchanged rows alone', async () => {
  expect(
    await reorderWorkflowStates('t1', ['b', 'a', 'c'], categories, 10n)
  ).toEqual([
    { ...states[1], position: 0 },
    { ...states[0], position: 1 },
    states[2],
  ])
  expect(mocks.prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
    isolationLevel: 'Serializable',
  })
  expect(mocks.tx.workflowState.findMany).toHaveBeenCalledWith({
    where: { tenantId: 't1', teamId: null, archivedAt: null },
  })
  expect(mocks.tx.workflowState.update).toHaveBeenCalledTimes(2)
  expect(mocks.tx.workflowState.update).toHaveBeenCalledWith({
    where: {
      tenantId_id: { tenantId: 't1', id: 'b' },
      teamId: null,
      archivedAt: null,
    },
    data: { position: 0, updatedAt: 10n },
  })
})

it.each([['b'], ['a', 'b', 'foreign'], ['a', 'a', 'c'], ['c', 'a', 'b']])(
  'does not write a partial, duplicate, foreign/Team-owned or cross-category order: %j',
  async (...ids) => {
    expect(await reorderWorkflowStates('t1', ids, categories, 10n)).toBeNull()
    expect(mocks.tx.workflowState.update).not.toHaveBeenCalled()
  }
)
