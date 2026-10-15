import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Comment } from '@876/projects/contracts'

import { collectIssueComments } from './comment-pages'
import { createClient, mockComment } from './handlers.test-fixtures'

function comment(id: string, createdAt: number): Comment {
  return { ...mockComment, id, createdAt, updatedAt: createdAt }
}

describe('collectIssueComments', () => {
  const { client } = createClient()

  beforeEach(() => {
    vi.clearAllMocks()
    vi.restoreAllMocks()
  })

  it('returns a single complete page without truncation', async () => {
    vi.spyOn(client.comments, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [comment('cmt_1', 1788400000)],
        has_more: false,
        total_count: 1,
        url: '/comments',
      },
      error: null,
    })

    const result = await collectIssueComments(
      client,
      'org_test_123',
      'CONSOLE-12'
    )

    expect(result.error).toBeNull()
    expect(result.data?.comments.map((entry) => entry.id)).toEqual(['cmt_1'])
    expect(result.data?.totalCount).toBe(1)
    expect(result.data?.truncated).toBe(false)
    expect(client.comments.list).toHaveBeenCalledWith(
      'org_test_123',
      'CONSOLE-12',
      { limit: 100 }
    )
  })

  it('walks cursors oldest-first to complete the thread', async () => {
    const pages = [
      {
        object: 'list' as const,
        data: [comment('cmt_1', 1788400000)],
        has_more: true,
        total_count: 2,
        url: '/comments',
      },
      {
        object: 'list' as const,
        data: [comment('cmt_2', 1788400100)],
        has_more: false,
        total_count: 2,
        url: '/comments',
      },
    ]
    const list = vi
      .spyOn(client.comments, 'list')
      .mockImplementation(async (_org, _ref, query) => ({
        data: query?.startingAfter === 'cmt_1' ? pages[1]! : pages[0]!,
        error: null,
      }))

    const result = await collectIssueComments(
      client,
      'org_test_123',
      'CONSOLE-12'
    )

    expect(result.error).toBeNull()
    expect(result.data?.comments.map((entry) => entry.id)).toEqual([
      'cmt_1',
      'cmt_2',
    ])
    expect(result.data?.truncated).toBe(false)
    expect(list).toHaveBeenCalledTimes(2)
    expect(list).toHaveBeenLastCalledWith('org_test_123', 'CONSOLE-12', {
      limit: 100,
      startingAfter: 'cmt_1',
    })
  })

  it('caps the walk and reports truncation truthfully', async () => {
    vi.spyOn(client.comments, 'list').mockImplementation(
      async (_org, _ref, query) => {
        const index = query?.startingAfter === undefined ? 0 : 1
        return {
          data: {
            object: 'list' as const,
            data: [comment(`cmt_${index + 1}`, 1788400000 + index)],
            has_more: true,
            total_count: 5000,
            url: '/comments',
          },
          error: null,
        }
      }
    )

    const result = await collectIssueComments(
      client,
      'org_test_123',
      'CONSOLE-12',
      {
        maxTotal: 1,
      }
    )

    expect(result.error).toBeNull()
    expect(result.data?.comments).toHaveLength(1)
    expect(result.data?.totalCount).toBe(5000)
    expect(result.data?.truncated).toBe(true)
  })

  it('resumes the walk after an explicit cursor', async () => {
    const list = vi.spyOn(client.comments, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [comment('cmt_9', 1788400900)],
        has_more: false,
        total_count: 9,
        url: '/comments',
      },
      error: null,
    })

    const result = await collectIssueComments(
      client,
      'org_test_123',
      'CONSOLE-12',
      {
        startingAfter: 'cmt_8',
      }
    )

    expect(result.error).toBeNull()
    expect(result.data?.comments.map((entry) => entry.id)).toEqual(['cmt_9'])
    expect(result.data?.truncated).toBe(true)
    expect(list).toHaveBeenCalledWith('org_test_123', 'CONSOLE-12', {
      limit: 100,
      startingAfter: 'cmt_8',
    })
  })

  it('passes page errors through without partial data', async () => {
    vi.spyOn(client.comments, 'list').mockResolvedValue({
      data: null,
      error: { code: 'projects/issue-not-found', message: 'missing' },
    })

    const result = await collectIssueComments(
      client,
      'org_test_123',
      'CONSOLE-12'
    )

    expect(result.data).toBeNull()
    expect(result.error).toEqual({
      code: 'projects/issue-not-found',
      message: 'missing',
    })
  })
})
