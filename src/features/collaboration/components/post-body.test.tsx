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

import type { UiDiscussionPost } from '@/types/collaboration'

import { PostReplyBody } from './post-body.js'
import { PostComposer } from './post-composer.js'

beforeAll(async () => {
  // Keep reply submission assertions independent of the editor's cold import.
  await import('@/features/richdoc/editor')
})

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  mocks.reply.mockResolvedValue({ data: { id: 'post_new' }, error: null })
})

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

describe('PostReplyBody', () => {
  it('renders markdown posts as plain text and rich posts via the reader', () => {
    render(
      <>
        <PostReplyBody post={markdownPost()} resolve={async () => null} />
        <PostReplyBody post={richPost()} resolve={async () => null} />
      </>
    )

    expect(screen.getByText('Plain reply')).toBeInTheDocument()
    expect(screen.getByText('Rich reply')).toBeInTheDocument()
    expect(document.querySelector('.rd-reader')).not.toBeNull()
  })

  it('falls back to the body when stored rich JSON is corrupt', () => {
    render(
      <PostReplyBody
        post={{
          ...markdownPost(),
          contentFormat: 'richdoc',
          content: { bogus: true },
        }}
        resolve={async () => null}
      />
    )

    expect(screen.getByText('Plain reply')).toBeInTheDocument()
    expect(document.querySelector('.rd-reader')).toBeNull()
  })
})

describe('PostComposer rich replies', () => {
  it('posts markdown replies with mentions by default', async () => {
    const user = userEvent.setup()
    render(
      <PostComposer
        orgId="org_1"
        userId="usr_1"
        projectId="prj_1"
        parent={{ id: 'dsc_1', author: 'Ada', body: 'Parent' }}
        onClose={() => {}}
        onSuccess={async () => {}}
        members={[{ userId: 'usr_2', label: 'Bee' }]}
      />
    )

    await user.type(screen.getByRole('textbox'), 'Hello')
    await user.click(screen.getByRole('button', { name: 'Reply' }))

    await waitFor(() =>
      expect(mocks.reply).toHaveBeenCalledWith('prj_1', 'dsc_1', {
        body: 'Hello',
        requestId: expect.any(String),
      })
    )
  })

  it('posts rich replies through the comment-profile field', async () => {
    const user = userEvent.setup()
    render(
      <PostComposer
        orgId="org_1"
        userId="usr_1"
        projectId="prj_1"
        parent={{ id: 'dsc_1', author: 'Ada', body: 'Parent' }}
        onClose={() => {}}
        onSuccess={async () => {}}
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
