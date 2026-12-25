// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { DiscussionList } from './discussion-list.js'
import type { Discussion } from './types.js'

function makeDiscussion(overrides?: Partial<Discussion>): Discussion {
  return {
    object: 'projects.discussion',
    id: 'disc_1',
    projectId: 'p_1',
    title: 'Kickoff planning',
    pinned: false,
    locked: false,
    clientVisible: false,
    postCount: 3,
    lastPostAt: Date.UTC(2026, 2, 6) / 1000,
    createdAt: Date.UTC(2026, 2, 4) / 1000,
    ...overrides,
  }
}

describe('DiscussionList', () => {
  afterEach(cleanup)

  it('trims the hrefBase slash and encodes the id', () => {
    render(
      <DiscussionList
        discussions={[makeDiscussion({ id: 'disc/1 2' })]}
        hrefBase="/discussions/"
      />
    )

    expect(
      screen.getByRole('link', { name: 'Kickoff planning' })
    ).toHaveAttribute('href', '/discussions/disc%2F1%202')
  })

  it('renders the post count with pluralization', () => {
    render(
      <DiscussionList
        discussions={[makeDiscussion({ postCount: 1 })]}
        hrefBase="/discussions"
      />
    )

    expect(screen.getByText('1 reply')).toBeInTheDocument()
  })

  it('renders created and last post dates', () => {
    render(
      <DiscussionList
        discussions={[makeDiscussion()]}
        hrefBase="/discussions"
      />
    )

    expect(screen.getByText('Created Mar 4, 2026')).toBeInTheDocument()
    expect(screen.getByText('Last reply Mar 6, 2026')).toBeInTheDocument()
  })
})
