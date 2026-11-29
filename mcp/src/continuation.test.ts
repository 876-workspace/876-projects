import { describe, expect, it } from 'vitest'

import type {
  RecordAttachment,
  RecordAttachmentListEnvelope,
} from '@876/projects/contracts'

import { PAGINATION_STALLED_CODE } from './cursor-pages.js'
import {
  formatAttachmentContinuation,
  formatContinuation,
  pageContinuation,
} from './continuation.js'

describe('formatContinuation', () => {
  it('returns null when the traversal is complete', () => {
    expect(
      formatContinuation({
        noun: 'comments',
        shown: 9,
        startedAfter: null,
        totalCount: 9,
        stoppedBy: 'exhausted',
        continuation: { hasMore: false, next: null },
        tool: 'issue_comment.list',
        args: [{ name: 'issue', value: 'PROJ-123' }],
        cursorParam: 'startingAfter',
      })
    ).toBeNull()
  })

  it('returns null when a resumed window completes', () => {
    expect(
      formatContinuation({
        noun: 'comments',
        nounSingular: 'comment',
        shown: 1,
        startedAfter: 'cmt_8',
        totalCount: 9,
        stoppedBy: 'exhausted',
        continuation: { hasMore: false, next: null },
        tool: 'issue_comment.list',
        args: [{ name: 'issue', value: 'PROJ-123' }],
        cursorParam: 'startingAfter',
      })
    ).toBeNull()
  })

  it('renders the exact continuation call for a capped first page', () => {
    expect(
      formatContinuation({
        noun: 'comments',
        nounSingular: 'comment',
        shown: 100,
        startedAfter: null,
        totalCount: 243,
        stoppedBy: 'item-cap',
        continuation: { hasMore: true, next: 'cmt_abc123' },
        tool: 'issue_comment.list',
        args: [{ name: 'issue', value: 'PROJ-123' }],
        cursorParam: 'startingAfter',
      })
    ).toBe(
      'Showing 100 of 243 comments. Intake stopped at the item limit. More comments remain.\n' +
        '\n' +
        'Continue:\n' +
        'issue_comment.list {\n' +
        '  issue: "PROJ-123",\n' +
        '  startingAfter: "cmt_abc123"\n' +
        '}'
    )
  })

  it('never presents a resumed window as N of the global total', () => {
    const text = formatContinuation({
      noun: 'comments',
      nounSingular: 'comment',
      shown: 1,
      startedAfter: 'cmt_8',
      totalCount: 9,
      continuation: { hasMore: true, next: 'cmt_9' },
      tool: 'issue_comment.list',
      args: [{ name: 'issue', value: 'PROJ-123' }],
      cursorParam: 'startingAfter',
    })

    expect(text).toContain('Showing 1 comment after cmt_8.')
    expect(text).toContain('Collection total: 9.')
    expect(text).not.toContain('1 of 9')
    expect(text).toContain('startingAfter: "cmt_9"')
  })

  it('names the size budget when context protection stops the walk', () => {
    const text = formatContinuation({
      noun: 'comments',
      shown: 40,
      startedAfter: null,
      totalCount: 500,
      stoppedBy: 'size-budget',
      continuation: { hasMore: true, next: 'cmt_40' },
      tool: 'issue_comment.list',
      args: [{ name: 'issue', value: 'PROJ-123' }],
      cursorParam: 'startingAfter',
    })

    expect(text).toContain('Intake stopped at the context-size budget.')
    expect(text).toContain('startingAfter: "cmt_40"')
  })

  it('omits the total when the API does not report one', () => {
    const text = formatContinuation({
      noun: 'discussions',
      nounSingular: 'discussion',
      shown: 50,
      startedAfter: null,
      totalCount: null,
      continuation: { hasMore: true, next: 'disc_50' },
      tool: 'discussion.list',
      args: [{ name: 'project', value: 'CONSOLE' }],
      cursorParam: 'startingAfter',
    })

    expect(text).toContain('Showing 50 discussions. More discussions remain.')
    expect(text).toContain('startingAfter: "disc_50"')
  })

  it('quotes argument values safely', () => {
    const text = formatContinuation({
      noun: 'posts',
      nounSingular: 'post',
      shown: 2,
      startedAfter: 'pst"1',
      totalCount: null,
      continuation: { hasMore: true, next: 'pst"3' },
      tool: 'discussion_post.list',
      args: [
        { name: 'project', value: 'CONSOLE' },
        { name: 'discussion', value: 'disc_7' },
      ],
      cursorParam: 'startingAfter',
    })

    expect(text).toContain('  project: "CONSOLE",')
    expect(text).toContain('  discussion: "disc_7",')
    expect(text).toContain('  startingAfter: "pst\\"3"')
  })
})

