import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PortalScope } from '../portal.service.js'

const {
  collaborationMod,
  commentsMod,
  discussionsMod,
  financeMod,
  issuesMod,
  timeMod,
  workStructureMod,
  attachmentsMod,
} = vi.hoisted(() => ({
  collaborationMod: { listActivityForScope: vi.fn() },
  commentsMod: {
    create: vi.fn(),
    setCommentVisibility: vi.fn(),
    listVisibleComments: vi.fn(),
  },
  discussionsMod: {
    listDiscussions: vi.fn(),
    retrieveDiscussion: vi.fn(),
    listPosts: vi.fn(),
    createPost: vi.fn(),
  },
  financeMod: { listBilledInvoices: vi.fn() },
  issuesMod: {
    listVisibleIssues: vi.fn(),
    retrieveVisibleIssue: vi.fn(),
  },
  timeMod: { listTimeEntries: vi.fn() },
  workStructureMod: {
    listVisibleGoals: vi.fn(),
    retrieveVisibleGoal: vi.fn(),
    goalDetails: {
      listVisibleGoalComments: vi.fn(),
      createComment: vi.fn(),
      setGoalCommentVisibility: vi.fn(),
    },
  },
  attachmentsMod: { listAttachmentLinks: vi.fn() },
}))

vi.mock('../../collaboration/index.js', () => collaborationMod)
vi.mock('../../comments/index.js', () => commentsMod)
vi.mock('../../discussions/index.js', () => discussionsMod)
vi.mock('../../finance/index.js', () => financeMod)
vi.mock('../../issues/index.js', () => issuesMod)
vi.mock('../../time/index.js', () => timeMod)
vi.mock('../../work-structure/index.js', () => workStructureMod)
vi.mock('../attachment-links.service.js', () => attachmentsMod)

const service = await import('../portal.service.js')

function grant(overrides: Record<string, unknown> = {}) {
  return {
    id: 'cgt_1',
    tenantId: 'ten_alpha',
    projectId: 'prj_alpha',
    userId: 'usr_client',
    allowComments: true,
    allowDiscussions: true,
    allowFiles: true,
    allowTime: true,
    allowInvoices: true,
    allowWiki: true,
    invitedBy: 'usr_owner',
    revokedAt: null,
    createdAt: 1787767200n,
    updatedAt: 1787767200n,
    ...overrides,
  }
}

function makeScope(grantOverrides: Record<string, unknown> = {}) {
  const nextGrant = grant(grantOverrides)
  return {
    organizationId: 'org_alpha',
    tenantId: 'ten_alpha',
    projectId: 'prj_alpha',
    grant: nextGrant,
    portalUserId: 'usr_client',
  }
}

const scope = makeScope()

function contactScope(...capabilities: string[]): PortalScope {
  return {
    organizationId: 'org_alpha',
    tenantId: 'ten_alpha',
    projectId: 'prj_alpha',
    portalUserId: 'usr_portal_author',
    contact: { contactId: 'con_contact', billingCustomerId: 'cus_contact', capabilities: new Set(capabilities) },
  }
}

describe('contact project portal capabilities', () => {
  beforeEach(() => vi.clearAllMocks())

  it('denies a view-only contact from writing comments or reading invoices', async () => {
    const contact = contactScope('view')
    const comment = await service.createIssueComment(contact, 'ALPHA-7', { body: 'Hello' })
    expect(comment.error?.code).toBe('projects/portal-forbidden')
    expect(commentsMod.create).not.toHaveBeenCalled()
    const invoices = await service.listInvoices(contact)
    expect(invoices.error?.code).toBe('projects/portal-forbidden')
    expect(financeMod.listBilledInvoices).not.toHaveBeenCalled()
  })

  it('requires view access for discussion reads even when the contact can comment', async () => {
    const result = await service.listDiscussions(contactScope('comment'), {})
    expect(result.error?.code).toBe('projects/portal-forbidden')
    expect(discussionsMod.listDiscussions).not.toHaveBeenCalled()
  })

  it('scopes contact invoice reads to the verified Billing customer', async () => {
    financeMod.listBilledInvoices.mockResolvedValue({ data: [], error: null })
    await service.listInvoices(contactScope('view_invoices'))
    expect(financeMod.listBilledInvoices).toHaveBeenCalledWith('org_alpha', 'prj_alpha', 'cus_contact')
  })

  it('attributes a contact comment to the configured author with contact identification', async () => {
    issuesMod.retrieveVisibleIssue.mockResolvedValue({ data: visibleIssue(), error: null })
    commentsMod.create.mockResolvedValue({ data: null, error: { code: 'projects/forbidden' } })

    await service.createIssueComment(contactScope('comment'), 'ALPHA-7', { body: 'Hello' })

    expect(commentsMod.create).toHaveBeenCalledWith('org_alpha', 'ALPHA-7', {
      authorUserId: 'usr_portal_author',
      body: '**Client contact con_contact**\n\nHello',
    })
  })
})

