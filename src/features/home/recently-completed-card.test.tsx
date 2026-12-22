import '@testing-library/jest-dom/vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RecentlyCompleted } from '@876/projects/contracts'
const load = vi.hoisted(() => vi.fn())
vi.mock('@/lib/client/request', () => ({ request: load }))
import { RecentlyCompletedCard } from './recently-completed-card'

const issue = {
  id: 'one',
  identifier: 'PROJ-1',
  title: 'Send the update',
  completedAt: 1980,
}
const project = { id: 'p', key: 'PROJ', name: 'Projects' }
const empty: RecentlyCompleted = {
  scope: 'everyone',
  windowSeconds: 86400,
  counts: { total: 0, agents: 0, people: 0 },
  rows: [],
}
const initial: RecentlyCompleted = {
  ...empty,
  counts: { total: 1, agents: 0, people: 1 },
  rows: [
    {
      kind: 'issue',
      actor: { kind: 'person', userId: 'u', name: 'Jo Henry', avatar: null },
      project,
      completedAt: issue.completedAt,
      count: 1,
      issues: [issue],
    },
  ],
}
beforeEach(() => {
  load.mockReset()
  window.history.replaceState(null, '', '/?other=kept')
})
describe('Recently completed card', () => {
  it('renders count, linked issue, person, and completed-only See all', () => {
    render(<RecentlyCompletedCard initial={initial} now={2000} />)
    expect(
      screen.getByText('1 closed in the last 24 hours · 0 by agents')
    ).toBeVisible()
    expect(screen.getByRole('link', { name: issue.title })).toHaveAttribute(
      'href',
      '/issues/PROJ-1'
    )
    expect(screen.getByRole('img', { name: 'Jo Henry' })).toBeVisible()
    expect(screen.getByRole('link', { name: 'See all' })).toHaveAttribute(
      'href',
      '/issues?status=completed'
    )
  })

  it('expands and collapses accessible group issue links', () => {
    const second = {
      ...issue,
      id: 'two',
      identifier: 'PROJ-2',
      title: 'Review the update',
    }
    render(
      <RecentlyCompletedCard
        initial={{
          ...initial,
          rows: [
            {
              ...initial.rows[0]!,
              kind: 'group',
              count: 2,
              issues: [issue, second],
            },
          ],
        }}
        now={2000}
      />
    )
    const toggle = screen.getByRole('button', {
      name: 'Jo Henry closed 2 issues in Projects',
    })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('link', { name: issue.title })).toBeNull()
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('link', { name: second.title })).toHaveAttribute(
      'href',
      '/issues/PROJ-2'
    )
    fireEvent.click(toggle)
    expect(screen.queryByRole('link', { name: second.title })).toBeNull()
  })

  it('updates the URL, keeps existing rows while loading and applies the new scope', async () => {
    let resolve: (value: {
      data: RecentlyCompleted
      error: null
    }) => void = () => {}
    load.mockReturnValue(
      new Promise((res) => {
        resolve = res
      })
    )
    render(<RecentlyCompletedCard initial={initial} now={2000} />)
    fireEvent.click(screen.getByRole('button', { name: 'Mine' }))
    expect(window.location.search).toBe('?other=kept&completed=mine')
    expect(screen.getByRole('button', { name: 'Mine' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(screen.getByRole('link', { name: issue.title })).toBeVisible()
    expect(screen.getByText('Loading view…')).toBeVisible()
    expect(load).toHaveBeenCalledWith(
      '/api/home/recently-completed?completed=mine',
      expect.objectContaining({ cache: 'no-store' })
    )
    await act(async () =>
      resolve({ data: { ...empty, scope: 'mine' }, error: null })
    )
    expect(screen.getByText('No recently closed issues')).toBeVisible()
    expect(
      screen.getByText('Nothing closed in the last 24 hours')
    ).toBeVisible()
  })

  it('keeps the previous view on failure and retries the same selection', async () => {
    load
      .mockResolvedValueOnce({
        data: null,
        error: { code: 'error/unavailable', message: 'Service unavailable.' },
      })
      .mockResolvedValueOnce({
        data: { ...empty, scope: 'projects' },
        error: null,
      })
    render(<RecentlyCompletedCard initial={initial} now={2000} />)
    fireEvent.click(screen.getByRole('button', { name: 'My projects' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Service unavailable.'
    )
    expect(screen.getByRole('link', { name: issue.title })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    expect(screen.getByText('No recently closed issues')).toBeVisible()
  })

  it('replaces the snapshot and keeps an open group open when an issue joins it', () => {
    const second = {
      ...issue,
      id: 'two',
      identifier: 'PROJ-2',
      title: 'Review the update',
    }
    const third = {
      ...issue,
      id: 'three',
      identifier: 'PROJ-3',
      title: 'Ship the update',
      completedAt: 1990,
    }
    const group = (issues: (typeof issue)[]): RecentlyCompleted => ({
      ...initial,
      rows: [
        {
          ...initial.rows[0]!,
          kind: 'group',
          completedAt: issues[0]!.completedAt,
          count: issues.length,
          issues,
        },
      ],
    })
    const view = render(
      <RecentlyCompletedCard initial={group([issue, second])} now={2000} />
    )
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Jo Henry closed 2 issues in Projects',
      })
    )

    view.rerender(
      <RecentlyCompletedCard
        initial={group([third, issue, second])}
        now={2000}
      />
    )

    expect(
      screen.getByRole('button', {
        name: 'Jo Henry closed 3 issues in Projects',
      })
    ).toHaveAttribute('aria-expanded', 'true')
    expect(screen.queryByRole('button', { name: /closed 2 issues/ })).toBeNull()
    for (const item of [issue, second, third])
      expect(screen.getAllByRole('link', { name: item.title })).toHaveLength(1)
  })
})
