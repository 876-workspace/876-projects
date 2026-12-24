import '@testing-library/jest-dom/vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  decodeIssueFilterParam,
  type RecentlyCompleted,
} from '@876/projects/contracts'
const load = vi.hoisted(() => vi.fn())
vi.mock('@/lib/client/request', () => ({ request: load }))
import { RecentlyCompletedCard } from './recently-completed-card'

type Row = RecentlyCompleted['rows'][number]
type Rollup = Extract<Row, { type: 'rollup' }>

const issue = (number: number, title: string) => ({
  id: `iss_${number}`,
  identifier: `PROJ-${number}`,
  title,
  completedAt: 1980 - number,
})
const first = issue(1, 'Send the update')
const second = issue(2, 'Review the update')
const third = issue(3, 'Ship the update')
const project = { id: 'p', key: 'PROJ', name: 'Projects' }
const jo = { userId: 'u', name: 'Jo Henry', avatar: null }
const attribution: Row['attribution'] = {
  people: [jo],
  peopleCount: 1,
  models: [],
  modelCount: 0,
  team: null,
  teamCount: 0,
}
const issueRow: Row = {
  type: 'issue',
  key: `issue:${first.id}`,
  project,
  completedAt: first.completedAt,
  attribution,
  issue: first,
}
function rollup(overrides: Partial<Rollup> = {}): Rollup {
  return {
    type: 'rollup',
    key: 'project:p',
    project,
    completedAt: first.completedAt,
    attribution,
    goal: null,
    count: 3,
    issues: [first, second, third],
    ...overrides,
  }
}
const empty: RecentlyCompleted = {
  scope: 'everyone',
  windowSeconds: 86400,
  counts: { issues: 0, agents: 0, people: 0 },
  rows: [],
}
const feed = (...rows: Row[]): RecentlyCompleted => ({
  ...empty,
  counts: { issues: 3, agents: 0, people: 3 },
  rows,
})
const initial: RecentlyCompleted = {
  ...feed(issueRow),
  counts: { issues: 1, agents: 0, people: 1 },
}
const card = (value: RecentlyCompleted) => (
  <RecentlyCompletedCard initial={value} now={2000} />
)

beforeEach(() => {
  load.mockReset()
  window.history.replaceState(null, '', '/?other=kept')
})

