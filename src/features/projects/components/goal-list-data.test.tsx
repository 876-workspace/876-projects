/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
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

  it('shows real project and member names, but not raw reference IDs when those names are unavailable', async () => {
    mocks.listGoals.mockResolvedValue({
      data: { data: [{ ...GOAL, ownerUserId: 'usr_former_123' }] },
      error: null,
    })
    let markup = renderToStaticMarkup(
      await GoalListData({ filterStatus: 'active' })
    )
    expect(markup).toContain('Project unavailable')
    expect(markup).toContain('Former member')
    expect(markup).not.toContain('project-1')
    expect(markup).not.toContain('usr_former_123')

    mocks.listProjects.mockResolvedValue({
      data: { data: [{ id: GOAL.projectId, name: 'Release Team' }] },
      error: null,
    })
    mocks.memberLabels.mockResolvedValue({
      labels: { usr_former_123: 'Ada Lovelace' },
      error: null,
    })
    markup = renderToStaticMarkup(
      await GoalListData({ filterStatus: 'active' })
    )
    expect(markup).toContain('Release Team')
    expect(markup).toContain('Ada Lovelace')
  })

  it('preserves status, owner, team and project when paging', async () => {
    mocks.listGoals.mockResolvedValue({
      data: { data: [GOAL], has_more: true },
      error: null,
    })
    const html = renderToStaticMarkup(
      await GoalListData({
        filterStatus: 'active',
        teamId: 'team_1',
        ownerUserId: 'user_1',
        project: 'project-1',
        after: 'goal_0',
      })
    )
    expect(mocks.listGoals).toHaveBeenLastCalledWith('org_1', {
      status: 'open',
      teamId: 'team_1',
      ownerUserId: 'user_1',
      projectId: 'project-1',
      after: 'goal_0',
      limit: 25,
    })
    expect(html).toContain('after=goal-1')
    expect(html).toContain('ownerUserId=user_1')
  })

  it('hides the Target column when no row has a date', async () => {
    const markup = renderToStaticMarkup(
      await GoalListData({ filterStatus: 'active' })
    )

    expect(markup).not.toContain('>Target</th>')
    expect(markup).toContain('Unassigned')
  })
})
