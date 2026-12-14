import { describe, expect, it } from 'vitest'
import { issueNextPageHref } from './issue-page-cursor'

describe('issueNextPageHref', () => {
  it('keeps the cursor of a hidden last row and preserves search params', () => {
    const page = [
      { id: 'visible', parentIssueId: null },
      { id: 'hidden/child', parentIssueId: 'visible' },
    ]
    expect(issueNextPageHref('/issues?status=active', true, page)).toBe(
      '/issues?status=active&cursor=hidden%2Fchild'
    )
  })

  it('advances when the only server row is a hidden subissue', () => {
    const page = [{ id: 'child', parentIssueId: 'other-page' }]
    expect(issueNextPageHref('/issues', true, page)).toBe('/issues?cursor=child')
  })

  it('does not invent a cursor for an empty or terminal server page', () => {
    expect(issueNextPageHref('/issues', true, [])).toBeNull()
    expect(issueNextPageHref('/issues', false, [{ id: 'last' }])).toBeNull()
  })
})

import { issuePhonePage } from './issue-page-cursor'

it('shares the Issues server boundary with an append loader', () => {
  expect(issuePhonePage({ data: [{ id: 'visible' }, { id: 'hidden-child' }], has_more: true }).nextCursor).toBe('hidden-child')
  expect(issuePhonePage({ data: [{ id: 'end' }], has_more: false }).nextCursor).toBeUndefined()
})
