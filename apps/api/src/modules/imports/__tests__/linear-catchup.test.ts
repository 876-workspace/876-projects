import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  retrieve: vi.fn(),
  update: vi.fn(),
  updateMany: vi.fn(),
}))
vi.mock('../../issues/index.js', () => ({
  retrieveIssueForIntegration: h.retrieve,
  updateIssueForIntegration: h.update,
}))
vi.mock('../../../db/index.js', () => ({
  prisma: { externalWorkItemLink: { updateMany: h.updateMany } },
}))

const { catchUpLinearIssue, markLinearIssueSynced } = await import('../linear-catchup.js')

const link = { id: 'l1', workItemId: 'iss_1', lastSyncedAt: 1000n }
const issue = (over: Record<string, unknown> = {}) => ({
  id: 'iss_1', title: 'Old', description: 'd', priority: 'low', estimate: 1, dueDate: null,
  status: 'todo', updatedAt: 1000n, ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  h.retrieve.mockResolvedValue(issue())
})

describe('catchUpLinearIssue', () => {
  it('updates only the fields that changed in Linear on an issue nobody edited', async () => {
    const outcome = await catchUpLinearIssue('ten_1', link, { title: 'New', description: 'd', priority: 'low' }, 'in-progress')
    expect(outcome).toBe('updated')
    const patch = h.update.mock.calls[0]![2]
    expect(patch).toMatchObject({ title: 'New', status: 'in-progress' })
    expect(patch).not.toHaveProperty('description')
    expect(patch).not.toHaveProperty('priority')
    expect(patch).toHaveProperty('updatedAt')
    expect(h.updateMany).toHaveBeenCalledOnce()
  })

  it('reports a conflict and writes nothing when the issue was edited in 876 since the import', async () => {
    h.retrieve.mockResolvedValue(issue({ updatedAt: 1001n }))
    expect(await catchUpLinearIssue('ten_1', link, { title: 'New' }, null)).toBe('conflict')
    expect(h.update).not.toHaveBeenCalled()
  })

  it('is unchanged when Linear has nothing new, and missing when the issue is gone', async () => {
    expect(await catchUpLinearIssue('ten_1', link, { title: 'Old', priority: 'low' }, 'todo')).toBe('unchanged')
    expect(h.update).not.toHaveBeenCalled()
    h.retrieve.mockResolvedValue(null)
    expect(await catchUpLinearIssue('ten_1', link, { title: 'x' }, null)).toBe('missing')
  })
})

describe('markLinearIssueSynced', () => {
  it('stores the issue updatedAt as the last import write', async () => {
    h.retrieve.mockResolvedValue(issue({ updatedAt: 1500n }))
    await markLinearIssueSynced('ten_1', 'iss_1')
    expect(h.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { lastSyncedAt: 1500n } }))
  })
})
