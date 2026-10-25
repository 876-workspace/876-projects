import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Discussion, DiscussionPost } from '@876/projects'

import {
  handleDiscussionGet,
  handleDiscussionPostsList,
  handleDiscussionsList,
} from './discussions-tools.js'
import { config, createClient, textOf } from './handlers.test-fixtures.js'

function discussion(overrides: Partial<Discussion> = {}): Discussion {
  return {
    object: 'projects.discussion',
    id: 'dsc_1',
    tenantId: 'tnt_123',
    projectId: 'prj_console',
    title: 'Launch readiness',
    body: 'Are we ready?',
    pinned: false,
    locked: false,
    clientVisible: false,
    authorUserId: 'usr_author',
    postCount: 1,
    createdAt: 1788400000,
    updatedAt: 1788400000,
    ...overrides,
  }
}

function post(id: string, createdAt: number): DiscussionPost {
  return {
    object: 'projects.discussion-post',
    id,
    tenantId: 'tnt_123',
    discussionId: 'dsc_1',
    authorUserId: 'usr_author',
    body: `Reply ${id}`,
    editCount: 0,
    createdAt,
    updatedAt: createdAt,
  }
}

describe('discussion tools', () => {
  const { client } = createClient()

  beforeEach(() => {
    vi.clearAllMocks()
    vi.restoreAllMocks()
  })

  it('lists project discussions with pagination state', async () => {
    const list = vi.spyOn(client.discussions, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [discussion()],
        has_more: true,
        total_count: 12,
        url: '/discussions',
      },
      error: null,
    })

    const result = await handleDiscussionsList(client, config, {
      project: 'CONSOLE',
      limit: 10,
    })

    expect(textOf(result)).toContain('dsc_1 — Launch readiness (1 reply)')
    expect(textOf(result)).toContain(
      'Showing 1 of 12 posts. More posts remain.'
    )
    expect(textOf(result)).toContain('startingAfter: "dsc_1"')
    expect(result.structuredContent).toEqual({
      discussions: [discussion()],
      totalCount: 12,
      hasMore: true,
      nextStartingAfter: 'dsc_1',
    })
    expect(list).toHaveBeenCalledWith('org_test_123', 'CONSOLE', {
      limit: 10,
    })
  })

  it('rejects invalid discussion list input', async () => {
    const list = vi.spyOn(client.discussions, 'list')

    const result = await handleDiscussionsList(client, config, {
      project: '',
    })

    expect(textOf(result, 0)).toContain('validation/invalid-arguments')
    expect(list).not.toHaveBeenCalled()
  })

  it('retrieves a discussion with complete replies', async () => {
    vi.spyOn(client.discussions, 'retrieve').mockResolvedValue({
      data: discussion(),
      error: null,
    })
    vi.spyOn(client.discussions, 'listPosts').mockResolvedValue({
      data: {
        object: 'list',
        data: [post('dpt_1', 1788400000)],
        has_more: false,
        total_count: 1,
        url: '/posts',
      },
      error: null,
    })

    const result = await handleDiscussionGet(client, config, {
      project: 'CONSOLE',
      discussion: 'dsc_1',
    })

    expect(textOf(result)).toContain('dsc_1 — Launch readiness')
    expect(textOf(result)).toContain('Reply dpt_1')
    expect(textOf(result)).not.toContain('Showing')
    expect(result.structuredContent).toMatchObject({
      discussion: discussion(),
      postTotalCount: 1,
      hasMore: false,
      nextStartingAfter: null,
    })
  })

  it('warns when replies exceed the requested cap', async () => {
    vi.spyOn(client.discussions, 'retrieve').mockResolvedValue({
      data: discussion({ postCount: 5000 }),
      error: null,
    })
    vi.spyOn(client.discussions, 'listPosts').mockImplementation(async () => ({
      data: {
        object: 'list' as const,
        data: [post('dpt_1', 1788400000)],
        has_more: true,
        total_count: 5000,
        url: '/posts',
      },
      error: null,
    }))

    const result = await handleDiscussionGet(client, config, {
      project: 'CONSOLE',
      discussion: 'dsc_1',
      postLimit: 1,
    })

    expect(textOf(result)).toContain(
      'Showing 1 of 5000 replies. Intake stopped at the item limit. More replies remain.'
    )
    expect(textOf(result)).toContain('startingAfter: "dpt_1"')
    expect(result.structuredContent).toMatchObject({
      hasMore: true,
      nextStartingAfter: 'dpt_1',
    })
  })

  it('omits replies when includePosts is false', async () => {
    vi.spyOn(client.discussions, 'retrieve').mockResolvedValue({
      data: discussion(),
      error: null,
    })
    const listPosts = vi.spyOn(client.discussions, 'listPosts')

    const result = await handleDiscussionGet(client, config, {
      project: 'CONSOLE',
      discussion: 'dsc_1',
      includePosts: false,
    })

    expect(listPosts).not.toHaveBeenCalled()
    expect(result.structuredContent).toEqual({
      discussion: discussion(),
    })
  })

  it('fails explicitly when a page claims more without a cursor', async () => {
    vi.spyOn(client.discussions, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: true,
        total_count: 5,
        url: '/discussions',
      },
      error: null,
    })

    const result = await handleDiscussionsList(client, config, {
      project: 'CONSOLE',
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('pagination-stalled')
  })

  it('lists replies with explicit paging', async () => {
    const listPosts = vi
      .spyOn(client.discussions, 'listPosts')
      .mockResolvedValue({
        data: {
          object: 'list',
          data: [post('dpt_2', 1788400100)],
          has_more: false,
          total_count: 2,
          url: '/posts',
        },
        error: null,
      })

    const result = await handleDiscussionPostsList(client, config, {
      project: 'CONSOLE',
      discussion: 'dsc_1',
      startingAfter: 'dpt_1',
    })

    expect(textOf(result)).toContain('Reply dpt_2')
    expect(result.structuredContent).toEqual({
      posts: [post('dpt_2', 1788400100)],
      totalCount: 2,
      hasMore: false,
      nextStartingAfter: null,
    })
    expect(listPosts).toHaveBeenCalledWith('org_test_123', 'CONSOLE', 'dsc_1', {
      startingAfter: 'dpt_1',
    })
  })
  it('uses Replies in resumed continuation and empty reply responses', async () => {
    const list = vi.spyOn(client.discussions, 'listPosts')
    list.mockResolvedValueOnce({
      data: {
        object: 'list',
        data: [post('dpt_2', 1788400100)],
        has_more: true,
        total_count: 3,
        url: '/posts',
      },
      error: null,
    })
    const continued = await handleDiscussionPostsList(client, config, {
      project: 'CONSOLE',
      discussion: 'dsc_1',
      startingAfter: 'dpt_1',
    })
    expect(textOf(continued)).toContain(
      'Showing 1 reply after dpt_1. Collection total: 3. More replies remain.'
    )
    expect(textOf(continued)).not.toContain('More posts remain')
    list.mockResolvedValueOnce({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/posts',
      },
      error: null,
    })
    const empty = await handleDiscussionPostsList(client, config, {
      project: 'CONSOLE',
      discussion: 'dsc_1',
    })
    expect(textOf(empty)).toContain('0 replies recorded.')
    expect(textOf(empty)).not.toContain('0 posts')
  })
})
