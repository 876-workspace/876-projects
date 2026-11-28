import express from 'express'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { errorHandler } from '../../../http/error-handler.js'

const { tenantsMod, repo, issueAuth } = vi.hoisted(() => ({
  tenantsMod: { resolveTenant: vi.fn() },
  issueAuth: { canReadIssueForRequest: vi.fn() },
  repo: {
    subjectReadable: vi.fn(),
    subjectProjectId: vi.fn(),
    commentIssueId: vi.fn(),
    listForSubjects: vi.fn(),
    setReaction: vi.fn(),
    deleteForSubjects: vi.fn(),
  },
}))

vi.mock('../../tenants/index.js', () => tenantsMod)
vi.mock('../reactions.repository.js', () => repo)
vi.mock('../../issues/issue-team-authorization.js', () => issueAuth)
vi.mock('../../../http/internal-auth.js', () => ({
  requireInternalKey: (_req: unknown, _res: unknown, next: () => void) => next(),
}))
vi.mock('../../../http/module-access.js', () => ({
  requireModules: () => (_req: unknown, _res: unknown, next: () => void) =>
    next(),
}))

const { createReactionsRouter } = await import('../reactions.routes.js')
const { summarizeReactions } = await import('../reactions.serializers.js')
const { emojiSchema } = await import('../reactions.schemas.js')
const service = await import('../reactions.service.js')

async function call(method: string, path: string, body?: unknown, user = 'usr_1') {
  const app = express()
  app.use(express.json())
  app.use('/v1/organizations/:organizationId/reactions', createReactionsRouter())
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
        ...(user ? { 'x-actor-user-id': user } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    return { status: response.status, body: await response.json() }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

const URL = '/v1/organizations/org_1/reactions/toggle'
const body = { subjectType: 'issue_comment', subjectId: 'cmt_1', emoji: '👍' }

beforeEach(() => {
  vi.resetAllMocks()
  tenantsMod.resolveTenant.mockResolvedValue({ id: 'ten_a' })
  repo.subjectReadable.mockResolvedValue(true)
  repo.subjectProjectId.mockResolvedValue(null)
  repo.commentIssueId.mockResolvedValue('iss_1')
  issueAuth.canReadIssueForRequest.mockResolvedValue(true)
  repo.listForSubjects.mockResolvedValue([])
  repo.setReaction.mockImplementation(async (p: { active?: boolean }) => p.active ?? true)
})

describe('emoji validation', () => {
  it.each(['👍', '❤️', '👩‍💻', ':thumbsup:', '🇯🇲'])('accepts %s', (value) => {
    expect(emojiSchema.safeParse(value).success).toBe(true)
  })
  it.each(['', 'a', 'hello', ':Bad Code:', '<script>', '👍'.repeat(17), ':' + 'a'.repeat(40) + ':'])(
    'rejects %s',
    (value) => {
      expect(emojiSchema.safeParse(value).success).toBe(false)
    }
  )
})

describe('toggle', () => {
  it('is idempotent when active is explicit', async () => {
    const first = await call('POST', URL, { ...body, active: true })
    const second = await call('POST', URL, { ...body, active: true })
    expect(first.status).toBe(200)
    expect(first.body.data.active).toBe(true)
    expect(second.body.data.active).toBe(true)
    expect(repo.setReaction).toHaveBeenCalledTimes(2)
    expect(repo.setReaction).toHaveBeenLastCalledWith(
      expect.objectContaining({ tenantId: 'ten_a', userId: 'usr_1', active: true })
    )
    const off = await call('POST', URL, { ...body, active: false })
    expect(off.body.data.active).toBe(false)
  })

  it('flips when active is omitted and returns summaries', async () => {
    repo.setReaction.mockResolvedValue(true)
    repo.listForSubjects.mockResolvedValue([
      { subjectId: 'cmt_1', emoji: '👍', userId: 'usr_1' },
      { subjectId: 'cmt_1', emoji: '👍', userId: 'usr_2' },
    ])
    const result = await call('POST', URL, body)
    expect(repo.setReaction).toHaveBeenCalledWith(
      expect.objectContaining({ active: undefined })
    )
    expect(result.body.data.reactions).toEqual([
      { emoji: '👍', count: 2, reactedByMe: true, userIds: ['usr_1', 'usr_2'] },
    ])
  })

  it('requires an acting user', async () => {
    const result = await call('POST', URL, body, '')
    expect(result.status).toBe(403)
    expect(repo.setReaction).not.toHaveBeenCalled()
  })

  it('rejects unreadable subjects with the subject not-found error', async () => {
    repo.subjectReadable.mockResolvedValue(false)
    const result = await call('POST', URL, body)
    expect(result.status).toBe(404)
    expect(repo.setReaction).not.toHaveBeenCalled()
  })

  it('answers not-found when the viewer cannot read the comment issue (private Team)', async () => {
    issueAuth.canReadIssueForRequest.mockResolvedValue(false)
    const result = await call('POST', URL, body)
    expect(result.status).toBe(404)
    expect(result.body.error.code ?? result.body.error.type).toContain('comment-not-found')
    expect(issueAuth.canReadIssueForRequest).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      'iss_1'
    )
    expect(repo.setReaction).not.toHaveBeenCalled()
  })

  it('authorizes comment reactions through the owning issue read check', async () => {
    const result = await call('POST', URL, body)
    expect(result.status).toBe(200)
    expect(issueAuth.canReadIssueForRequest).toHaveBeenCalledTimes(1)
  })

  it('does not run the issue check for other subject types', async () => {
    await call('POST', URL, { ...body, subjectType: 'discussion_post', subjectId: 'dpt_1' })
    expect(issueAuth.canReadIssueForRequest).not.toHaveBeenCalled()
  })

  it('rejects unknown subject types and invalid emoji', async () => {
    expect((await call('POST', URL, { ...body, subjectType: 'issue' })).status).toBe(400)
    expect((await call('POST', URL, { ...body, emoji: 'nope' })).status).toBe(400)
  })

  it('isolates tenants: the readable check and write use the caller tenant', async () => {
    tenantsMod.resolveTenant.mockResolvedValue({ id: 'ten_b' })
    await call('POST', URL, body)
    expect(repo.subjectReadable).toHaveBeenCalledWith('ten_b', 'issue_comment', 'cmt_1')
    expect(repo.setReaction).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: 'ten_b' })
    )
  })

  it('returns tenant-not-found for unknown organizations', async () => {
    tenantsMod.resolveTenant.mockResolvedValue(null)
    expect((await call('POST', URL, body)).status).toBe(404)
  })
})

