import { describe, expect, it } from 'vitest'

import { mapClientGrant, mapDiscussionPost } from '../mappers.js'

describe('mapDiscussionPost', () => {
  const post = {
    object: 'projects.discussion-post' as const,
    id: 'post_1',
    tenantId: 'tnt_1',
    discussionId: 'dsc_1',
    authorUserId: 'usr_1',
    body: 'Hello **world**',
    editCount: 0,
    createdAt: 10,
    updatedAt: 10,
  }

  it('resolves the author label and keeps the markdown body', () => {
    const mapped = mapDiscussionPost(post, { usr_1: 'Ada' })

    expect(mapped).toMatchObject({
      authorLabel: 'Ada',
      bodyMarkdown: 'Hello **world**',
      contentFormat: 'markdown',
      editedAt: null,
    })
    expect(mapped.content).toBeUndefined()
  })

  it('carries the rich payload for rich posts', () => {
    const content = { schema: '876.richdoc', version: 1, blocks: [] }
    const mapped = mapDiscussionPost(
      {
        ...post,
        contentFormat: 'richdoc',
        content,
        contentSchemaVersion: 1,
      },
      {}
    )

    expect(mapped.contentFormat).toBe('richdoc')
    expect(mapped.content).toEqual(content)
  })

  it('marks edited posts from the edit count', () => {
    const mapped = mapDiscussionPost(
      { ...post, editCount: 2, updatedAt: 20 },
      {}
    )

    expect(mapped.editedAt).toBe(20)
  })

  it('falls back to the user id for unknown authors', () => {
    const mapped = mapDiscussionPost(post, {})

    expect(mapped.authorLabel).toBe('usr_1')
  })
})

describe('mapClientGrant', () => {
  it('keeps revoked grants visible with their timestamp', () => {
    const grant = mapClientGrant(
      {
        object: 'projects.client-grant',
        id: 'grant_1',
        tenantId: 'tnt_1',
        projectId: 'prj_1',
        userId: 'usr_client',
        allowComments: true,
        allowDiscussions: true,
        allowFiles: true,
        allowTime: true,
        allowInvoices: true,
        invitedBy: null,
        revokedAt: 200,
        createdAt: 100,
        updatedAt: 200,
      },
      {}
    )

    expect(grant.revokedAt).toBe(200)
    expect(grant.userLabel).toBe('usr_client')
  })
})
