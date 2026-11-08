import { beforeEach, describe, expect, it, vi } from 'vitest'

const ok = { data: { items: [], hasMore: false }, error: null }
const mocks = vi.hoisted(() => ({
  issues: { listVisibleIssues: vi.fn(), retrieveVisibleIssue: vi.fn() },
  workStructure: {
    listVisibleGoals: vi.fn(),
    retrieveVisibleGoal: vi.fn(),
    goalDetails: {
      listVisibleGoalComments: vi.fn(),
      createComment: vi.fn(),
      setGoalCommentVisibility: vi.fn(),
    },
  },
  comments: {
    listVisibleComments: vi.fn(),
    create: vi.fn(),
    setCommentVisibility: vi.fn(),
  },
  discussions: {
    listDiscussions: vi.fn(),
    retrieveDiscussion: vi.fn(),
    listPosts: vi.fn(),
    createPost: vi.fn(),
  },
  attachments: { listAttachmentLinks: vi.fn() },
  collaboration: { listActivityForScope: vi.fn() },
  automation: { createNotificationRecord: vi.fn() },
}))

vi.mock('../modules/issues/index.js', () => mocks.issues)
vi.mock('../modules/work-structure/index.js', () => mocks.workStructure)
vi.mock('../modules/comments/index.js', () => mocks.comments)
vi.mock('../modules/discussions/index.js', () => mocks.discussions)
vi.mock(
  '../modules/portal/attachment-links.service.js',
  () => mocks.attachments
)
vi.mock('../modules/collaboration/index.js', () => mocks.collaboration)
vi.mock('../modules/automation/index.js', () => mocks.automation)

import { createPortalHost } from './portal-host.js'

describe('createPortalHost', () => {
  beforeEach(() => vi.clearAllMocks())

  it('delegates client-visible issue and goal reads to Community services', async () => {
    mocks.issues.listVisibleIssues.mockResolvedValue(ok)
    mocks.workStructure.retrieveVisibleGoal.mockResolvedValue(ok)
    const host = createPortalHost()
    await expect(
      host.issues.listVisibleIssues('org', 'prj_1', { limit: 5 })
    ).resolves.toBe(ok)
    expect(mocks.issues.listVisibleIssues).toHaveBeenCalledWith(
      'org',
      'prj_1',
      { limit: 5 }
    )
    await host.workStructure.retrieveVisibleGoal('org', 'prj_1', 'goal_1')
    expect(mocks.workStructure.retrieveVisibleGoal).toHaveBeenCalledWith(
      'org',
      'prj_1',
      'goal_1'
    )
  })

  it('delegates comments, discussions, attachment links and activity', async () => {
    const host = createPortalHost()
    await host.comments.create('org', 'ABC-1', {
      body: 'hi',
      authorUserId: 'usr_1',
    })
    expect(mocks.comments.create).toHaveBeenCalledWith('org', 'ABC-1', {
      body: 'hi',
      authorUserId: 'usr_1',
    })
    await host.discussions.listDiscussions('org', 'prj_1', {}, true)
    expect(mocks.discussions.listDiscussions).toHaveBeenCalledWith(
      'org',
      'prj_1',
      {},
      true
    )
    await host.attachments.listAttachmentLinks('org', 'prj_1', { limit: 1 })
    expect(mocks.attachments.listAttachmentLinks).toHaveBeenCalledWith(
      'org',
      'prj_1',
      { limit: 1 }
    )
    await host.collaboration.listActivityForScope('ten_1', undefined, {})
    expect(mocks.collaboration.listActivityForScope).toHaveBeenCalledWith(
      'ten_1',
      undefined,
      {}
    )
  })
})
