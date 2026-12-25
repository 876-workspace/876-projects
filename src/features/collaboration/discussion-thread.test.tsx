// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { DiscussionThread } from './discussion-thread.js'
import type { Discussion, DiscussionPost } from './types.js'

function makeDiscussion(overrides?: Partial<Discussion>): Discussion {
  return {
    object: 'projects.discussion',
    id: 'disc_1',
    projectId: 'p_1',
    title: 'Kickoff planning',
    pinned: false,
    locked: false,
    clientVisible: false,
    postCount: 2,
    lastPostAt: null,
    createdAt: Date.UTC(2026, 2, 4) / 1000,
    ...overrides,
  }
}

function makePost(overrides?: Partial<DiscussionPost>): DiscussionPost {
  return {
    object: 'projects.discussion-post',
    id: 'post_1',
    authorLabel: 'Alice',
    bodyMarkdown: 'Hello **world**',
    editedAt: null,
    createdAt: Date.UTC(2026, 2, 4, 12) / 1000,
    ...overrides,
  }
}

describe('DiscussionThread', () => {
  afterEach(cleanup)

  it('renders post markdown through the real Markdown renderer', () => {
    render(
      <DiscussionThread
        discussion={makeDiscussion()}
        posts={[makePost()]}
        replyAction="/reply"
      />
    )

    const article = screen.getByRole('article')
    expect(within(article).getByText('world').tagName).toBe('STRONG')
  })

  it('labels textareas uniquely even for two instances of the same discussion', () => {
    render(
      <>
        <DiscussionThread
          discussion={makeDiscussion()}
          posts={[]}
          replyAction="/reply"
        />
        <DiscussionThread
          discussion={makeDiscussion()}
          posts={[]}
          replyAction="/reply"
        />
      </>
    )

    const textareas = screen.getAllByRole('textbox', { name: 'Reply' })
    expect(textareas).toHaveLength(2)
    expect(new Set(textareas.map((textarea) => textarea.id)).size).toBe(2)
    for (const textarea of textareas) {
      expect(textarea.id).not.toBe('')
      expect(screen.getAllByLabelText('Reply')).toContain(textarea)
    }
  })

  it('disables the textarea and button when locked', () => {
    render(
      <DiscussionThread
        discussion={makeDiscussion({ locked: true })}
        posts={[makePost()]}
        replyAction="/reply"
      />
    )

    expect(screen.getByLabelText('Reply')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Reply' })).toBeDisabled()
  })
})
