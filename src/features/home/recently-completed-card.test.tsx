import '@testing-library/jest-dom/vitest'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  decodeIssueFilterParam,
  type RecentlyCompleted,
} from '@876/projects/contracts'
const load = vi.hoisted(() => vi.fn())
const preferences = vi.hoisted(() => ({ read: vi.fn(), write: vi.fn() }))
vi.mock('@/lib/client/request', () => ({ request: load }))
vi.mock('@/lib/client/view-preferences', () => ({
  fetchViewPreference: preferences.read,
  updateViewPreference: preferences.write,
}))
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
type Option = RecentlyCompleted['scopes'][number]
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
  counts: { issues: 0, goals: 0, releases: 0, agents: 0, people: 0 },
  rows: [],
}
const empty: RecentlyCompleted = {
  scope: 'everyone',
  scopes: adminViews,
  windowSeconds: 86400,
  counts: { issues: 0, goals: 0, releases: 0, agents: 0, people: 0 },
  rows: [],
}
const feed = (...rows: Row[]): RecentlyCompleted => ({
  ...empty,
  counts: { issues: 3, goals: 0, releases: 0, agents: 0, people: 3 },
  rows,
})
const initial: RecentlyCompleted = {
  ...feed(issueRow),
  counts: { issues: 1, goals: 0, releases: 0, agents: 0, people: 1 },
}
const card = (value: RecentlyCompleted) => (
  <RecentlyCompletedCard initial={value} now={2000} />
)

