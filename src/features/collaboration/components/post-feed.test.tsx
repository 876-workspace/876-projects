import { render, screen, waitFor, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Discussion, DiscussionList } from '@876/projects'
const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  create: vi.fn(),
  reply: vi.fn(),
  request: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}))
vi.mock('@/lib/client/collaboration', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/client/collaboration')>()),
  discussionsClient: { create: mocks.create, reply: mocks.reply },
}))
vi.mock('@/lib/client/request', () => ({ request: mocks.request }))
import { PostFeed, PostThread } from './post-feed.js'
const root: Discussion = {
  object: 'projects.discussion',
  id: 'dsc_1',
  tenantId: 'ten_1',
  projectId: 'prj_1',
  title: null,
  body: 'Keep Live View visible.',
  authorUserId: 'usr_1',
  pinned: true,
  locked: false,
  clientVisible: true,
  postCount: 4,
  lastReplyAt: 200,
  createdAt: 100,
  updatedAt: 100,
}
const initial: DiscussionList = {
  object: 'list',
  data: [root],
  has_more: false,
  total_count: null,
  url: '/discussions',
}
const scope = {
  orgId: 'org_1',
  userId: 'usr_1',
  projectId: 'prj_1',
  canEdit: false,
  labels: { usr_1: 'Alex' },
}
beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  mocks.request.mockResolvedValue({ data: initial, error: null })
  mocks.create.mockResolvedValue({ data: { id: 'dsc_new' }, error: null })
  mocks.reply.mockResolvedValue({ data: { id: 'reply_new' }, error: null })
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(cleanup)
it('shows body-first roots, human author, legacy title, reply activity and quiet statuses', () => {
  render(
    <PostFeed
      {...scope}
      initial={{ ...initial, data: [{ ...root, title: 'Legacy title' }] }}
    />
  )
  expect(screen.getByRole('heading', { name: 'Posts' })).toBeInTheDocument()
  expect(screen.getByText('Alex')).toBeInTheDocument()
  expect(screen.getByText('Legacy title')).toBeInTheDocument()
  expect(screen.getByText('Keep Live View visible.')).toBeInTheDocument()
  expect(
    screen.getByRole('link', { name: /4 replies.*last reply/ })
  ).toHaveAttribute('href', '/projects/prj_1/posts/dsc_1')
  expect(screen.getByText('Pinned')).toBeInTheDocument()
  expect(document.querySelector('time')).toHaveAttribute('datetime')
  expect(screen.queryByText('Start a discussion')).not.toBeInTheDocument()
})
it('distinguishes agent identity and owner without a fake human account', () => {
  render(
    <PostFeed
      {...scope}
      initial={{
        ...initial,
        data: [
          {
            ...root,
            authorUserId: null,
            actor: {
              kind: 'agent',
              userId: null,
              label: 'Codex',
              ownerUserId: 'usr_1',
              agentIdentityId: 'codex-cli',
            },
          },
        ],
      }}
    />
  )
  expect(screen.getByText('Codex')).toBeInTheDocument()
  expect(screen.getByText('Owner: Alex')).toBeInTheDocument()
})
it('opens direct reply with parent preview, preserves draft on close and clears on success', async () => {
  const user = userEvent.setup()
  render(<PostFeed {...scope} initial={initial} />)
  await user.click(screen.getByRole('button', { name: '↩ Reply' }))
  expect(
    screen.getByRole('dialog', { name: 'Replying to Alex' })
  ).toBeInTheDocument()
  const textbox = screen.getByRole('textbox')
  await user.type(textbox, 'A saved reply')
  await user.click(screen.getByRole('button', { name: 'Close' }))
  await user.click(screen.getByRole('button', { name: '↩ Reply' }))
  expect(screen.getByRole('textbox')).toHaveValue('A saved reply')
  await user.click(screen.getByRole('button', { name: 'Reply' }))
  await waitFor(() =>
    expect(mocks.reply).toHaveBeenCalledWith(
      'prj_1',
      'dsc_1',
      expect.objectContaining({
        body: 'A saved reply',
        requestId: expect.any(String),
      })
    )
  )
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  )
  expect(mocks.push).not.toHaveBeenCalled()
  expect(
    localStorage.getItem('876-projects:posts:org_1:usr_1:prj_1:dsc_1')
  ).toBeNull()
})
it('creates a body-only post, stays on the feed and highlights its actual row', async () => {
  const user = userEvent.setup()
  mocks.request.mockResolvedValue({
    data: { ...initial, data: [{ ...root, id: 'dsc_new', body: 'New body' }] },
    error: null,
  })
  render(<PostFeed {...scope} initial={initial} />)
  await user.click(screen.getByRole('button', { name: 'New post' }))
  await user.type(screen.getByRole('textbox'), 'New body')
  await user.click(screen.getByRole('button', { name: 'Post' }))
  await waitFor(() =>
    expect(document.getElementById('post-dsc_new')).toHaveClass('bg-muted')
  )
  expect(mocks.create).toHaveBeenCalledWith('prj_1', {
    body: 'New body',
    requestId: expect.any(String),
  })
  expect(mocks.push).not.toHaveBeenCalled()
})
it('keeps failed drafts and reuses the request id for a retry', async () => {
  const user = userEvent.setup()
  mocks.create.mockResolvedValue({
    data: null,
    error: { message: 'Try again' },
  })
  render(<PostFeed {...scope} initial={initial} />)
  await user.click(screen.getByRole('button', { name: 'New post' }))
  await user.type(screen.getByRole('textbox'), 'Retry body')
  await user.click(screen.getByRole('button', { name: 'Post' }))
  await screen.findByRole('alert')
  await user.click(screen.getByRole('button', { name: 'Post' }))
  await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(2))
  expect(mocks.create.mock.calls[0][1].requestId).toBe(
    mocks.create.mock.calls[1][1].requestId
  )
  expect(screen.getByRole('textbox')).toHaveValue('Retry body')
})
it('loads another page and refreshes on foreground focus', async () => {
  const user = userEvent.setup()
  render(<PostFeed {...scope} initial={{ ...initial, has_more: true }} />)
  await user.click(screen.getByRole('button', { name: 'Load more' }))
  expect(mocks.request).toHaveBeenCalledWith(
    '/api/projects/prj_1/discussions?startingAfter=dsc_1'
  )
  window.dispatchEvent(new Event('focus'))
  await waitFor(() =>
    expect(mocks.request).toHaveBeenCalledWith(
      '/api/projects/prj_1/discussions'
    )
  )
})
it('announces locks and renders continuous replies with one sticky compose target', () => {
  render(
    <PostThread
      {...scope}
      root={{ ...root, locked: true }}
      initialReplies={{
        object: 'list',
        data: [],
        has_more: false,
        total_count: null,
        url: '/',
      }}
    />
  )
  expect(
    screen.getAllByText('Replies are turned off for this post.').length
  ).toBeGreaterThan(0)
  expect(
    screen.queryByRole('button', { name: /Reply/ })
  ).not.toBeInTheDocument()
})
it('keeps empty-state composition available and does not expose management to readers', () => {
  render(<PostFeed {...scope} initial={{ ...initial, data: [] }} />)
  expect(screen.getByText('No posts yet.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'New post' })).toBeInTheDocument()
  expect(screen.queryByLabelText('Post actions')).not.toBeInTheDocument()
})

it('never restores another user’s draft and expires old drafts', async () => {
  const user = userEvent.setup()
  localStorage.setItem(
    '876-projects:posts:org_1:usr_other:prj_1:root',
    JSON.stringify({
      body: 'Private draft',
      rich: false,
      value: { contentFormat: 'markdown', body: '' },
      requestId: crypto.randomUUID(),
      expires: Date.now() + 60000,
    })
  )
  localStorage.setItem(
    '876-projects:posts:org_1:usr_1:prj_1:root',
    JSON.stringify({
      body: 'Expired draft',
      rich: false,
      value: { contentFormat: 'markdown', body: '' },
      requestId: crypto.randomUUID(),
      expires: 1,
    })
  )
  render(<PostFeed {...scope} initial={initial} />)
  await user.click(screen.getByRole('button', { name: 'New post' }))
  expect(screen.getByRole('textbox')).toHaveValue('')
  expect(
    localStorage.getItem('876-projects:posts:org_1:usr_other:prj_1:root')
  ).toBeNull()
})
it('opens the thread from the body and renders zero/singular reply counts correctly', async () => {
  const user = userEvent.setup()
  const { rerender } = render(
    <PostFeed
      {...scope}
      initial={{
        ...initial,
        data: [{ ...root, postCount: 0, lastReplyAt: null }],
      }}
    />
  )
  expect(
    screen.queryByRole('link', { name: /0 replies/ })
  ).not.toBeInTheDocument()
  await user.click(screen.getByText('Keep Live View visible.'))
  expect(mocks.push).toHaveBeenCalledWith('/projects/prj_1/posts/dsc_1')
  rerender(
    <PostFeed
      key="singular"
      {...scope}
      initial={{ ...initial, data: [{ ...root, postCount: 1 }] }}
    />
  )
  expect(
    screen.getByRole('link', { name: /1 reply.*last reply/ })
  ).toBeInTheDocument()
})
