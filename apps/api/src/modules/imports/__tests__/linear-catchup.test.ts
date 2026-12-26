import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  retrieve: vi.fn(),
  update: vi.fn(),
  updateMany: vi.fn(),
}))
vi.mock(
  '../../issues/index.js',
  () => import('../../issues/issues.integration.js')
)
vi.mock('../../issues/issues.repository.js', () => ({
  retrieveForIntegration: h.retrieve,
  updateForIntegration: h.update,
}))
vi.mock('../../labels/index.js', () => ({}))
vi.mock('../../work-structure/index.js', () => ({
  resolveWorkflowStateByKey: async (_tenant: string, key: string) => ({
    id: 'ws_' + key,
    key,
    category: key === 'done' ? 'completed' : 'started',
  }),
}))
vi.mock('../../../db/index.js', () => ({
  prisma: { externalWorkItemLink: { updateMany: h.updateMany } },
}))

const { catchUpLinearIssue, markLinearIssueSynced } =
  await import('../linear-catchup.js')

const link = { id: 'l1', workItemId: 'iss_1', lastSyncedAt: 1000n }
const issue = (over: Record<string, unknown> = {}) => ({
  id: 'iss_1',
  title: 'Old',
  description: 'd',
  priority: 'low',
  estimate: 1,
  dueDate: null,
  status: 'todo',
  updatedAt: 1000n,
  ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  h.retrieve.mockResolvedValue(issue())
})

describe('catchUpLinearIssue', () => {
  it('updates only the fields that changed in Linear on an issue nobody edited', async () => {
    const outcome = await catchUpLinearIssue(
      'ten_1',
      link,
      { title: 'New', description: 'd', priority: 'low' },
      'in-progress'
    )
    expect(outcome).toBe('updated')
    const patch = h.update.mock.calls[0]![2]
    expect(patch).toMatchObject({ title: 'New', status: 'in-progress' })
    expect(patch).not.toHaveProperty('description')
    expect(patch).not.toHaveProperty('priority')
    expect(patch).toHaveProperty('updatedAt')
    expect(h.updateMany).toHaveBeenCalledOnce()
  })

  // Regression: PROJ-1150, Linear catch-up previously changed only the key.
  it('sets the completion time on close and clears it on reopen', async () => {
    await catchUpLinearIssue('ten_1', link, { title: 'Old' }, 'done')
    const closed = h.update.mock.calls[0]![2]
    expect(closed).toMatchObject({
      workflowStateId: 'ws_done',
      completedAt: closed.updatedAt,
      canceledAt: null,
    })
    h.retrieve.mockResolvedValue(
      issue({
        status: 'done',
        completedAt: 5n,
        workflowState: { category: 'completed' },
      })
    )
    await catchUpLinearIssue('ten_1', link, { title: 'Old' }, 'todo')
    expect(h.update.mock.calls[1]![2]).toMatchObject({
      workflowStateId: 'ws_todo',
      completedAt: null,
      canceledAt: null,
    })
  })

  it('reports a conflict and writes nothing when the issue was edited in 876 since the import', async () => {
    h.retrieve.mockResolvedValue(issue({ updatedAt: 1001n }))
    expect(
      await catchUpLinearIssue('ten_1', link, { title: 'New' }, null)
    ).toBe('conflict')
    expect(h.update).not.toHaveBeenCalled()
  })

  it('is unchanged when Linear has nothing new, and missing when the issue is gone', async () => {
    expect(
      await catchUpLinearIssue(
        'ten_1',
        link,
        { title: 'Old', priority: 'low' },
        'todo'
      )
    ).toBe('unchanged')
    expect(h.update).not.toHaveBeenCalled()
    h.retrieve.mockResolvedValue(null)
    expect(await catchUpLinearIssue('ten_1', link, { title: 'x' }, null)).toBe(
      'missing'
    )
  })
})
