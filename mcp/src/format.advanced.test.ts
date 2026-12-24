import type { Comment } from '@876/projects/contracts'
import { describe, expect, it } from 'vitest'

import { formatComment, formatComments } from './format.js'

function comment(overrides: Partial<Comment> = {}): Comment {
  return {
    object: 'projects.comment',
    id: 'cmt_1',
    tenantId: 'tnt_123',
    issueId: 'iss_123',
    authorUserId: 'usr_author',
    body: 'Ship the fix behind the flag.',
    createdAt: 1788400000,
    updatedAt: 1788400000,
    ...overrides,
  }
}

describe('formatComment', () => {

  it('omits the author attribution when no author is recorded', () => {
    const text = formatComment(comment({ authorUserId: null }))

    expect(text).not.toContain('@')
    expect(text).toContain('Ship the fix behind the flag.')
  })

  it('keeps markdown bodies verbatim for the agent reader', () => {
    const body = '## Plan\n\n- [ ] Migrate\n\n`const ok = true`'

    const text = formatComment(comment({ body }))

    expect(text).toContain(body)
  })
})

describe('formatComments', () => {

  it('preserves the given oldest-first order across the thread', () => {
    const text = formatComments([
      comment({ id: 'cmt_old', body: 'First thought' }),
      comment({ id: 'cmt_new', body: 'Second thought' }),
    ])

    expect(text.indexOf('First thought')).toBeLessThan(
      text.indexOf('Second thought')
    )
  })

  it('renders each comment with its own author attribution', () => {
    const text = formatComments([
      comment({ id: 'cmt_a', authorUserId: 'usr_alice', body: 'Alice note' }),
      comment({ id: 'cmt_b', authorUserId: 'usr_ben', body: 'Ben note' }),
    ])

    expect(text).toContain('@usr_alice')
    expect(text).toContain('@usr_ben')
  })
})
