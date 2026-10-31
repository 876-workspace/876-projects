import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}))

const mocks = vi.hoisted(() => ({
  retrieve: vi.fn(),
  listIssues: vi.fn(),
  listFields: vi.fn(),
  listFollowers: vi.fn(),
  memberLabels: vi.fn(),
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    projects: { retrieve: mocks.retrieve },
    issues: { list: mocks.listIssues },
    projectCustomFields: { list: mocks.listFields },
    followers: { list: mocks.listFollowers },
  },
}))

vi.mock('@/features/projects/member-labels', () => ({
  loadMemberLabels: mocks.memberLabels,
}))

vi.mock('@/lib/teams/actor', () => ({
  resolveTeamActorMembershipId: vi.fn(async () => null),
}))

vi.mock('@/features/projects/components/work-breakdown-data', () => ({
  WorkBreakdownData: () => <div>Work breakdown</div>,
}))

vi.mock('@/features/projects/components/attachments-data', () => ({
  AttachmentsData: () => <div>Attachments</div>,
}))

vi.mock('./project-tabs.js', () => ({
  ProjectTabsData: () => <div>Project tabs</div>,
}))

vi.mock('@/features/collaboration/components/follow-data', () => ({
  FollowData: () => <div>Follow</div>,
}))

import { ProjectDetailData } from './project-detail-data.js'

const PROJECT = {
  id: 'project_1',
  name: 'Alpha',
  key: 'ALP',
  description: 'First project',
  status: 'active',
  health: 'on-track',
  leadUserId: 'user_1',
  leadMembershipId: null,
  priority: 'none',
  startDatePrecision: 'day',
  targetDatePrecision: 'day',
  revision: 0,
  memberCount: 3,
  customerId: null,
  startDate: null,
  targetDate: null,
  updatedAt: 1760000000,
  customFields: [],
}

const ISSUES = [
  {
    id: 'i1',
    identifier: 'ALP-1',
    title: 'Open issue',
    status: 'todo',
    priority: 'medium',
    projectKey: 'ALP',
    assigneeUserId: null,
    labels: [],
    blocked: false,
    startedAt: null,
    dueDate: null,
    updatedAt: 1760000000,
  },
  {
    id: 'i2',
    identifier: 'ALP-2',
    title: 'Done issue',
    status: 'done',
    priority: 'low',
    projectKey: 'ALP',
    assigneeUserId: null,
    labels: [],
    blocked: false,
    startedAt: null,
    dueDate: null,
    updatedAt: 1760000000,
  },
]

describe('ProjectDetailData', () => {
  beforeEach(() => {
    mocks.retrieve.mockResolvedValue({ data: PROJECT, error: null })
    mocks.listIssues.mockResolvedValue({
      data: { data: ISSUES, total_count: 2, has_more: false },
      error: null,
    })
    mocks.listFields.mockResolvedValue({ data: { data: [] }, error: null })
    mocks.listFollowers.mockResolvedValue({
      data: { data: [] },
      error: null,
    })
    mocks.memberLabels.mockResolvedValue({ labels: {}, error: null })
  })

  it('renders the header, rail facts, and work counts', async () => {
    const markup = renderToStaticMarkup(
      await ProjectDetailData({
        orgId: 'org_1',
        userId: 'user_1',
        projectId: 'project_1',
        canEdit: true,
        roleKeys: [],
      })
    )

    expect(markup).toContain('Alpha')
    expect(markup).toContain('/projects')
    expect(markup).toContain('Active')
    expect(markup).toContain('On track')
    expect(markup).toContain('1 of 2 complete')
    expect(markup).toContain('ALP-1')
    expect(markup).toContain('Work breakdown')
    expect(markup).toContain('Attachments')
    expect(markup).toContain('projects-card')
  })

  it('shows edit actions only when the viewer can edit', async () => {
    const editable = renderToStaticMarkup(
      await ProjectDetailData({
        orgId: 'org_1',
        userId: 'user_1',
        projectId: 'project_1',
        canEdit: true,
        roleKeys: [],
      })
    )
    const readonly = renderToStaticMarkup(
      await ProjectDetailData({
        orgId: 'org_1',
        userId: 'user_1',
        projectId: 'project_1',
        canEdit: false,
        roleKeys: [],
      })
    )

    expect(editable).toContain('More project actions')
    expect(readonly).not.toContain('More project actions')
  })
})
