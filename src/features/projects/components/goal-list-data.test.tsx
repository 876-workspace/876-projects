import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  context: vi.fn(),
  listProjects: vi.fn(),
  listGoals: vi.fn(),
  memberLabels: vi.fn(),
}))

vi.mock('next/navigation', () => ({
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
      expect(mocks.listGoals).toHaveBeenLastCalledWith('org_1', { status })
    }
  )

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

    expect(markup).toContain('class="ds-mrow"')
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
})
