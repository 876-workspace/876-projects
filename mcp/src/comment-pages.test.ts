import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Comment } from '@876/projects/contracts'

import { collectIssueComments } from './comment-pages.js'
import { createClient, mockComment } from './handlers.test-fixtures.js'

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
    expect(result.data?.stoppedBy).toBe('exhausted')
    expect(result.data?.hasMore).toBe(false)
    expect(result.data?.next).toBeNull()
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
    expect(result.data?.stoppedBy).toBe('exhausted')
    expect(result.data?.hasMore).toBe(false)
    expect(result.data?.next).toBeNull()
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
    expect(result.data?.stoppedBy).toBe('item-cap')
    expect(result.data?.hasMore).toBe(true)
    expect(result.data?.next).toBe('cmt_1')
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
    expect(result.data?.startedAfter).toBe('cmt_8')
    expect(result.data?.stoppedBy).toBe('exhausted')
    expect(result.data?.hasMore).toBe(false)
    expect(result.data?.next).toBeNull()
    expect(list).toHaveBeenCalledWith('org_test_123', 'CONSOLE-12', {
      limit: 100,
      startingAfter: 'cmt_8',
    })
  })

  it('stops the walk at the context-size budget with a resumable cursor', async () => {
    const bodies = ['cmt_1', 'cmt_2', 'cmt_3'].map((id) =>
      comment(id, 1788400000)
    )
    bodies[0]!.body = 'a'.repeat(60 * 1024)
    bodies[1]!.body = 'b'.repeat(60 * 1024)
    bodies[2]!.body = 'c'.repeat(60 * 1024)
    vi.spyOn(client.comments, 'list').mockImplementation(
      async (_org, _ref, query) => {
        const start =
          query?.startingAfter === undefined
            ? 0
            : bodies.findIndex((entry) => entry.id === query.startingAfter) + 1
        const data = bodies.slice(start)
        return {
          data: {
            object: 'list' as const,
            data,
            has_more: false,
            total_count: 3,
            url: '/comments',
          },
          error: null,
        }
      }
    )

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
    expect(result.data?.stoppedBy).toBe('size-budget')
    expect(result.data?.hasMore).toBe(true)
    expect(result.data?.next).toBe('cmt_2')

    const resumed = await collectIssueComments(
      client,
      'org_test_123',
      'CONSOLE-12',
      { startingAfter: 'cmt_2' }
    )
    expect(resumed.error).toBeNull()
    expect(resumed.data?.comments.map((entry) => entry.id)).toEqual(['cmt_3'])
    expect(resumed.data?.hasMore).toBe(false)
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
