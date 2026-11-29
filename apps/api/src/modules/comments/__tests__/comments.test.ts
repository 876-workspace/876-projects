import express from 'express'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { errorHandler } from '../../../http/error-handler.js'

const { tenantsRepo, issuesRepo, repository, collaboration } = vi.hoisted(
  () => ({
    tenantsRepo: { resolveTenant: vi.fn() },
    issuesRepo: { resolveIssue: vi.fn() },
    collaboration: {
      ensureFollows: vi.fn(),
      ensureFollowsForTenant: vi.fn(),
      notifyMentionedUsers: vi.fn(),
    },
    repository: {
      list: vi.fn(),
      count: vi.fn(),
      retrieve: vi.fn(),
      retrieveById: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      softDelete: vi.fn(),
      hardDelete: vi.fn(),
    },
  })
)

const reactionsMod = vi.hoisted(() => ({
  summariesFor: vi.fn(async () => new Map()),
  removeForSubjects: vi.fn(async () => undefined),
  viewerUserId: vi.fn(() => null),
}))
vi.mock('../../reactions/index.js', () => reactionsMod)
vi.mock('../../tenants/index.js', () => tenantsRepo)
vi.mock('../../collaboration/index.js', async () => {
  const content = await import('../../collaboration/comment-content.js')
  const mentions = await import('../../collaboration/mentions.js')
  return {
    mentionedUserIds: (body: string, authorUserId?: string | null) =>
      mentions.parseMentionedUserIds(body, {
        selfUserId: authorUserId ?? null,
      }),
    resolveCommentContent: content.resolveCommentContent,
    commentMentionedUserIds: content.commentMentionedUserIds,
    storedCommentMentionedUserIds: content.storedCommentMentionedUserIds,
    ensureFollows: collaboration.ensureFollows,
    ensureFollowsForTenant: collaboration.ensureFollowsForTenant,
    notifyMentionedUsers: collaboration.notifyMentionedUsers,
  }
})
vi.mock('../../issues/index.js', () => issuesRepo)
vi.mock('../comments.repository.js', () => repository)
const delivery = vi.hoisted(() => ({
  retrieveExecution: vi.fn(),
  retrieveRun: vi.fn(),
}))
vi.mock('../../delivery/index.js', () => delivery)

const service = await import('../comments.service.js')
const { createCommentsRouter } = await import('../comments.routes.js')

const tenant = {
  id: 'prjten_test_1',
  organizationId: 'org_test_1',
  triageProjectId: 'prj_triage_1',
  createdAt: 1787767200n,
  updatedAt: 1787767200n,
}

const mockIssueRow = {
  id: 'iss_test_1',
  tenantId: tenant.id,
  projectId: 'prj_alpha_1',
  number: 1,
  identifier: 'CONSOLE-1',
  title: 'First issue',
  description: 'First issue description',
  status: 'todo',
  priority: 'none',
  assigneeUserId: null,
  creatorUserId: 'usr_creator_1',
  parentIssueId: null,
  estimate: null,
  dueDate: null,
  position: 0,
  startedAt: null,
  completedAt: null,
  canceledAt: null,
  deletedAt: null,
  createdAt: 1787767200n,
  updatedAt: 1787767200n,
}

const mockCommentRow = {
  id: 'cmt_alpha_1',
  tenantId: tenant.id,
  issueId: mockIssueRow.id,
  authorUserId: 'usr_author_1',
  body: 'This is a test comment',
  contentFormat: 'markdown',
  contentJson: null,
  contentSchemaVersion: null,
  deletedAt: null,
  createdAt: 1787767200n,
  updatedAt: 1787767200n,
}

function richParagraph(text: string, mentions: string[] = []) {
  return {
    schema: '876.richdoc',
    version: 1,
    blocks: [
      {
        id: 'blk_c1',
        type: 'paragraph',
        data: {
          content: [
            { type: 'text', text },
            ...mentions.map((userId) => ({
              type: 'mention',
              userId,
              label: userId,
            })),
          ],
        },
      },
    ],
  }
}