function visibleIssue() {
  return {
    id: 'iss_1',
    tenantId: 'ten_alpha',
    projectId: 'prj_alpha',
    number: 7,
    identifier: 'ALPHA-7',
    title: 'Client visible issue',
    description: 'Details',
    status: 'doing',
    priority: 'high',
    goalId: null,
    clientVisible: true,
    deletedAt: null,
    createdAt: 1787767200n,
    updatedAt: 1787767300n,
  }
}

function visibleGoal() {
  return {
    id: 'mls_1',
    tenantId: 'ten_alpha',
    projectId: 'prj_alpha',
    key: 'goal-1',
    name: 'Goal 1',
    description: 'First goal',
    status: 'active',
    ownerUserId: 'usr_owner',
    startDate: 1787767200n,
    targetDate: 1787853600n,
    completedAt: null,
    position: 0,
    clientVisible: true,
    deletedAt: null,
    createdAt: 1787767200n,
    updatedAt: 1787767200n,
  }
}

function visibleDiscussion(overrides: Record<string, unknown> = {}) {
  return {
    object: 'projects.discussion',
    id: 'dsc_1',
    tenantId: 'ten_alpha',
    projectId: 'prj_alpha',
    title: 'Thread dsc_1',
    body: 'Body',
    pinned: false,
    locked: false,
    clientVisible: true,
    authorUserId: 'usr_owner',
    postCount: 0,
    createdAt: 1787767200,
    updatedAt: 1787767200,
    ...overrides,
  }
}

