import { beforeEach, describe, expect, it, vi } from 'vitest'

const tx = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  issue: { findFirst: vi.fn(), delete: vi.fn() },
  issueEvent: { create: vi.fn() },
  activityEvent: { create: vi.fn() },
  comment: { findMany: vi.fn() },
  discussion: { delete: vi.fn() },
  discussionPost: { findMany: vi.fn() },
  project: { delete: vi.fn() },
  reaction: { deleteMany: vi.fn() },
}))
vi.mock('../../../db/index.js', () => ({
  prisma: {
    ...tx,
    $transaction: (fn: (t: typeof tx) => unknown) => fn(tx),
  },
}))

const issues = await import('../../issues/issues.repository.js')
const discussions = await import('../../discussions/discussions.repository.js')
const projects = await import('../../projects/projects.repository.js')

beforeEach(() => vi.resetAllMocks())

describe('hard delete removes reactions on child subjects', () => {
  it('issue: deletes comment reactions before the issue row', async () => {
    tx.issue.findFirst.mockResolvedValue({ id: 'iss_1', deletedAt: null })
    tx.issueEvent.create.mockResolvedValue({
      ordinal: 1n,
      issueId: 'iss_1',
      id: 'e',
      createdAt: 1n,
      type: 'deleted',
    })
    tx.comment.findMany.mockResolvedValue([{ id: 'cmt_1' }, { id: 'cmt_2' }])
    const order: string[] = []
    tx.reaction.deleteMany.mockImplementation(async () => order.push('rx'))
    tx.issue.delete.mockImplementation(async () => order.push('issue'))
    await issues.deleteIssueWithActivity('ten_a', 'iss_1', 1n, true, {
      actorType: 'system',
    })
    expect(tx.reaction.deleteMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'ten_a',
        subjectType: 'issue_comment',
        subjectId: { in: ['cmt_1', 'cmt_2'] },
      },
    })
    expect(order).toEqual(['rx', 'issue'])
  })

  it('discussion: deletes post reactions in the same transaction', async () => {
    tx.discussionPost.findMany.mockResolvedValue([
      { id: 'dpt_1', tenantId: 'ten_a' },
    ])
    await discussions.hardDeleteDiscussion('dis_1')
    expect(tx.reaction.deleteMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'ten_a',
        subjectType: 'discussion_post',
        subjectId: { in: ['dpt_1'] },
      },
    })
    expect(tx.discussion.delete).toHaveBeenCalledWith({ where: { id: 'dis_1' } })
  })

  it('project: deletes reactions on cascaded discussion posts', async () => {
    tx.discussionPost.findMany.mockResolvedValue([{ id: 'dpt_9' }])
    await projects.hardDelete('ten_a', 'prj_1')
    expect(tx.discussionPost.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: 'ten_a', discussion: { projectId: 'prj_1' } },
      })
    )
    expect(tx.reaction.deleteMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'ten_a',
        subjectType: 'discussion_post',
        subjectId: { in: ['dpt_9'] },
      },
    })
    expect(tx.project.delete).toHaveBeenCalledWith({ where: { id: 'prj_1' } })
  })
})