async function requestJson(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {}
) {
  const app = express()
  app.use(express.json())
  app.use(
    '/v1/organizations/:organizationId/issues/:issueRef/comments',
    createCommentsRouter()
  )
  app.use(errorHandler)
  const server = app.listen(0)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No port')

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        'x-876-service-token': 'scoped-test-token',
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    return { status: response.status, body: await response.json() }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  delete process.env.DELETION_MODE
  tenantsRepo.resolveTenant.mockResolvedValue(tenant)
  issuesRepo.resolveIssue.mockResolvedValue(mockIssueRow)
  delivery.retrieveExecution.mockResolvedValue({
    data: null,
    error: { code: 'projects/execution-not-found' },
  })
})

describe('comments module', () => {
  it('create records the supplied service-plane author and serializes the comment', async () => {
    repository.create.mockResolvedValue(mockCommentRow)

    const result = await service.create('org_test_1', mockIssueRow.id, {
      body: 'This is a test comment',
      authorUserId: 'usr_author_1',
    })

    expect(result.error).toBeNull()
    expect(result.data?.authorUserId).toBe('usr_author_1')
    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: tenant.id,
        issueId: mockIssueRow.id,
        authorUserId: 'usr_author_1',
      })
    )
  })

  it('records the authenticated agent as the comment actor', async () => {
    repository.create.mockResolvedValue({
      ...mockCommentRow,
      authorUserId: null,
      actorType: 'agent',
      actorId: 'agex_worker',
    })
    const result = await service.create(
      'org_test_1',
      mockIssueRow.id,
      { body: 'Finding' },
      { type: 'agent', id: 'agex_worker' }
    )
    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        authorUserId: null,
        actorType: 'agent',
        actorId: 'agex_worker',
      })
    )
    expect(result.data).toMatchObject({
      actorType: 'agent',
      actorId: 'agex_worker',
    })
  })

  it('attributes an agent comment to the agent and the owner of its Run', async () => {
    delivery.retrieveExecution.mockResolvedValue({
      data: { id: 'agex_worker', runId: 'imprun_1' },
      error: null,
    })
    delivery.retrieveRun.mockResolvedValue({
      data: { id: 'imprun_1', createdByUserId: 'usr_owner' },
      error: null,
    })
    repository.create.mockResolvedValue({
      ...mockCommentRow,
      authorUserId: 'usr_owner',
      actorType: 'agent',
      actorId: 'agex_worker',
    })
    const result = await service.create(
      'org_test_1',
      mockIssueRow.id,
      { body: 'Finding' },
      { type: 'agent', id: 'agex_worker' }
    )
    expect(delivery.retrieveExecution).toHaveBeenCalledWith(
      'org_test_1',
      'agex_worker'
    )
    expect(delivery.retrieveRun).toHaveBeenCalledWith('org_test_1', 'imprun_1')
    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        authorUserId: 'usr_owner',
        actorType: 'agent',
        actorId: 'agex_worker',
      })
    )
    expect(collaboration.ensureFollowsForTenant).toHaveBeenCalledWith(
      tenant.id,
      [
        {
          subjectType: 'work-item',
          subjectId: mockIssueRow.id,
          userId: 'usr_owner',
        },
      ]
    )
    expect(result.error).toBeNull()
  })

  it('keeps an explicit author and skips owner lookup for non-execution agents', async () => {
    repository.create.mockResolvedValue(mockCommentRow)
    await service.create(
      'org_test_1',
      mockIssueRow.id,
      { body: 'Finding', authorUserId: 'usr_default' },
      { type: 'agent', id: 'agex_worker' }
    )
    await service.create(
      'org_test_1',
      mockIssueRow.id,
      { body: 'Finding' },
      { type: 'agent', id: 'mcp-client' }
    )
    expect(delivery.retrieveExecution).not.toHaveBeenCalled()
    expect(repository.create).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        authorUserId: 'usr_default',
        actorType: 'agent',
      })
    )
    expect(repository.create).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ authorUserId: null, actorId: 'mcp-client' })
    )
  })

  it('list remains issue-scoped and oldest-first repository order', async () => {
    repository.list.mockResolvedValue([mockCommentRow])
    repository.count.mockResolvedValue(1)

    const result = await service.list('org_test_1', mockIssueRow.id, {})

    expect(result.error).toBeNull()
    expect(result.data?.items[0]?.id).toBe(mockCommentRow.id)
    expect(reactionsMod.summariesFor).toHaveBeenCalledTimes(1)
    expect(reactionsMod.summariesFor).toHaveBeenCalledWith(
      tenant.id,
      'issue_comment',
      [mockCommentRow.id],
      null
    )
    expect(repository.list).toHaveBeenCalledWith(mockIssueRow.id, {
      limit: 25,
      startingAfter: undefined,
      endingBefore: undefined,
    })
  })

  it('retrieve is issue-scoped for authenticated callers to verify ownership', async () => {
    repository.retrieve.mockResolvedValue(mockCommentRow)

    const result = await service.retrieve(
      'org_test_1',
      mockIssueRow.id,
      mockCommentRow.id
    )

    expect(result.error).toBeNull()
    expect(result.data?.authorUserId).toBe('usr_author_1')
    expect(repository.retrieve).toHaveBeenCalledWith(
      mockIssueRow.id,
      mockCommentRow.id
    )
  })

  it('retrieveById resolves a comment by id and verifies its issue chain', async () => {
    repository.retrieveById.mockResolvedValue(mockCommentRow)

    const result = await service.retrieveById('org_test_1', mockCommentRow.id)

    expect(result.error).toBeNull()
    expect(result.data?.id).toBe(mockCommentRow.id)
    expect(repository.retrieveById).toHaveBeenCalledWith(
      tenant.id,
      mockCommentRow.id
    )
    expect(issuesRepo.resolveIssue).toHaveBeenCalledWith(
      tenant.id,
      mockCommentRow.issueId
    )
  })

  it('retrieveById maps a severed issue chain to comment-not-found', async () => {
    repository.retrieveById.mockResolvedValue(mockCommentRow)
    issuesRepo.resolveIssue.mockResolvedValue(null)

    const result = await service.retrieveById('org_test_1', mockCommentRow.id)

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/comment-not-found')
  })

  it('update is privileged internal CRUD and does not accept an actor assertion', async () => {
    repository.retrieve.mockResolvedValue(mockCommentRow)
    repository.update.mockResolvedValue({
      ...mockCommentRow,
      body: 'Updated body content',
      updatedAt: 1787823000n,
    })

    const result = await service.update(
      'org_test_1',
      mockIssueRow.id,
      mockCommentRow.id,
      { body: 'Updated body content' }
    )

    expect(result.error).toBeNull()
    expect(result.data?.body).toBe('Updated body content')
    expect(repository.update).toHaveBeenCalledWith(
      mockCommentRow.id,
      expect.objectContaining({
        body: 'Updated body content',
        updatedAt: expect.any(BigInt),
      })
    )
  })

  it('creates rich comments with a generated body and node mentions', async () => {
    repository.create.mockResolvedValue({
      ...mockCommentRow,
      body: 'Hello @[usr_2](user:usr_2)',
      contentFormat: 'richdoc',
      contentJson: richParagraph('Hello ', ['usr_2']),
      contentSchemaVersion: 1,
    })

    const result = await service.create('org_test_1', mockIssueRow.id, {
      contentFormat: 'richdoc',
      content: richParagraph('Hello ', ['usr_2']),
      authorUserId: 'usr_author_1',
    })

    expect(result.error).toBeNull()
    expect(result.data?.contentFormat).toBe('richdoc')
    expect(result.data?.body).toContain('@[usr_2](user:usr_2)')
    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        contentFormat: 'richdoc',
        contentSchemaVersion: 1,
      })
    )
    expect(collaboration.notifyMentionedUsers).toHaveBeenCalledWith(
      expect.objectContaining({ userIds: ['usr_2'] })
    )
  })

  it('rejects Plan-only blocks, run links, and mixed bodies', async () => {
    const profile = await service.create('org_test_1', mockIssueRow.id, {
      contentFormat: 'richdoc',
      content: {
        schema: '876.richdoc',
        version: 1,
        blocks: [
          {
            id: 'blk_t1',
            type: 'timeline',
            data: {
              entries: [{ label: [{ type: 'text', text: 'M1' }] }],
            },
          },
        ],
      },
    })
    expect(profile.error?.code).toBe('projects/invalid-request')
    expect(profile.error?.description).toContain('timeline')

    const run = await service.create('org_test_1', mockIssueRow.id, {
      contentFormat: 'richdoc',
      content: {
        schema: '876.richdoc',
        version: 1,
        blocks: [
          {
            id: 'blk_r1',
            type: 'reference',
            data: {
              targetType: 'run',
              targetId: 'imprun_1',
              fallback: { title: 'R' },
            },
          },
        ],
      },
    })
    expect(run.error?.code).toBe('projects/invalid-request')

    const mixed = await service.create('org_test_1', mockIssueRow.id, {
      body: 'Markdown body',
      contentFormat: 'richdoc',
      content: richParagraph('Rich'),
    })
    expect(mixed.error?.code).toBe('projects/invalid-request')
    expect(repository.create).not.toHaveBeenCalled()
  })

  it('notifies only newly added mentions on edit', async () => {
    repository.retrieve.mockResolvedValue({
      ...mockCommentRow,
      body: 'Hello @[usr_2](user:usr_2)',
    })
    repository.update.mockResolvedValue({
      ...mockCommentRow,
      body: 'Hello @[usr_2](user:usr_2) @[usr_3](user:usr_3)',
    })

    const result = await service.update(
      'org_test_1',
      mockIssueRow.id,
      mockCommentRow.id,
      { body: 'Hello @[usr_2](user:usr_2) @[usr_3](user:usr_3)' }
    )

    expect(result.error).toBeNull()
    expect(collaboration.notifyMentionedUsers).toHaveBeenCalledTimes(1)
    expect(collaboration.notifyMentionedUsers).toHaveBeenCalledWith(
      expect.objectContaining({ userIds: ['usr_3'] })
    )
  })

  it('stays silent on edit when no mentions are added', async () => {
    repository.retrieve.mockResolvedValue({
      ...mockCommentRow,
      body: 'Hello @[usr_2](user:usr_2)',
    })
    repository.update.mockResolvedValue({
      ...mockCommentRow,
      body: 'Hello there',
    })

    const result = await service.update(
      'org_test_1',
      mockIssueRow.id,
      mockCommentRow.id,
      { body: 'Hello there' }
    )

    expect(result.error).toBeNull()
    expect(collaboration.notifyMentionedUsers).not.toHaveBeenCalled()
  })

  it('converts Markdown to rich on explicit edit and back without residue', async () => {
    repository.retrieve.mockResolvedValue(mockCommentRow)
    repository.update.mockResolvedValue({
      ...mockCommentRow,
      body: 'Converted',
      contentFormat: 'richdoc',
      contentJson: richParagraph('Converted'),
      contentSchemaVersion: 1,
    })

    const toRich = await service.update(
      'org_test_1',
      mockIssueRow.id,
      mockCommentRow.id,
      { contentFormat: 'richdoc', content: richParagraph('Converted') }
    )
    expect(toRich.error).toBeNull()
    const richCall = repository.update.mock.calls.at(-1)?.[1] as {
      body: string
      contentFormat: string
      contentSchemaVersion: number | null
    }
    expect(richCall.body).toContain('Converted')
    expect(richCall.contentFormat).toBe('richdoc')
    expect(richCall.contentSchemaVersion).toBe(1)

    repository.retrieve.mockResolvedValue({
      ...mockCommentRow,
      body: 'Converted',
      contentFormat: 'richdoc',
      contentJson: richParagraph('Converted'),
      contentSchemaVersion: 1,
    })
    repository.update.mockResolvedValue({
      ...mockCommentRow,
      body: 'Back to markdown',
    })
    const toMarkdown = await service.update(
      'org_test_1',
      mockIssueRow.id,
      mockCommentRow.id,
      { body: 'Back to markdown' }
    )
    expect(toMarkdown.error).toBeNull()
    expect(repository.update).toHaveBeenCalledWith(
      mockCommentRow.id,
      expect.objectContaining({
        body: 'Back to markdown',
        contentFormat: 'markdown',
        contentJson: null,
        contentSchemaVersion: null,
      })
    )
  })

  it('update and remove reject unknown comments', async () => {
    repository.retrieve.mockResolvedValue(null)

    const update = await service.update(
      'org_test_1',
      mockIssueRow.id,
      'cmt_missing',
      { body: 'Updated text' }
    )
    const remove = await service.remove(
      'org_test_1',
      mockIssueRow.id,
      'cmt_missing'
    )

    expect(update.error?.code).toBe('projects/comment-not-found')
    expect(remove.error?.code).toBe('projects/comment-not-found')
    expect(repository.update).not.toHaveBeenCalled()
    expect(repository.softDelete).not.toHaveBeenCalled()
  })

  it('remove soft-deletes by default and hard-deletes in hard mode', async () => {
    repository.retrieve.mockResolvedValue(mockCommentRow)
    repository.softDelete.mockResolvedValue(mockCommentRow)

    const soft = await service.remove(
      'org_test_1',
      mockIssueRow.id,
      mockCommentRow.id
    )
    expect(soft.data?.deleted).toBe(true)
    expect(reactionsMod.removeForSubjects).toHaveBeenCalledWith(
      tenant.id,
      'issue_comment',
      [mockCommentRow.id]
    )
    expect(repository.softDelete).toHaveBeenCalledWith(
      mockCommentRow.id,
      expect.any(BigInt)
    )

    vi.clearAllMocks()
    tenantsRepo.resolveTenant.mockResolvedValue(tenant)
    issuesRepo.resolveIssue.mockResolvedValue(mockIssueRow)
    repository.retrieve.mockResolvedValue(mockCommentRow)
    process.env.DELETION_MODE = 'hard'

    const hard = await service.remove(
      'org_test_1',
      mockIssueRow.id,
      mockCommentRow.id
    )
    expect(hard.data?.deleted).toBe(true)
    expect(repository.hardDelete).toHaveBeenCalledWith(mockCommentRow.id)
  })

  it('unknown issues stop comment repository access', async () => {
    issuesRepo.resolveIssue.mockResolvedValue(null)

    const result = await service.create('org_test_1', 'iss_missing', {
      body: 'Comment on nonexistent issue',
    })

    expect(result.error?.code).toBe('projects/issue-not-found')
    expect(repository.create).not.toHaveBeenCalled()
  })

  it('HTTP list and retrieve return platform envelopes', async () => {
    repository.list.mockResolvedValue([mockCommentRow])
    repository.count.mockResolvedValue(1)
    repository.retrieve.mockResolvedValue(mockCommentRow)

    const listResponse = await requestJson(
      'GET',
      `/v1/organizations/org_test_1/issues/${mockIssueRow.id}/comments`
    )
    expect(listResponse.status).toBe(200)
    expect(listResponse.body.data.object).toBe('list')

    const retrieveResponse = await requestJson(
      'GET',
      `/v1/organizations/org_test_1/issues/${mockIssueRow.id}/comments/${mockCommentRow.id}`
    )
    expect(retrieveResponse.status).toBe(200)
    expect(retrieveResponse.body.data.authorUserId).toBe('usr_author_1')
  })

  it('HTTP PATCH and DELETE no longer accept or require caller actor identity', async () => {
    repository.retrieve.mockResolvedValue(mockCommentRow)
    repository.update.mockResolvedValue({
      ...mockCommentRow,
      body: 'Updated',
    })
    repository.softDelete.mockResolvedValue(mockCommentRow)

    const patch = await requestJson(
      'PATCH',
      `/v1/organizations/org_test_1/issues/${mockIssueRow.id}/comments/${mockCommentRow.id}`,
      { body: 'Updated' }
    )
    expect(patch.status).toBe(200)

    const remove = await requestJson(
      'DELETE',
      `/v1/organizations/org_test_1/issues/${mockIssueRow.id}/comments/${mockCommentRow.id}`
    )
    expect(remove.status).toBe(200)
  })

  it('rejects unauthorized HTTP requests when the scoped credential is invalid', async () => {
    const response = await requestJson(
      'GET',
      `/v1/organizations/org_test_1/issues/${mockIssueRow.id}/comments`,
      undefined,
      { 'x-876-service-token': 'invalid-key' }
    )

    expect(response.status).toBe(401)
    expect(repository.list).not.toHaveBeenCalled()
  })
})