function notFound(code: string) {
  return { code, message: 'Not found.', httpStatus: 404 }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('portal issue comment writes', () => {
  function arrangeIssueSuccess() {
    issuesMod.retrieveVisibleIssue.mockResolvedValue({
      data: visibleIssue(),
      error: null,
    })
    commentsMod.create.mockResolvedValue({
      data: {
        object: 'projects.comment',
        id: 'cmt_1',
        tenantId: 'ten_alpha',
        issueId: 'iss_1',
        authorUserId: 'usr_client',
        body: 'Hello from portal',
        createdAt: 1787767400,
        updatedAt: 1787767400,
      },
      error: null,
    })
    commentsMod.setCommentVisibility.mockResolvedValue({
      data: { object: 'projects.comment', id: 'cmt_1', clientVisible: true },
      error: null,
    })
  }

  it('creates the issue comment with the portal user as author', async () => {
    arrangeIssueSuccess()

    const result = await service.createIssueComment(scope, 'ALPHA-7', {
      body: 'Hello from portal',
    })

    expect(result.error).toBeNull()
    expect(issuesMod.retrieveVisibleIssue).toHaveBeenCalledWith(
      'org_alpha',
      'prj_alpha',
      'ALPHA-7'
    )
    expect(commentsMod.create).toHaveBeenCalledWith('org_alpha', 'ALPHA-7', {
      body: 'Hello from portal',
      authorUserId: 'usr_client',
    })
    expect(result.data?.authorUserId).toBe('usr_client')
  })

  it('marks the created issue comment client-visible', async () => {
    arrangeIssueSuccess()

    await service.createIssueComment(scope, 'ALPHA-7', {
      body: 'Hello from portal',
    })

    expect(commentsMod.setCommentVisibility).toHaveBeenCalledWith(
      'org_alpha',
      'ALPHA-7',
      'cmt_1',
      true
    )
  })

  it('returns the exact portal.comment key set', async () => {
    arrangeIssueSuccess()

    const result = await service.createIssueComment(scope, 'ALPHA-7', {
      body: 'Hello from portal',
    })

    expect(result.error).toBeNull()
    expect(Object.keys(result.data ?? {}).sort()).toEqual(
      [
        'authorUserId',
        'body',
        'createdAt',
        'id',
        'issueId',
        'object',
        'updatedAt',
      ].sort()
    )
    expect(result.data).toEqual({
      object: 'portal.comment',
      id: 'cmt_1',
      issueId: 'iss_1',
      authorUserId: 'usr_client',
      body: 'Hello from portal',
      createdAt: 1787767400,
      updatedAt: 1787767400,
    })
  })

  it('reads a non-visible issue as 404 without writing', async () => {
    issuesMod.retrieveVisibleIssue.mockResolvedValue({
      data: null,
      error: notFound('projects/issue-not-found'),
    })

    const result = await service.createIssueComment(scope, 'ALPHA-9', {
      body: 'Hello',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/issue-not-found')
    expect(result.error?.httpStatus).toBe(404)
    expect(commentsMod.create).not.toHaveBeenCalled()
    expect(commentsMod.setCommentVisibility).not.toHaveBeenCalled()
  })

  it('reads an issue from another project as 404 without writing', async () => {
    issuesMod.retrieveVisibleIssue.mockResolvedValue({
      data: null,
      error: notFound('projects/issue-not-found'),
    })

    const result = await service.createIssueComment(scope, 'OTHER-1', {
      body: 'Hello',
    })

    expect(issuesMod.retrieveVisibleIssue).toHaveBeenCalledWith(
      'org_alpha',
      'prj_alpha',
      'OTHER-1'
    )
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/issue-not-found')
    expect(commentsMod.create).not.toHaveBeenCalled()
  })

  it('reads a revoked grant as 404 without writing', async () => {
    const revoked = makeScope({ revokedAt: 1787767500n })

    const result = await service.createIssueComment(revoked, 'ALPHA-7', {
      body: 'Hello',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/client-grant-not-found')
    expect(result.error?.httpStatus).toBe(404)
    expect(issuesMod.retrieveVisibleIssue).not.toHaveBeenCalled()
    expect(commentsMod.create).not.toHaveBeenCalled()
  })

  it('denies issue comments when the grant flag is off', async () => {
    const denied = makeScope({ allowComments: false })

    const result = await service.createIssueComment(denied, 'ALPHA-7', {
      body: 'Hello',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/portal-forbidden')
    expect(issuesMod.retrieveVisibleIssue).not.toHaveBeenCalled()
    expect(commentsMod.create).not.toHaveBeenCalled()
  })
})

describe('portal goal comment writes', () => {
  function arrangeGoalSuccess() {
    workStructureMod.retrieveVisibleGoal.mockResolvedValue({
      data: visibleGoal(),
      error: null,
    })
    workStructureMod.goalDetails.createComment.mockResolvedValue({
      data: {
        object: 'projects.goal-comment',
        id: 'mcm_1',
        goalId: 'mls_1',
        authorUserId: 'usr_client',
        body: 'Goal note',
        createdAt: 1787767400,
        updatedAt: 1787767400,
      },
      error: null,
    })
    workStructureMod.goalDetails.setGoalCommentVisibility.mockResolvedValue(
      {
        data: {
          object: 'projects.goal-comment',
          id: 'mcm_1',
          clientVisible: true,
        },
        error: null,
      }
    )
  }

  it('creates the goal comment with the portal user as author', async () => {
    arrangeGoalSuccess()

    const result = await service.createGoalComment(scope, 'mls_1', {
      body: 'Goal note',
    })

    expect(result.error).toBeNull()
    expect(workStructureMod.retrieveVisibleGoal).toHaveBeenCalledWith(
      'org_alpha',
      'prj_alpha',
      'mls_1'
    )
    expect(
      workStructureMod.goalDetails.createComment
    ).toHaveBeenCalledWith('org_alpha', 'mls_1', {
      body: 'Goal note',
      authorUserId: 'usr_client',
    })
    expect(result.data?.authorUserId).toBe('usr_client')
  })

  it('marks the created goal comment client-visible', async () => {
    arrangeGoalSuccess()

    await service.createGoalComment(scope, 'mls_1', {
      body: 'Goal note',
    })

    expect(
      workStructureMod.goalDetails.setGoalCommentVisibility
    ).toHaveBeenCalledWith('org_alpha', 'mls_1', 'mcm_1', true)
  })

  it('returns the exact portal.goal-comment key set', async () => {
    arrangeGoalSuccess()

    const result = await service.createGoalComment(scope, 'mls_1', {
      body: 'Goal note',
    })

    expect(result.error).toBeNull()
    expect(Object.keys(result.data ?? {}).sort()).toEqual(
      [
        'authorUserId',
        'body',
        'createdAt',
        'id',
        'goalId',
        'object',
        'updatedAt',
      ].sort()
    )
    expect(result.data).toEqual({
      object: 'portal.goal-comment',
      id: 'mcm_1',
      goalId: 'mls_1',
      authorUserId: 'usr_client',
      body: 'Goal note',
      createdAt: 1787767400,
      updatedAt: 1787767400,
    })
  })

  it('reads a non-visible goal as 404 without writing', async () => {
    workStructureMod.retrieveVisibleGoal.mockResolvedValue({
      data: null,
      error: notFound('projects/goal-not-found'),
    })

    const result = await service.createGoalComment(scope, 'mls_hidden', {
      body: 'Goal note',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/goal-not-found')
    expect(result.error?.httpStatus).toBe(404)
    expect(
      workStructureMod.goalDetails.createComment
    ).not.toHaveBeenCalled()
  })

  it('reads a goal from another project as 404 without writing', async () => {
    workStructureMod.retrieveVisibleGoal.mockResolvedValue({
      data: null,
      error: notFound('projects/goal-not-found'),
    })

    const result = await service.createGoalComment(scope, 'mls_other', {
      body: 'Goal note',
    })

    expect(workStructureMod.retrieveVisibleGoal).toHaveBeenCalledWith(
      'org_alpha',
      'prj_alpha',
      'mls_other'
    )
    expect(result.error?.code).toBe('projects/goal-not-found')
    expect(
      workStructureMod.goalDetails.createComment
    ).not.toHaveBeenCalled()
  })

  it('reads a revoked grant as 404 without writing', async () => {
    const revoked = makeScope({ revokedAt: 1787767500n })

    const result = await service.createGoalComment(revoked, 'mls_1', {
      body: 'Goal note',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/client-grant-not-found')
    expect(workStructureMod.retrieveVisibleGoal).not.toHaveBeenCalled()
    expect(
      workStructureMod.goalDetails.createComment
    ).not.toHaveBeenCalled()
  })

  it('denies goal comments when the grant flag is off', async () => {
    const denied = makeScope({ allowComments: false })

    const result = await service.createGoalComment(denied, 'mls_1', {
      body: 'Goal note',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/portal-forbidden')
    expect(
      workStructureMod.goalDetails.createComment
    ).not.toHaveBeenCalled()
  })
})

describe('portal discussion post writes', () => {
  function arrangeDiscussionSuccess(overrides: Record<string, unknown> = {}) {
    discussionsMod.retrieveDiscussion.mockResolvedValue({
      data: visibleDiscussion(overrides),
      error: null,
    })
    discussionsMod.createPost.mockResolvedValue({
      data: {
        object: 'projects.discussion-post',
        id: 'post_1',
        tenantId: 'ten_alpha',
        discussionId: 'dsc_1',
        authorUserId: 'usr_client',
        body: 'Reply from portal',
        editCount: 0,
        createdAt: 1787767400,
        updatedAt: 1787767400,
      },
      error: null,
    })
  }

  it('creates the discussion post with the portal user as author', async () => {
    arrangeDiscussionSuccess()

    const result = await service.createDiscussionPost(scope, 'dsc_1', {
      body: 'Reply from portal',
    })

    expect(result.error).toBeNull()
    expect(discussionsMod.retrieveDiscussion).toHaveBeenCalledWith(
      'org_alpha',
      'prj_alpha',
      'dsc_1'
    )
    expect(discussionsMod.createPost).toHaveBeenCalledWith(
      'org_alpha',
      'prj_alpha',
      'dsc_1',
      { body: 'Reply from portal', authorUserId: 'usr_client' }
    )
    expect(result.data?.authorUserId).toBe('usr_client')
  })

  it('returns the exact portal.discussion-post key set', async () => {
    arrangeDiscussionSuccess()

    const result = await service.createDiscussionPost(scope, 'dsc_1', {
      body: 'Reply from portal',
    })

    expect(result.error).toBeNull()
    expect(Object.keys(result.data ?? {}).sort()).toEqual(
      [
        'authorUserId',
        'body',
        'createdAt',
        'discussionId',
        'id',
        'object',
        'updatedAt',
      ].sort()
    )
    expect(result.data).toEqual({
      object: 'portal.discussion-post',
      id: 'post_1',
      discussionId: 'dsc_1',
      authorUserId: 'usr_client',
      body: 'Reply from portal',
      createdAt: 1787767400,
      updatedAt: 1787767400,
    })
  })

  it('reads a non-visible discussion as 404 without writing', async () => {
    discussionsMod.retrieveDiscussion.mockResolvedValue({
      data: visibleDiscussion({ clientVisible: false }),
      error: null,
    })

    const result = await service.createDiscussionPost(scope, 'dsc_hidden', {
      body: 'Reply',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/discussion-not-found')
    expect(result.error?.httpStatus).toBe(404)
    expect(discussionsMod.createPost).not.toHaveBeenCalled()
  })

  it('rejects posts to a locked discussion with 409 without writing', async () => {
    discussionsMod.retrieveDiscussion.mockResolvedValue({
      data: visibleDiscussion({ locked: true }),
      error: null,
    })

    const result = await service.createDiscussionPost(scope, 'dsc_1', {
      body: 'Reply',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/discussion-locked')
    expect(result.error?.httpStatus).toBe(409)
    expect(discussionsMod.createPost).not.toHaveBeenCalled()
  })

  it('reads a discussion from another project as 404 without writing', async () => {
    discussionsMod.retrieveDiscussion.mockResolvedValue({
      data: null,
      error: notFound('projects/discussion-not-found'),
    })

    const result = await service.createDiscussionPost(scope, 'dsc_other', {
      body: 'Reply',
    })

    expect(discussionsMod.retrieveDiscussion).toHaveBeenCalledWith(
      'org_alpha',
      'prj_alpha',
      'dsc_other'
    )
    expect(result.error?.code).toBe('projects/discussion-not-found')
    expect(discussionsMod.createPost).not.toHaveBeenCalled()
  })

  it('reads a revoked grant as 404 without writing', async () => {
    const revoked = makeScope({ revokedAt: 1787767500n })

    const result = await service.createDiscussionPost(revoked, 'dsc_1', {
      body: 'Reply',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/client-grant-not-found')
    expect(discussionsMod.retrieveDiscussion).not.toHaveBeenCalled()
    expect(discussionsMod.createPost).not.toHaveBeenCalled()
  })

  it('denies discussion posts when the grant flag is off', async () => {
    const denied = makeScope({ allowDiscussions: false })

    const result = await service.createDiscussionPost(denied, 'dsc_1', {
      body: 'Reply',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/portal-forbidden')
    expect(discussionsMod.retrieveDiscussion).not.toHaveBeenCalled()
    expect(discussionsMod.createPost).not.toHaveBeenCalled()
  })
})