describe('formatAttachmentContinuation', () => {
  const row = (fileId: string): RecordAttachment => ({
    object: 'projects.record-attachment',
    linkId: `rlink_${fileId}`,
    fileId,
    resourceType: 'issue',
    resourceId: 'iss_123',
    name: `${fileId}.png`,
    contentType: 'image/png',
    sizeBytes: 12,
    status: 'ready',
    inspectability: 'inspectable',
    addedByUserId: 'usr_1',
    createdAt: 1788400000,
  })
  const envelope = (
    overrides: Partial<RecordAttachmentListEnvelope> = {}
  ): RecordAttachmentListEnvelope => ({
    attachments: [],
    commentAttachments: [],
    truncated: false,
    truncationReason: null,
    nextCursor: null,
    unavailableCount: 0,
    ...overrides,
  })
  const binding = [
    { name: 'resourceType', value: 'issue' },
    { name: 'resourceId', value: 'iss_123' },
  ]

  it('returns null for a complete page', () => {
    expect(formatAttachmentContinuation(envelope(), binding)).toBeNull()
  })

  it('names the exact cursor call for an entry-limit stop', () => {
    const text = formatAttachmentContinuation(
      envelope({
        attachments: [row('file_1')],
        commentAttachments: [
          { commentId: 'cmt_3', attachments: [row('file_9')] },
        ],
        truncated: true,
        truncationReason: 'entry-limit',
        nextCursor: 'cursor_abc',
      }),
      binding
    )

    expect(text).toContain(
      'Showing 2 attachments. Intake stopped at the item limit. More attachments remain.'
    )
    expect(text).toContain('record_attachment.list {')
    expect(text).toContain('resourceId: "iss_123",')
    expect(text).toContain('cursor: "cursor_abc"')
  })

  it('names scan-budget and deadline stops distinctly', () => {
    const budgeted = formatAttachmentContinuation(
      envelope({
        truncated: true,
        truncationReason: 'scan-budget',
        nextCursor: 'cursor_1',
      }),
      binding
    )
    expect(budgeted).toContain('The scan reached its request budget.')

    const timedOut = formatAttachmentContinuation(
      envelope({
        truncated: true,
        truncationReason: 'deadline',
        nextCursor: 'cursor_2',
      }),
      binding
    )
    expect(timedOut).toContain('The scan reached its deadline.')
  })

  it('refuses a truncated envelope without cursor state', () => {
    expect(() =>
      formatAttachmentContinuation(
        envelope({ truncated: true, truncationReason: 'entry-limit' }),
        binding
      )
    ).toThrow()
  })
})

describe('pageContinuation', () => {
  it('completes a final page', () => {
    const result = pageContinuation({
      items: [{ id: 'a' }],
      hasMore: false,
      totalCount: 1,
    })

    expect(result.error).toBeNull()
    expect(result.data).toEqual({
      startedAfter: null,
      totalCount: 1,
      hasMore: false,
      next: null,
    })
  })

  it('continues after the final item id', () => {
    const result = pageContinuation({
      items: [{ id: 'a' }, { id: 'b' }],
      hasMore: true,
      startingAfter: 'z',
      totalCount: 10,
    })

    expect(result.error).toBeNull()
    expect(result.data).toEqual({
      startedAfter: 'z',
      totalCount: 10,
      hasMore: true,
      next: 'b',
    })
  })

  it('fails when more results arrive without a usable cursor', () => {
    for (const items of [[], [{ id: undefined as unknown as string }]]) {
      const result = pageContinuation({
        items,
        hasMore: true,
        totalCount: 10,
      })

      expect(result.data).toBeNull()
      expect(result.error?.code).toBe(PAGINATION_STALLED_CODE)
    }
  })

  it('fails when the page echoes the supplied cursor', () => {
    const result = pageContinuation({
      items: [{ id: 'a' }],
      hasMore: true,
      startingAfter: 'a',
      totalCount: 10,
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe(PAGINATION_STALLED_CODE)
  })
})
