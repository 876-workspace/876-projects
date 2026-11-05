import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { reactionListSchema, reactionToggleResultSchema } from '../reactions.js'
import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { testCredential } from '../test-credential.js'
import { commentSchema } from '../types.js'
import { createReactionsResource } from './reactions.js'

describe('reactions resource', () => {
  const resource = createReactionsResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  const requestMock = vi.mocked(request)

  beforeEach(() => requestMock.mockReset())

  it('toggles a reaction', async () => {
    const input = {
      subjectType: 'issue_comment' as const,
      subjectId: 'cmt_1',
      emoji: '👍',
      active: true,
    }
    await resource.toggle('org 1', input)
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: '/v1/organizations/org%201/reactions/toggle',
        body: input,
        signal: undefined,
      },
      reactionToggleResultSchema
    )
  })

  it('lists reactions for a subject', async () => {
    await resource.list('org_1', {
      subjectType: 'discussion_post',
      subjectId: 'dpt_1',
    })
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/reactions?subjectType=discussion_post&subjectId=dpt_1',
        signal: undefined,
      },
      reactionListSchema
    )
  })

  it('accepts older payloads without reactions', () => {
    const comment = commentSchema.parse({
      object: 'projects.comment',
      id: 'cmt_1',
      tenantId: 'ten_1',
      issueId: 'iss_1',
      authorUserId: null,
      body: 'hi',
      createdAt: 1,
      updatedAt: 1,
    })
    expect(comment.reactions).toBeUndefined()
  })
})
