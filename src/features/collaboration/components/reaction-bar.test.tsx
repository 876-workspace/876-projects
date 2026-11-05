// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ toggle: vi.fn() }))
vi.mock('@/lib/client/collaboration', () => ({
  reactionsClient: { toggle: mocks.toggle },
}))

import { ReactionBar } from './reaction-bar.js'

const reactions = [
  { emoji: '👍', count: 3, reactedByMe: true, userIds: ['u1', 'u2', 'u3'] },
  { emoji: '🎉', count: 1, reactedByMe: false, userIds: ['u2'] },
]

function renderBar() {
  return render(
    <ReactionBar
      subjectType="issue_comment"
      subjectId="cmt_1"
      reactions={reactions}
      userLabels={{ u1: 'Ana', u2: 'Bo' }}
      currentUserId="u1"
    />
  )
}

describe('ReactionBar', () => {
  beforeEach(() => mocks.toggle.mockReset())
  afterEach(cleanup)

  it('labels reactions, pressed state and reactors', () => {
    renderBar()
    const mine = screen.getByRole('button', {
      name: '👍 3 reactions, including you',
    })
    expect(mine).toHaveAttribute('aria-pressed', 'true')
    expect(mine).toHaveAttribute('title', 'Reacted with 👍: You, Bo, Unknown member')
    const other = screen.getByRole('button', { name: '🎉 1 reaction' })
    expect(other).toHaveAttribute('aria-pressed', 'false')
  })

  it('toggles optimistically and keeps the server result', async () => {
    let resolve: (value: unknown) => void = () => {}
    mocks.toggle.mockReturnValue(new Promise((r) => (resolve = r)))
    renderBar()
    await userEvent.click(screen.getByRole('button', { name: '🎉 1 reaction' }))

    expect(
      screen.getByRole('button', { name: '🎉 2 reactions, including you' })
    ).toHaveAttribute('aria-pressed', 'true')
    expect(mocks.toggle).toHaveBeenCalledWith({
      subjectType: 'issue_comment',
      subjectId: 'cmt_1',
      emoji: '🎉',
      active: true,
    })
    resolve({
      data: {
        reactions: [
          { emoji: '🎉', count: 2, reactedByMe: true, userIds: ['u2', 'u1'] },
        ],
      },
      error: null,
    })
    await screen.findByRole('button', { name: '🎉 2 reactions, including you' })
    expect(screen.queryByRole('button', { name: /👍/ })).toBeNull()
  })

  it('rolls back and reports an error when the toggle fails', async () => {
    mocks.toggle.mockResolvedValue({
      data: null,
      error: { code: 'x', message: 'Nope.' },
    })
    renderBar()
    await userEvent.click(
      screen.getByRole('button', { name: '👍 3 reactions, including you' })
    )

    await screen.findByRole('alert')
    expect(screen.getByRole('alert')).toHaveTextContent('Nope.')
    expect(mocks.toggle).toHaveBeenCalledWith(
      expect.objectContaining({ emoji: '👍', active: false })
    )
    expect(
      screen.getByRole('button', { name: '👍 3 reactions, including you' })
    ).toHaveAttribute('aria-pressed', 'true')
  })

  it('adds a reaction from the keyboard-reachable picker', async () => {
    mocks.toggle.mockResolvedValue({
      data: {
        reactions: [
          ...reactions,
          { emoji: '🚀', count: 1, reactedByMe: true, userIds: ['u1'] },
        ],
      },
      error: null,
    })
    renderBar()
    const add = screen.getByRole('button', { name: 'Add reaction' })
    expect(add).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(add)
    expect(add).toHaveAttribute('aria-expanded', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'React with 🚀' }))
    await screen.findByRole('button', { name: '🚀 1 reaction, including you' })
    await waitFor(() =>
      expect(screen.queryByRole('group', { name: 'Choose a reaction' })).toBeNull()
    )
  })

  it('closes the picker with Escape and returns focus', async () => {
    renderBar()
    const add = screen.getByRole('button', { name: 'Add reaction' })
    await userEvent.click(add)
    await userEvent.keyboard('{Escape}')
    // Escape is handled on the picker group, so focus it first.
    screen.getByRole('button', { name: 'React with 👍' }).focus()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('group', { name: 'Choose a reaction' })).toBeNull()
    expect(add).toHaveFocus()
  })

  it('shows only the add button when there are no reactions', () => {
    render(<ReactionBar subjectType="discussion_post" subjectId="p1" />)
    expect(screen.getAllByRole('button')).toHaveLength(1)
  })
})