describe('list and batching', () => {
  it('lists subject reactions for the viewer', async () => {
    repo.listForSubjects.mockResolvedValue([
      { subjectId: 'cmt_1', emoji: ':tada:', userId: 'usr_9' },
    ])
    const result = await call(
      'GET',
      '/v1/organizations/org_1/reactions?subjectType=issue_comment&subjectId=cmt_1'
    )
    expect(result.status).toBe(200)
    expect(result.body.data).toEqual([
      { emoji: ':tada:', count: 1, reactedByMe: false, userIds: ['usr_9'] },
    ])
  })

  it('list answers not-found for an issue comment the viewer cannot read', async () => {
    issueAuth.canReadIssueForRequest.mockResolvedValue(false)
    const result = await call(
      'GET',
      '/v1/organizations/org_1/reactions?subjectType=issue_comment&subjectId=cmt_1'
    )
    expect(result.status).toBe(404)
    expect(repo.listForSubjects).not.toHaveBeenCalled()
  })

  it('loads a whole page in one query and groups per subject', async () => {
    repo.listForSubjects.mockResolvedValue([
      { subjectId: 'a', emoji: '👍', userId: 'usr_1' },
      { subjectId: 'b', emoji: '👍', userId: 'usr_2' },
      { subjectId: 'a', emoji: '🎉', userId: 'usr_2' },
    ])
    const map = await service.summariesFor('ten_a', 'issue_comment', ['a', 'b', 'c'], 'usr_1')
    expect(repo.listForSubjects).toHaveBeenCalledTimes(1)
    expect(map.get('a')).toHaveLength(2)
    expect(map.get('a')?.[0]).toMatchObject({ emoji: '👍', reactedByMe: true })
    expect(map.get('b')?.[0]).toMatchObject({ reactedByMe: false })
    expect(map.get('c')).toBeUndefined()
  })

  it('caps the reactor sample but keeps the full count', () => {
    const rows = Array.from({ length: 25 }, (_, i) => ({
      subjectId: 's', emoji: '👍', userId: `usr_${i}`,
    }))
    const [summary] = summarizeReactions(rows, 'usr_24').get('s') ?? []
    expect(summary?.count).toBe(25)
    expect(summary?.userIds).toHaveLength(10)
    expect(summary?.reactedByMe).toBe(true)
  })

  it('removes reactions for deleted subjects', async () => {
    await service.removeForSubjects('ten_a', 'discussion_post', ['dpt_1'])
    expect(repo.deleteForSubjects).toHaveBeenCalledWith('ten_a', 'discussion_post', ['dpt_1'])
  })
})

describe('mutation response shape', () => {
  it('serializes reactions: [] when no summaries are supplied', async () => {
    const { serializeStatusUpdate, serializeStatusUpdateComment } = await import(
      '../../coordination/coordination.serializers.js'
    )
    const update = serializeStatusUpdate({
      id: 'upd_1',
      createdAt: 1n,
      updatedAt: 1n,
      editedAt: null,
      publishedAt: 1n,
    } as never)
    const comment = serializeStatusUpdateComment({
      id: 'suc_1',
      createdAt: 1n,
      updatedAt: 1n,
    } as never)
    expect(update.reactions).toEqual([])
    expect(comment.reactions).toEqual([])
  })
})
