import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { KnowledgeActor } from '../../software/project-access.js'

const mocks = vi.hoisted(() => ({
  scope: vi.fn(),
  teams: vi.fn(),
  select: vi.fn(),
  followable: vi.fn(),
  follow: vi.fn(),
}))
vi.mock('../../software/project-access.js', () => ({
  canReadSharedScope: (actor: KnowledgeActor) => actor.memberType === 'member',
  getAccessibleProjectScope: mocks.scope,
  readableTeamIdsFor: mocks.teams,
}))
vi.mock('../status-update-feed.repository.js', () => ({
  selectFeed: mocks.select,
  subjectCanBeFollowed: mocks.followable,
}))
vi.mock('../../../db/index.js', () => ({
  prisma: { follower: { upsert: mocks.follow } },
}))
const service = await import('../status-update-feed.service.js')

const viewer = {
  tenantId: 'tenant_1',
  actor: {
    kind: 'person' as const,
    userId: 'user_1',
    memberType: 'member' as const,
    executionId: null,
    delegatedProjectId: null,
  },
}
const row = (id: string, ordinal: bigint) => ({
  id,
  subjectId: 'p1',
  subjectType: 'project',
  subjectName: 'Public Project',
  publishedAt: 1800000000n,
  ordinal,
  health: 'on-track',
  excerpt: 'Update',
  body: null,
  contentFormat: 'markdown',
  followed: true,
  directlyFollowed: true,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.scope.mockResolvedValue({
    unrestricted: false,
    readableIds: new Set(['p1']),
  })
  mocks.teams.mockResolvedValue(['team_1'])
  mocks.select.mockResolvedValue([row('u2', 200n), row('u1', 199n)])
  mocks.followable.mockResolvedValue(true)
})

describe('workspace project update feed', () => {
  it('uses keyset paging for same-second publications and re-resolves permissions per read', async () => {
    const first = await service.listStatusUpdateFeed(viewer, {
      mode: 'following',
      limit: 1,
    })
    expect(first.data?.items.map((item) => item.id)).toEqual(['u2'])
    const after = first.data!.next!
    expect(service.parseUpdateCursor(after)).toEqual({
      publishedAt: 1800000000n,
      ordinal: 200n,
    })
    mocks.scope.mockResolvedValue({
      unrestricted: false,
      readableIds: new Set(),
    })
    mocks.select.mockResolvedValue([])
    const second = await service.listStatusUpdateFeed(viewer, {
      mode: 'following',
      limit: 1,
      after,
    })
    expect(second.data).toEqual({ items: [], next: null })
    expect(mocks.select).toHaveBeenLastCalledWith(
      expect.objectContaining({ projectIds: [] }),
      expect.objectContaining({ mode: 'following' }),
      expect.objectContaining({
        cursor: expect.objectContaining({ ordinal: 200n }),
      })
    )
    expect(mocks.scope).toHaveBeenCalledTimes(2)
  })
  it('hides unknown Teams and rejects malformed cursors before reading stored content', async () => {
    expect(
      (
        await service.listStatusUpdateFeed(viewer, {
          mode: 'recent',
          limit: 20,
          teamId: 'team_private',
        })
      ).data
    ).toEqual({ items: [], next: null })
    expect(
      (
        await service.listStatusUpdateFeed(viewer, {
          mode: 'recent',
          limit: 20,
          after: 'invalid%',
        })
      ).error?.code
    ).toBe('projects/invalid-request')
    expect(mocks.select).not.toHaveBeenCalled()
  })
  it('checks the exact published update and feeds the original body only after authorization', async () => {
    mocks.select
      .mockResolvedValueOnce([{ ...row('u2', 200n), body: 'Original content' }])
      .mockResolvedValueOnce([])
    expect((await service.readFeedUpdate(viewer, 'u2')).data?.body).toBe(
      'Original content'
    )
    expect(mocks.select).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user_1' }),
      { mode: 'recent', limit: 1 },
      { updateId: 'u2' }
    )
    expect((await service.readFeedUpdate(viewer, 'u2')).error?.code).toBe(
      'projects/status-update-not-found'
    )
  })
  it('uses the verified actor for follow and cannot follow a hidden subject', async () => {
    const change = {
      subjectType: 'initiative' as const,
      subjectId: 'i1',
      following: true,
    }
    mocks.followable.mockResolvedValueOnce(false)
    expect((await service.setUpdateFollowing(viewer, change)).error?.code).toBe(
      'projects/status-update-not-found'
    )
    expect(mocks.follow).not.toHaveBeenCalled()
    expect((await service.setUpdateFollowing(viewer, change)).data).toEqual(
      change
    )
    expect(mocks.follow).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId_subjectType_subjectId_userId: {
            tenantId: 'tenant_1',
            userId: 'user_1',
            subjectType: 'initiative',
            subjectId: 'i1',
          },
        },
      })
    )
  })
})
