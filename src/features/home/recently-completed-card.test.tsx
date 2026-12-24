import '@testing-library/jest-dom/vitest'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RecentlyCompleted } from '@876/projects/contracts'
const load = vi.hoisted(() => vi.fn())
const preferences = vi.hoisted(() => ({ read: vi.fn(), write: vi.fn() }))
vi.mock('@/lib/client/request', () => ({ request: load }))
vi.mock('@/lib/client/view-preferences', () => ({
  fetchViewPreference: preferences.read,
  updateViewPreference: preferences.write,
}))
import { RecentlyCompletedCard } from './recently-completed-card'

type Option = RecentlyCompleted['scopes'][number]

const issue = {
  id: 'one',
  identifier: 'PROJ-1',
  title: 'Send the update',
  completedAt: 1980,
}
const project = { id: 'p', key: 'PROJ', name: 'Projects' }
const tab = (value: Option['value'], label: string): Option => ({
  value,
  label,
  placement: 'tab',
})
const overflow = (value: Option['value'], label: string): Option => ({
  value,
  label,
  placement: 'overflow',
})
const adminViews = [
  tab('everyone', 'Everyone'),
  tab('mine', 'Mine'),
  overflow('projects', 'My projects'),
]
const memberViews = [
  tab('for-you', 'For you'),
  tab('mine', 'Mine'),
  tab('team:a', 'Alpha'),
  tab('team:b', 'Beta'),
  overflow('projects', 'My projects'),
  overflow('everyone', 'Everyone'),
]
const noPreference = { defaultViewRef: null, favoriteViewRefs: [] }
const tabNames = () =>
  within(screen.getByRole('group', { name: 'Completed issues scope' }))
    .getAllByRole('button')
    .map((button) => button.textContent)
const member: RecentlyCompleted = {
  scope: 'for-you',
  scopes: memberViews,
  windowSeconds: 86400,
  counts: { total: 0, agents: 0, people: 0 },
  rows: [],
}
const empty: RecentlyCompleted = {
  scope: 'everyone',
  scopes: adminViews,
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
  preferences.read.mockReset().mockResolvedValue(noPreference)
  preferences.write.mockReset()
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
    expect(
      screen.getByText('Nothing of yours in the last 24 hours')
    ).toBeVisible()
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
    fireEvent.click(
      screen.getByRole('button', { name: 'More completed views' })
    )
    fireEvent.click(
      await screen.findByRole('menuitem', { name: 'My projects' })
    )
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

describe('Recently completed views', () => {
  it('puts the pinned team first and opens on the stored default', async () => {
    preferences.read.mockResolvedValue({
      ...noPreference,
      defaultViewRef: 'system:team-b',
      pinnedViewRefs: ['system:team-b', 'system:team-gone'],
    })
    load.mockResolvedValue({
      data: { ...member, scope: 'team:b' },
      error: null,
    })
    render(<RecentlyCompletedCard initial={member} now={2000} />)

    expect(
      await screen.findByText('Nothing completed by Beta in the last 24 hours')
    ).toBeVisible()
    expect(tabNames()).toEqual(['Beta', 'For you', 'Mine', 'Alpha'])
    expect(screen.getByRole('button', { name: 'Beta' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(window.location.search).toBe('?other=kept&completed=team%3Ab')
    expect(load).toHaveBeenCalledTimes(1)
    expect(load).toHaveBeenCalledWith(
      '/api/home/recently-completed?completed=team%3Ab',
      expect.anything()
    )
    expect(preferences.read).toHaveBeenCalledTimes(1)
  })

  it('keeps the view the URL names over the stored default', async () => {
    window.history.replaceState(null, '', '/?completed=projects')
    preferences.read.mockResolvedValue({
      ...noPreference,
      defaultViewRef: 'system:mine',
    })
    render(
      <RecentlyCompletedCard
        initial={{ ...member, scope: 'projects' }}
        now={2000}
      />
    )
    await act(async () => {})

    expect(screen.getByRole('button', { name: 'My projects' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(load).not.toHaveBeenCalled()
  })

  it('applies the stored default when the URL names a view not offered', async () => {
    window.history.replaceState(null, '', '/?completed=team%3Axyz')
    preferences.read.mockResolvedValue({
      ...noPreference,
      defaultViewRef: 'system:mine',
    })
    load.mockResolvedValue({ data: { ...member, scope: 'mine' }, error: null })
    render(<RecentlyCompletedCard initial={member} now={2000} />)

    await waitFor(() => expect(window.location.search).toBe('?completed=mine'))
  })

  it('pins and sets a default from the overflow menu', async () => {
    preferences.write.mockResolvedValue({
      ...noPreference,
      pinnedViewRefs: ['system:everyone'],
    })
    render(<RecentlyCompletedCard initial={member} now={2000} />)
    await act(async () => {})
    fireEvent.click(
      screen.getByRole('button', { name: 'More completed views' })
    )
    fireEvent.click(
      await screen.findByRole('menuitem', { name: 'Pin Everyone' })
    )

    await waitFor(() =>
      expect(tabNames()).toEqual([
        'Everyone',
        'For you',
        'Mine',
        'Alpha',
        'Beta',
      ])
    )
    expect(preferences.write).toHaveBeenCalledWith(
      'home.completed',
      'pin',
      'system:everyone'
    )
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'Set Alpha as default' })
    )
    expect(preferences.write).toHaveBeenCalledWith(
      'home.completed',
      'set-default',
      'system:team-a'
    )
  })

  it('points an empty Mine at the first team', async () => {
    load.mockResolvedValue({
      data: { ...member, scope: 'team:a' },
      error: null,
    })
    render(
      <RecentlyCompletedCard
        initial={{ ...member, scope: 'mine' }}
        now={2000}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'View Alpha' }))

    expect(
      await screen.findByText('Nothing completed by Alpha in the last 24 hours')
    ).toBeVisible()
  })
})