beforeEach(() => {
  load.mockReset()
  preferences.read.mockReset().mockResolvedValue(noPreference)
  preferences.write.mockReset()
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
    expect(screen.getByRole('img', { name: 'Issue completed' })).toBeVisible()
    expect(screen.queryByRole('img', { name: 'Projects' })).toBeNull()
    expect(screen.getByRole('img', { name: 'Jo Henry' })).toBeVisible()
    expect(screen.queryByRole('link', { name: 'See all' })).toBeNull()
    expect(
      screen.getByRole('link', { name: 'View completed activity' })
    ).toHaveAttribute('href', '/issues?status=completed')
  })

  it('shows the model as a logo only, with no harness mark', () => {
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
    expect(screen.queryByText('Claude Opus 5.6')).toBeNull()
    expect(
      screen.getByRole('img', {
        name: 'Jo Henry, with Claude Opus 5.6 and 1 other model',
      })
    ).toHaveTextContent('+1')
    expect(container.querySelector('[data-testid^="harness-mark"]')).toBeNull()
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

  it('shows the team mark without its name, and names it for assistive tech', () => {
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
    expect(screen.queryByText('Core')).toBeNull()
    expect(screen.getByRole('img', { name: 'Core' })).toHaveAttribute(
      'title',
      'Core'
    )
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
    expect(screen.queryByText('2 teams')).toBeNull()
    expect(screen.getByRole('img', { name: 'Jo Henry' })).toBeVisible()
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
    expect(
      screen.getByText('Nothing of yours in the last 24 hours')
    ).toBeVisible()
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
    fireEvent.click(
      screen.getByRole('button', { name: 'More completed views' })
    )
    fireEvent.click(
      await screen.findByRole('menuitem', { name: 'My projects' })
    )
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

const goalCompleted: Row = {
  type: 'goal',
  key: 'goal-completed:goal_1',
  project,
  completedAt: 1900,
  attribution,
  goal: { id: 'goal_1', key: 'G-1', name: 'Faster Home' },
  issueCount: 16,
}
const released: Row = {
  type: 'release',
  key: 'release:rel_1',
  project,
  completedAt: 1800,
  attribution,
  releaseId: 'rel_1',
  name: 'Projects 1.2',
  version: '1.2.0',
}

describe('Goal and release rows', () => {
  it('shows a completed goal with its own mark and context', () => {
    render(card(feed(goalCompleted)))

    expect(screen.getByRole('img', { name: 'Goal completed' })).toBeVisible()
    expect(screen.getByRole('link', { name: 'Faster Home' })).toHaveAttribute(
      'href',
      '/goals/goal_1'
    )
    expect(screen.getByRole('listitem')).toHaveTextContent(
      'Goal completed · 16 issues · Projects'
    )
    expect(screen.queryByRole('img', { name: 'Projects' })).toBeNull()
    expect(screen.getByRole('img', { name: 'Jo Henry' })).toBeVisible()
  })

  it('shows a release with its version', () => {
    render(card(feed(released)))

    expect(
      screen.getByRole('img', { name: 'Release published' })
    ).toBeVisible()
    expect(screen.getByRole('link', { name: 'Projects 1.2' })).toHaveAttribute(
      'href',
      '/projects/p/releases/rel_1'
    )
    expect(screen.getByRole('listitem')).toHaveTextContent(
      'Release · 1.2.0 · Projects'
    )
  })

  // "_" marks a non-breaking space, so the line can only wrap at a plain one.
  it.each([
    [
      { issues: 16, goals: 1, releases: 1 },
      86400 as const,
      '16_issues_completed_in_the_last_24_hours ·_1_goal ·_1_release',
    ],
    [
      { issues: 9, goals: 2, releases: 3 },
      604800 as const,
      '9_issues_completed_in_the_last_7_days ·_2_goals ·_3_releases',
    ],
    [
      { issues: 0, goals: 1, releases: 0 },
      86400 as const,
      'Completed_in_the_last_24_hours ·_1_goal',
    ],
    [
      { issues: 0, goals: 0, releases: 2 },
      604800 as const,
      'Completed_in_the_last_7_days ·_2_releases',
    ],
    [
      { issues: 0, goals: 0, releases: 0 },
      604800 as const,
      'Nothing_completed_in_the_last_7_days',
    ],
  ])('lists %j without adding them together', (counts, windowSeconds, line) => {
    const { container } = render(
      card({
        ...empty,
        windowSeconds,
        counts: { ...counts, agents: 0, people: 0 },
      })
    )

    // `textContent` keeps the non-breaking spaces that text queries collapse.
    expect(container.querySelector('[aria-live="polite"]')?.textContent).toBe(
      line.replaceAll('_', '\u00a0')
    )
  })

  it('names the seven-day window in an empty view', () => {
    render(card({ ...empty, scope: 'mine', windowSeconds: 604800 }))

    expect(
      screen.getByText('Nothing of yours in the last 7 days')
    ).toBeVisible()
  })
})

describe('Newly arrived rows', () => {
  const shimmered = () =>
    screen
      .getAllByRole('listitem')
      .filter((item) => item.classList.contains('recently-completed-arrived'))

  it('shimmers only a row the last snapshot did not have', () => {
    const view = render(card(feed(issueRow)))
    expect(shimmered()).toHaveLength(0)

    view.rerender(card(feed(goalCompleted, issueRow)))

    expect(shimmered()).toHaveLength(1)
    expect(shimmered()[0]).toHaveTextContent('Faster Home')

    view.rerender(card(feed(goalCompleted, issueRow)))
    expect(shimmered()).toHaveLength(0)
  })

  it('does not shimmer another view’s rows', async () => {
    load.mockResolvedValue({
      data: { ...feed(released), scope: 'mine' },
      error: null,
    })
    render(card(initial))
    fireEvent.click(screen.getByRole('button', { name: 'Mine' }))

    expect(
      await screen.findByRole('link', { name: 'Projects 1.2' })
    ).toBeVisible()
    expect(shimmered()).toHaveLength(0)
  })

  it('animates once, and not under reduced motion', () => {
    const css = readFileSync(
      'src/features/home/recently-completed-row.css',
      'utf8'
    )

    const [outside, inside] = css.split(
      '@media (prefers-reduced-motion: no-preference)'
    )
    expect(outside).not.toContain('animation:')
    expect(inside).toMatch(
      /animation: recently-completed-arrived [^;]* 1 both;/
    )
  })
})

const opus = { key: 'claude-opus-5-6', name: 'Claude Opus 5.6' }
const sonnet = { key: 'claude-sonnet-5-6', name: 'Claude Sonnet 5.6' }
const gpt = { key: 'gpt-6.2-sol', name: 'GPT Sol 6.2' }
const gemini = { key: 'gemini-3-pro', name: 'Gemini 3 Pro' }

describe('Row type tiles', () => {
  it.each([
    ['Issue completed', issueRow],
    ['Issues completed', rollup()],
    [
      'Issues completed',
      rollup({
        key: 'goal:g',
        goal: { id: 'goal_1', key: 'G-1', name: 'Faster Home' },
      }),
    ],
    ['Goal completed', goalCompleted],
    ['Release published', released],
  ] as const)('labels the row "%s" by its type, not its project', (label, row) => {
    const { container } = render(card(feed(row)))
    const tile = screen.getByRole('img', { name: label })
    expect(tile).toHaveAttribute('data-slot', 'row-type')
    expect(tile.querySelector('svg')).not.toBeNull()
    // No project monogram in the tile or anywhere in the row.
    expect(tile.textContent).toBe('')
    expect(screen.queryByRole('img', { name: 'Projects' })).toBeNull()
    expect(container.querySelectorAll('[data-slot="row-type"]')).toHaveLength(1)
  })
})

describe('Row meta line', () => {
  const people = [
    { userId: 'r', name: 'Raheem McDonald', avatar: null },
    { userId: 'a', name: 'Al Roe', avatar: null },
  ]
  const withAll = (models: Row['attribution']['models'], modelCount: number) =>
    render(
      card(
        feed({
          ...issueRow,
          attribution: {
            ...attribution,
            people,
            peopleCount: 3,
            models,
            modelCount,
          },
        })
      )
    )

  it('shows no names as text and names everyone in the group label', () => {
    const { container } = withAll([opus, sonnet], 2)
    const meta = container.querySelector('[data-slot="row-attribution"]')!
    const label =
      'Raheem McDonald and 2 others, with Claude Opus 5.6 and Claude Sonnet 5.6'
    expect(meta).toHaveAttribute('role', 'img')
    expect(meta).toHaveAccessibleName(label)
    expect(meta).toHaveAttribute('title', label)
    const line = meta.parentElement!
    for (const name of ['Raheem McDonald', 'Al Roe', 'Opus', 'Sonnet'])
      expect(line.textContent).not.toContain(name)
    // The time is alone on the left; the group sits hard right.
    expect(line.firstElementChild?.tagName).toBe('TIME')
    expect(line.lastElementChild).toBe(meta)
  })

  it('renders one logo for two models of the same brand', () => {
    const { container } = withAll([opus, sonnet], 2)
    const logos = container.querySelector('[data-slot="row-models"]')!
    expect(logos).toHaveAttribute('aria-hidden')
    expect(logos.querySelectorAll('img, span[aria-hidden]')).toHaveLength(1)
  })

  it('counts the models beyond those listed', () => {
    const { container } = withAll([opus, gpt, gemini], 4)
    const logos = container.querySelector('[data-slot="row-models"]')!
    expect(logos).toHaveTextContent('+1')
    expect(logos.querySelectorAll('img, span[aria-hidden]')).toHaveLength(3)
    expect(
      screen.getByRole('img', {
        name: 'Raheem McDonald and 2 others, with Claude Opus 5.6, GPT Sol 6.2, Gemini 3 Pro and 1 other model',
      })
    ).toBeVisible()
  })

  it('never wraps, and the faces and logos never shrink', () => {
    const { container } = withAll([opus], 1)
    const meta = container.querySelector('[data-slot="row-attribution"]')!
    expect(meta.parentElement).toHaveClass('flex-nowrap', 'whitespace-nowrap')
    expect(meta).toHaveClass('shrink-0')
    expect(container.querySelector('[data-slot="row-people"]')).toHaveClass(
      'shrink-0'
    )
    expect(container.querySelector('[data-slot="row-models"]')).toHaveClass(
      'shrink-0'
    )
    for (const logo of meta.querySelectorAll('[data-slot="row-models"] > *'))
      expect(logo).toHaveClass('shrink-0')
  })
})
