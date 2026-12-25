import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import type { PortalDiscussionList } from '@876/projects/portal'
const mock = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('@/lib/client/request', () => ({ request: mock.request }))
import { PortalPosts, PortalPostReplies } from './portal-post-pages.js'
const post = (id: string) => ({
  object: 'portal.discussion' as const,
  id,
  projectId: 'prj_1',
  title: 'Post',
  body: `Post ${id}`,
  pinned: false,
  createdAt: 1,
  updatedAt: 1,
})
const initial: PortalDiscussionList = {
  object: 'list',
  data: [post('1'), post('2')],
  has_more: true,
  total_count: null,
  url: '/',
}
const reply = (id: string) => ({
  id,
  body: `Reply ${id}`,
  authorLabel: 'Alex',
  ownerLabel: null,
})
beforeEach(() => {
  mock.request.mockReset()
})
it('appends multiple Post pages without navigation, losing previous rows, or duplicate overlaps', async () => {
  const user = userEvent.setup()
  mock.request
    .mockResolvedValueOnce({
      data: { ...initial, data: [post('2'), post('3')] },
      error: null,
    })
    .mockResolvedValueOnce({
      data: { ...initial, data: [post('4')], has_more: false },
      error: null,
    })
  render(<PortalPosts projectId="prj_1" initial={initial} />)
  const first = screen.getByText('Post 1')
  await user.click(screen.getByRole('button', { name: 'Load more' }))
  await screen.findByText('Post 3')
  expect(screen.getByText('Post 1')).toBe(first)
  expect(screen.getAllByText('Post 2')).toHaveLength(1)
  await user.click(screen.getByRole('button', { name: 'Load more' }))
  await screen.findByText('Post 4')
  expect(screen.getAllByRole('listitem')).toHaveLength(4)
  expect(mock.request.mock.calls[0][0]).toContain('startingAfter=2')
  expect(mock.request.mock.calls[1][0]).toContain('startingAfter=3')
  expect(
    screen.queryByRole('button', { name: 'Load more' })
  ).not.toBeInTheDocument()
})
it('keeps the full reply conversation when appending pages and preserves agent ownership', async () => {
  const user = userEvent.setup()
  mock.request
    .mockResolvedValueOnce({
      data: {
        items: [
          reply('2'),
          { ...reply('3'), authorLabel: 'Codex', ownerLabel: 'Alex' },
        ],
        hasMore: true,
      },
      error: null,
    })
    .mockResolvedValueOnce({
      data: { items: [reply('4')], hasMore: false },
      error: null,
    })
  render(
    <PortalPostReplies
      projectId="prj_1"
      postId="dsc_1"
      initial={{ items: [reply('1'), reply('2')], hasMore: true }}
    />
  )
  const [firstReplyRow] = screen.getAllByRole('listitem')
  await user.click(screen.getByRole('button', { name: 'Load more replies' }))
  await screen.findByText('Reply 3')
  expect(screen.getAllByRole('listitem')[0]).toBe(firstReplyRow)
  expect(within(firstReplyRow).getByText('Reply 1')).toBeInTheDocument()
  expect(screen.getAllByText('Reply 2')).toHaveLength(1)
  expect(screen.getByText('Codex')).toBeInTheDocument()
  expect(screen.getByText('Owner: Alex')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Load more replies' }))
  await screen.findByText('Reply 4')
  expect(screen.getAllByRole('listitem')).toHaveLength(4)
  expect(mock.request.mock.calls[1][0]).toContain('startingAfter=3')
})
it('preserves loaded pages after failure and retries the same cursor', async () => {
  const user = userEvent.setup()
  mock.request
    .mockResolvedValueOnce({
      data: { ...initial, data: [post('3')] },
      error: null,
    })
    .mockRejectedValueOnce(new Error('Offline'))
    .mockResolvedValueOnce({
      data: { ...initial, data: [post('4')], has_more: false },
      error: null,
    })
  render(<PortalPosts projectId="prj_1" initial={initial} />)
  await user.click(screen.getByRole('button', { name: 'Load more' }))
  await screen.findByText('Post 3')
  await user.click(screen.getByRole('button', { name: 'Load more' }))
  await screen.findByRole('alert')
  expect(screen.getByText('Post 1')).toBeInTheDocument()
  expect(screen.getByText('Post 3')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Load more' }))
  await screen.findByText('Post 4')
  expect(mock.request.mock.calls[1][0]).toBe(mock.request.mock.calls[2][0])
})
it('allows only one in-flight page request and announces loading', async () => {
  const user = userEvent.setup()
  let resolve!: (value: unknown) => void
  mock.request.mockReturnValue(
    new Promise((done) => {
      resolve = done
    })
  )
  render(<PortalPosts projectId="prj_1" initial={initial} />)
  await user.dblClick(screen.getByRole('button', { name: 'Load more' }))
  expect(mock.request).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('button', { name: 'Load more' })).toHaveAttribute(
    'aria-busy',
    'true'
  )
  resolve({
    data: { ...initial, data: [post('3')], has_more: false },
    error: null,
  })
  await waitFor(() => expect(screen.getByText('Post 3')).toBeInTheDocument())
})
