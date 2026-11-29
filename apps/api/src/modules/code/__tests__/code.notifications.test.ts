import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  prisma: {
    codePullRequestReviewer: { findMany: vi.fn() },
    gitHubUserLink: { findMany: vi.fn(), findFirst: vi.fn() },
    workItemDevelopmentLink: { findMany: vi.fn() },
    gitHubProjectConfig: { findMany: vi.fn() },
    project: { findMany: vi.fn() },
  },
}))
const create = vi.hoisted(() => vi.fn())
const filterEnabled = vi.hoisted(() => vi.fn())
vi.mock('../../../db/index.js', () => db)
vi.mock('../../automation/index.js', () => ({
  createNotificationRecord: create,
  filterEnabledRecipients: filterEnabled,
}))

import {
  notifyIntegrationDisconnected,
  notifyPullRequestEvents,
} from '../code.notifications.js'

const conn = { tenantId: 't1', fullName: 'o/r' }
const pr = {
  id: 'pr1',
  tenantId: 't1',
  number: 7,
  state: 'open',
  authorLogin: 'alice',
  authorIsBot: false,
  headSha: 'a'.repeat(40),
  checksHeadSha: 'a'.repeat(40),
}

beforeEach(() => {
  vi.clearAllMocks()
  filterEnabled.mockImplementation(
    async (_t: string, _k: string, ids: string[]) => ids
  )
  db.prisma.codePullRequestReviewer.findMany.mockResolvedValue([])
  db.prisma.gitHubUserLink.findMany.mockResolvedValue([])
  db.prisma.gitHubUserLink.findFirst.mockResolvedValue(null)
  db.prisma.workItemDevelopmentLink.findMany.mockResolvedValue([])
})

describe('code notifications', () => {
  it('skips users who disabled the kind', async () => {
    db.prisma.gitHubUserLink.findFirst.mockResolvedValue({ userId: 'u2' })
    filterEnabled.mockImplementation(
      async (_t: string, kind: string, ids: string[]) =>
        kind === 'code.checks-failed' ? [] : ids
    )
    await notifyPullRequestEvents(conn, pr, [
      'development.pull-request.changes-requested',
      'development.pull-request.checks-failed',
    ])
    expect(create.mock.calls.map((c) => c[1].kind)).toEqual([
      'code.changes-requested',
    ])
  })

  it('notifies a linked reviewer once, keyed without the delivery', async () => {
    db.prisma.codePullRequestReviewer.findMany.mockResolvedValue([
      { githubUserId: '9', stateAt: BigInt(Math.floor(Date.now() / 1000)) },
    ])
    db.prisma.gitHubUserLink.findMany.mockResolvedValue([
      { userId: 'u1', githubUserId: '9' },
    ])
    await notifyPullRequestEvents(conn, pr, [])
    await notifyPullRequestEvents(conn, pr, [])
    expect(create).toHaveBeenCalledTimes(2)
    const keys = create.mock.calls.map((c) => c[1].dedupeKey)
    expect(keys[0]).toBe(keys[1])
    expect(create.mock.calls[0]?.[1].kind).toBe('code.review-requested')
  })
  it('produces nothing for unlinked users, plain pushes or check churn', async () => {
    db.prisma.codePullRequestReviewer.findMany.mockResolvedValue([
      { githubUserId: '9', stateAt: BigInt(Math.floor(Date.now() / 1000)) },
    ])
    await notifyPullRequestEvents(conn, pr, [
      'development.pull-request.checks-passed',
      'development.pull-request.approved',
    ])
    expect(create).not.toHaveBeenCalled()
  })
  it('notifies the linked author of changes requested and failed checks', async () => {
    db.prisma.gitHubUserLink.findFirst.mockResolvedValue({ userId: 'u2' })
    await notifyPullRequestEvents(conn, pr, [
      'development.pull-request.changes-requested',
      'development.pull-request.checks-failed',
    ])
    expect(create.mock.calls.map((c) => c[1].kind)).toEqual([
      'code.changes-requested',
      'code.checks-failed',
    ])
  })
  it('does not notify bot authors', async () => {
    db.prisma.gitHubUserLink.findFirst.mockResolvedValue({ userId: 'u2' })
    await notifyPullRequestEvents(conn, { ...pr, authorIsBot: true }, [
      'development.pull-request.checks-failed',
    ])
    expect(create).not.toHaveBeenCalled()
  })
  it('sends merged to the Issue assignees once each', async () => {
    db.prisma.workItemDevelopmentLink.findMany.mockResolvedValue([
      { workItem: { assigneeUserId: 'u3' } },
      { workItem: { assigneeUserId: 'u3' } },
      { workItem: { assigneeUserId: null } },
    ])
    await notifyPullRequestEvents(conn, { ...pr, state: 'merged' }, [
      'development.pull-request.merged',
    ])
    expect(create).toHaveBeenCalledTimes(1)
    expect(create.mock.calls[0]?.[1].userId).toBe('u3')
  })
  it('tells admins when the integration is disconnected', async () => {
    db.prisma.gitHubUserLink.findMany.mockResolvedValue([
      { createdBy: 'admin1' },
      { createdBy: 'system' },
    ])
    db.prisma.gitHubProjectConfig.findMany.mockResolvedValue([
      { projectId: 'p1' },
    ])
    db.prisma.project.findMany.mockResolvedValue([{ leadUserId: 'lead1' }])
    await notifyIntegrationDisconnected({
      tenantId: 't1',
      installationId: 'i1',
      state: 'removed',
      at: 5,
    })
    expect(create.mock.calls.map((c) => c[1].userId).sort()).toEqual([
      'admin1',
      'lead1',
    ])
  })
})