describe('Recently completed card', () => {
  it('leads with the work, then its key, project and people', () => {
    render(card(initial))
    expect(
      screen.getByText('1 issue completed in the last 24 hours')
    ).toBeVisible()
    expect(screen.getByRole('link', { name: first.title })).toHaveAttribute(
      'href',
      '/issues/PROJ-1'
    )
    expect(screen.getByRole('listitem')).toHaveTextContent('PROJ-1 · Projects')
    expect(screen.getByRole('img', { name: 'Projects' })).toBeVisible()
    expect(screen.getByRole('img', { name: 'Jo Henry' })).toBeVisible()
    expect(screen.queryByRole('link', { name: 'See all' })).toBeNull()
    expect(
      screen.getByRole('link', { name: 'View completed activity' })
    ).toHaveAttribute('href', '/issues?status=completed')
  })

  it('shows the model once, with no harness mark and no tick', () => {
    const { container } = render(
      card(
        feed(
          rollup({
            attribution: {
              ...attribution,
              models: [{ key: 'claude-opus-5-6', name: 'Claude Opus 5.6' }],
              modelCount: 2,
            },
          })
        )
      )
    )
    expect(screen.getByText('Claude Opus 5.6')).toBeVisible()
    expect(screen.getByRole('listitem')).toHaveTextContent('+1')
    expect(container.querySelector('[data-testid^="harness-mark"]')).toBeNull()
    // The row's only imagery is the project mark, the model logo and faces.
    expect(container.querySelector('li .text-good')).toBeNull()
  })

  it('names the contributors and counts those not shown', () => {
    const people = [jo, { ...jo, userId: 'v', name: 'Al Roe' }]
    render(
      card(
        feed({
          ...issueRow,
          attribution: { ...attribution, people, peopleCount: 5 },
        })
      )
    )
    const stack = screen.getByRole('img', { name: 'Jo Henry and 4 others' })
    expect(stack).toHaveTextContent('+3')
  })

  it('names the team, or counts several teams, beside the faces', () => {
    const team = { id: 't', name: 'Core', icon: null, color: '#112233' }
    const view = render(
      card(
        feed({
          ...issueRow,
          attribution: {
            ...attribution,
            people: [],
            peopleCount: 0,
            team,
            teamCount: 1,
          },
        })
      )
    )
    expect(screen.getByText('Core')).toBeVisible()
    expect(
      view.container.querySelector('[data-slot="team-mark"]')
    ).toHaveTextContent('C')

    view.rerender(
      card(
        feed({
          ...issueRow,
          attribution: { ...attribution, teamCount: 2 },
        })
      )
    )
    expect(screen.getByText('2 teams')).toBeVisible()
  })

  it('titles a project rollup with its count and previews the newest', () => {
    render(card(feed(rollup())))
    const toggle = screen.getByRole('button', {
      name: '3 issues completed in Projects',
    })
    expect(screen.getByRole('listitem')).toHaveTextContent(
      'Including "Send the update" + 2 more'
    )
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('link', { name: second.title })).toBeNull()
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('link', { name: second.title })).toHaveAttribute(
      'href',
      '/issues/PROJ-2'
    )
    expect(screen.queryByRole('link', { name: /View all/ })).toBeNull()
    fireEvent.click(toggle)
    expect(screen.queryByRole('link', { name: second.title })).toBeNull()
  })

  it('links a longer project rollup to the project’s completed issues', () => {
    render(card(feed(rollup({ count: 14 }))))
    fireEvent.click(screen.getByRole('button', { name: /14 issues/ }))
    expect(screen.getByRole('link', { name: 'View all 14' })).toHaveAttribute(
      'href',
      '/issues?status=completed&project=PROJ'
    )
  })

  it('titles a goal rollup with the goal and links to the goal’s issues', () => {
    render(
      card(
        feed(
          rollup({
            key: 'goal:g',
            goal: { id: 'goal_1', key: 'G-1', name: 'Faster Home' },
            count: 14,
          })
        )
      )
    )
    const toggle = screen.getByRole('button', { name: 'Faster Home' })
    expect(screen.getByRole('listitem')).toHaveTextContent(
      '14 issues completed · Including "Send the update"'
    )
    fireEvent.click(toggle)
    const href = screen
      .getByRole('link', { name: 'View all 14' })
      .getAttribute('href')!
    const params = new URL(href, 'http://localhost').searchParams
    expect(params.get('status')).toBe('completed')
    expect(decodeIssueFilterParam(params.get('f')!)?.root.children).toEqual([
      { kind: 'condition', field: 'goal', operator: 'is', value: 'goal_1' },
    ])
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
    render(card(initial))
    fireEvent.click(screen.getByRole('button', { name: 'Mine' }))
    expect(window.location.search).toBe('?other=kept&completed=mine')
    expect(screen.getByRole('button', { name: 'Mine' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(screen.getByRole('link', { name: first.title })).toBeVisible()
    expect(screen.getByText('Loading view…')).toBeVisible()
    expect(load).toHaveBeenCalledWith(
      '/api/home/recently-completed?completed=mine',
      expect.objectContaining({ cache: 'no-store' })
    )
    await act(async () =>
      resolve({ data: { ...empty, scope: 'mine' }, error: null })
    )
    expect(screen.getByText('Nothing completed yet')).toBeVisible()
    expect(
      screen.getByText('Nothing completed in the last 24 hours')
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
    render(card(initial))
    fireEvent.click(screen.getByRole('button', { name: 'My projects' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Service unavailable.'
    )
    expect(screen.getByRole('link', { name: first.title })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    expect(screen.getByText('Nothing completed yet')).toBeVisible()
  })

  it('keeps an open rollup open when an issue joins it', () => {
    const view = render(card(feed(rollup())))
    fireEvent.click(screen.getByRole('button', { name: /3 issues/ }))

    view.rerender(
      card(
        feed(
          rollup({
            count: 4,
            issues: [issue(4, 'Tell the team'), first, second, third],
          })
        )
      )
    )

    expect(
      screen.getByRole('button', { name: '4 issues completed in Projects' })
    ).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getAllByRole('link', { name: first.title })).toHaveLength(1)
  })
})
