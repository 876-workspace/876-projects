import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  reply: vi.fn(),
  refresh: vi.fn(),
  push: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}))
vi.mock('@/lib/client/collaboration', () => ({
  discussionsClient: { reply: mocks.reply },
}))

import type { UiDiscussion, UiDiscussionPost } from '@/types/collaboration'

import { DiscussionReplyForm, DiscussionThreadView } from './discussion-forms'

beforeAll(async () => {
  // Keep reply submission assertions independent of the editor's cold import.
  await import('@876/projects-ui/richdoc/editor')
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.reply.mockResolvedValue({ data: { id: 'post_new' }, error: null })
})

function discussion(): UiDiscussion {
  return {
    object: 'projects.discussion',
    id: 'dsc_1',
    projectId: 'prj_1',
    title: 'Kickoff',
    pinned: false,
    locked: false,
    clientVisible: false,
    postCount: 2,
    lastPostAt: null,
    createdAt: 10,
  }
}

function markdownPost(): UiDiscussionPost {
  return {
    object: 'projects.discussion-post',
    id: 'post_md',
    authorLabel: 'Ada',
    bodyMarkdown: 'Plain reply',
    contentFormat: 'markdown',
    editedAt: null,
    createdAt: 10,
  }
}

function richPost(): UiDiscussionPost {
  return {
    object: 'projects.discussion-post',
    id: 'post_rich',
    authorLabel: 'Bee',
    bodyMarkdown: 'Rich reply',
    contentFormat: 'richdoc',
    content: {
      schema: '876.richdoc',
      version: 1,
      blocks: [
        {
          id: 'blk_p1',
          type: 'paragraph',
          data: { content: [{ type: 'text', text: 'Rich reply' }] },
        },
      ],
    },
    editedAt: null,
    createdAt: 11,
  }
}

describe('DiscussionThreadView', () => {
  it('renders markdown posts as plain text and rich posts via the reader', () => {
    render(
      <DiscussionThreadView
        discussion={discussion()}
        posts={[markdownPost(), richPost()]}
      />
    )

    expect(screen.getByText('Plain reply')).toBeInTheDocument()
    expect(screen.getByText('Rich reply')).toBeInTheDocument()
    expect(document.querySelector('.rd-reader')).not.toBeNull()
  })

  it('falls back to the body when stored rich JSON is corrupt', () => {
    render(
      <DiscussionThreadView
        discussion={discussion()}
        posts={[
          {
            ...markdownPost(),
            contentFormat: 'richdoc',
            content: { bogus: true },
          },
        ]}
      />
    )

    expect(screen.getByText('Plain reply')).toBeInTheDocument()
    expect(document.querySelector('.rd-reader')).toBeNull()
  })
})

describe('DiscussionReplyForm', () => {
  it('posts markdown replies with mentions by default', async () => {
    const user = userEvent.setup()
    render(
      <DiscussionReplyForm
        projectId="prj_1"
        discussionId="dsc_1"
        locked={false}
        members={[{ userId: 'usr_2', label: 'Bee' }]}
      />
    )

    await user.type(screen.getByRole('textbox'), 'Hello')
    await user.click(screen.getByRole('button', { name: 'Reply' }))

    await waitFor(() =>
      expect(mocks.reply).toHaveBeenCalledWith('prj_1', 'dsc_1', {
        body: 'Hello',
      })
    )
  })

  it('posts rich replies through the comment-profile field', async () => {
    const user = userEvent.setup()
    render(
      <DiscussionReplyForm
        projectId="prj_1"
        discussionId="dsc_1"
        locked={false}
        members={[{ userId: 'usr_2', label: 'Bee' }]}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Use rich editor' }))
    await user.type(
      screen.getByLabelText('Reply', { selector: 'textarea' }),
      'Rich reply text'
    )
    await user.click(
      screen.getByRole('button', { name: 'Convert to rich document' })
    )
    await screen.findByLabelText('Reply')
    await user.click(screen.getByRole('button', { name: 'Reply' }))

    await waitFor(() => expect(mocks.reply).toHaveBeenCalled())
    const input = mocks.reply.mock.calls[0]?.[2] as {
      contentFormat: string
      content: unknown
    }
    expect(input.contentFormat).toBe('richdoc')
    expect(JSON.stringify(input.content)).toContain('Rich reply text')
  })
})
