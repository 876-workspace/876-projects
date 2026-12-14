/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  context: vi.fn(),
  listProjects: vi.fn(),
  listGoals: vi.fn(),
  memberLabels: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/goals',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}))

vi.mock('@/lib/auth/require-projects-context', () => ({
  requireProjectsContext: mocks.context,
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    projects: { list: mocks.listProjects },
    goals: { listAll: mocks.listGoals },
  },
}))

vi.mock('@/features/projects/member-labels', () => ({
  loadMemberLabels: mocks.memberLabels,
}))

vi.mock('@/features/projects/components/goal-filter-bar', () => ({
  GoalFilterBar: () => <div>filters</div>,
}))

import { GoalListData } from './goal-list-data.js'

afterEach(cleanup)

const GOAL = {
  id: 'goal-1',
  projectId: 'project-1',
  key: 'M1',
  name: 'Launch readiness',
  summary: null,
  status: 'open',
  ownerUserId: null,
  targetDate: null,
}

describe('GoalListData', () => {
  beforeEach(() => {
    mocks.context.mockResolvedValue({ orgId: 'org_1' })
    mocks.listProjects.mockResolvedValue({
      data: { data: [] },
      error: null,
    })
    mocks.listGoals.mockResolvedValue({
      data: { data: [GOAL] },
      error: null,
    })
    mocks.memberLabels.mockResolvedValue({ labels: {}, error: null })
  })

  it('renders rows without repeating the route title inside the card', async () => {
    const markup = renderToStaticMarkup(
      await GoalListData({ filterStatus: 'active' })
    )

    expect(markup).toContain('Launch readiness')
    expect(markup).toContain('aria-label="Goals"')
    expect(markup).not.toContain('<h2')
  })

  it.each([
    ['active', 'open'],
    ['completed', 'completed'],
    ['canceled', 'canceled'],
    ['all', undefined],
  ] as const)(
    'loads the matching %s lifecycle view',
    async (filterStatus, status) => {
      await GoalListData({ filterStatus })
      expect(mocks.listGoals).toHaveBeenLastCalledWith('org_1', { status, limit: 25 })
    }
  )

  it('shows real project and member names, but not raw reference IDs when those names are unavailable', async () => {
    mocks.listGoals.mockResolvedValue({
      data: { data: [{ ...GOAL, ownerUserId: 'usr_former_123' }] }, error: null,
    })
    let markup = renderToStaticMarkup(await GoalListData({ filterStatus: 'active' }))
    expect(markup).toContain('Project unavailable')
    expect(markup).toContain('Former member')
    expect(markup).not.toContain('project-1')
    expect(markup).not.toContain('usr_former_123')

    mocks.listProjects.mockResolvedValue({ data: { data: [{ id: GOAL.projectId, name: 'Release Team' }] }, error: null })
    mocks.memberLabels.mockResolvedValue({ labels: { usr_former_123: 'Ada Lovelace' }, error: null })
    markup = renderToStaticMarkup(await GoalListData({ filterStatus: 'active' }))
    expect(markup).toContain('Release Team')
    expect(markup).toContain('Ada Lovelace')
  })

  it('preserves status, owner, team and project when paging', async () => {
    mocks.listGoals.mockResolvedValue({
      data: { data: [GOAL], has_more: true }, error: null,
    })
    const html = renderToStaticMarkup(await GoalListData({
      filterStatus: 'active', teamId: 'team_1', ownerUserId: 'user_1',
      project: 'project-1', after: 'goal_0',
    }))
    expect(mocks.listGoals).toHaveBeenLastCalledWith('org_1', {
      status: 'open', teamId: 'team_1', ownerUserId: 'user_1',
      projectId: 'project-1', after: 'goal_0', limit: 25,
    })
    expect(html).toContain('after=goal-1')
    expect(html).toContain('ownerUserId=user_1')
  })

  it('keeps the count footer', async () => {
    const markup = renderToStaticMarkup(
      await GoalListData({ filterStatus: 'active' })
    )

    expect(markup).toContain('1 goals in this view')
  })

  it('hides the Target column when no row has a date', async () => {
    const markup = renderToStaticMarkup(
      await GoalListData({ filterStatus: 'active' })
    )

    expect(markup).not.toContain('>Target</th>')
    expect(markup).toContain('Unassigned')
  })

  it('shows the Target column when a row has a date', async () => {
    mocks.listGoals.mockResolvedValue({
      data: { data: [{ ...GOAL, targetDate: '2026-12-01' }] },
      error: null,
    })
    const markup = renderToStaticMarkup(
      await GoalListData({ filterStatus: 'active' })
    )

    expect(markup).toContain('>Target</th>')
  })

  it('renders the goal summary when present and falls back to key when absent', async () => {
    mocks.listGoals.mockResolvedValue({
      data: {
        data: [
          { ...GOAL, summary: 'Ship every launch gate before November.' },
          {
            ...GOAL,
            id: 'goal-2',
            key: 'M2',
            name: 'Follow-up',
            summary: null,
          },
        ],
      },
      error: null,
    })
    const markup = renderToStaticMarkup(
      await GoalListData({ filterStatus: 'active' })
    )

    expect(markup).toContain('Ship every launch gate before November.')
    expect(markup).toContain('M2')
  })

  it('uses the defined DataTable phone-row classes', async () => {
    mocks.listGoals.mockResolvedValue({
      data: {
        data: [
          {
            ...GOAL,
            status: 'completed',
            summary: 'All checks passing',
          },
        ],
      },
      error: null,
    })
    const markup = renderToStaticMarkup(
      await GoalListData({ filterStatus: 'all' })
    )

    expect(markup).toContain('ds-mrow')
    expect(markup).toContain('class="ds-mrow-lead"')
    expect(markup).toContain('class="ds-mrow-meta"')
    expect(markup).toContain('class="ds-mrow-trailing"')
    expect(markup).toContain('ds-mrow-chevron')
    for (const undefinedClass of [
      'ds-mrow-main',
      'ds-mrow-title',
      'ds-mrow-sub',
      'ds-mrow-tail',
      'ds-mrow-chev ',
      'ds-mrow-chev"',
    ]) {
      expect(markup).not.toContain(undefinedClass)
    }
  })

  it('renders desktop and phone roles with links and empty state', async () => {
    mocks.listProjects.mockResolvedValue({
      data: { data: [{ id: 'project-1', name: 'Console' }] },
      error: null,
    })
    mocks.listGoals.mockResolvedValue({
      data: {
        data: [{ ...GOAL, status: 'completed', summary: 'All checks passing' }],
      },
      error: null,
    })
    const { container, unmount } = render(
      await GoalListData({ filterStatus: 'all' })
    )

    const table = screen.getByRole('table')
    expect(
      within(table).getByRole('link', { name: 'Launch readiness' })
    ).toHaveAttribute('href', '/goals/goal-1')

    const phoneRow = container.querySelector(
      '[data-slot="data-table-rows"] li.ds-mrow'
    )!
    expect(
      within(phoneRow.querySelector('.ds-mrow-lead') as HTMLElement).getByRole(
        'link',
        { name: 'Launch readiness' }
      )
    ).toHaveAttribute('href', '/goals/goal-1')
    expect(phoneRow.querySelector('.ds-mrow-trailing')).toHaveTextContent(
      'Completed'
    )
    expect(phoneRow.querySelector('.ds-mrow-meta')).toHaveTextContent('Console')
    unmount()

    mocks.listGoals.mockResolvedValue({ data: { data: [] }, error: null })
    const emptyRender = render(await GoalListData({ filterStatus: 'active' }))
    expect(
      within(screen.getByRole('table')).getByText('No goals in this view')
    ).toBeInTheDocument()
    expect(
      within(
        emptyRender.container.querySelector(
          '[data-slot="data-table-rows"]'
        ) as HTMLElement
      ).getByText('No goals in this view')
    ).toBeInTheDocument()
  })
})
