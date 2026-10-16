import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  context: vi.fn(),
  listProjects: vi.fn(),
  listMilestones: vi.fn(),
  memberLabels: vi.fn(),
}))

vi.mock('@/lib/auth/require-projects-context', () => ({
  requireProjectsContext: mocks.context,
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    projects: { list: mocks.listProjects },
    milestones: { listAll: mocks.listMilestones },
  },
}))

vi.mock('@/features/projects/member-labels', () => ({
  loadMemberLabels: mocks.memberLabels,
}))

vi.mock('@/features/projects/components/milestone-filter-bar', () => ({
  MilestoneFilterBar: () => <div>filters</div>,
}))

import { MilestoneListData } from './milestone-list-data'

const MILESTONE = {
  id: 'milestone-1',
  projectId: 'project-1',
  key: 'M1',
  name: 'Launch readiness',
  summary: null,
  status: 'open',
  ownerUserId: null,
  targetDate: null,
}

describe('MilestoneListData', () => {
  beforeEach(() => {
    mocks.context.mockResolvedValue({ orgId: 'org_1' })
    mocks.listProjects.mockResolvedValue({
      data: { data: [] },
      error: null,
    })
    mocks.listMilestones.mockResolvedValue({
      data: { data: [MILESTONE] },
      error: null,
    })
    mocks.memberLabels.mockResolvedValue({ labels: {}, error: null })
  })

  it('renders rows without repeating the route title inside the card', async () => {
    const markup = renderToStaticMarkup(
      await MilestoneListData({ filterStatus: 'active' })
    )

    expect(markup).toContain('Launch readiness')
    expect(markup).toContain('aria-label="Milestones"')
    expect(markup).not.toContain('<h2')
  })

  it('keeps the count footer', async () => {
    const markup = renderToStaticMarkup(
      await MilestoneListData({ filterStatus: 'active' })
    )

    expect(markup).toContain('1 milestones in this view')
  })

  it('hides the Target column when no row has a date', async () => {
    const markup = renderToStaticMarkup(
      await MilestoneListData({ filterStatus: 'active' })
    )

    expect(markup).not.toContain('>Target</th>')
    expect(markup).toContain('Unassigned')
  })

  it('shows the Target column when a row has a date', async () => {
    mocks.listMilestones.mockResolvedValue({
      data: { data: [{ ...MILESTONE, targetDate: '2026-12-01' }] },
      error: null,
    })
    const markup = renderToStaticMarkup(
      await MilestoneListData({ filterStatus: 'active' })
    )

    expect(markup).toContain('>Target</th>')
  })
})
