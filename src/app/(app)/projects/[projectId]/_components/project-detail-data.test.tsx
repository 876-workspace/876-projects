import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}))

const mocks = vi.hoisted(() => ({
  overview: vi.fn(),
  history: vi.fn(),
  listUpdates: vi.fn(),
  listPins: vi.fn(),
  listIssues: vi.fn(),
  listClaims: vi.fn(),
  listFields: vi.fn(),
  listFollowers: vi.fn(),
  memberLabels: vi.fn(),
  nextIssues: vi.fn(),
  metrics: vi.fn(),
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    metrics: { query: mocks.metrics },
    projects: {
      overview: mocks.overview,
      progress: { history: mocks.history },
    },
    statusUpdates: { list: mocks.listUpdates },
    resourcePins: { list: mocks.listPins },
    issues: { list: mocks.listIssues },
    agentSessions: { claims: mocks.listClaims },
    projectCustomFields: { list: mocks.listFields },
    followers: { list: mocks.listFollowers },
    suggestions: { nextIssues: mocks.nextIssues },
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

vi.mock('@/features/projects/overview/project-overview', () => ({
  ProjectOverview: (props: {
    project: { name: string }
    canEdit: boolean
    drafts: unknown[]
    activeIssues: { identifier: string }[]
    nextIssues: { status: string }
    tabs?: React.ReactNode
  }) => (
    <div>
      Overview {props.project.name} edit={String(props.canEdit)} drafts=
      {props.drafts.length} active=
      {props.activeIssues.map((issue) => issue.identifier).join(',')} next=
      {props.nextIssues.status}
      {props.tabs}
    </div>
  ),
}))

vi.mock('./project-tabs.js', () => ({
  ProjectTabsData: () => <div>Project tabs</div>,
}))

vi.mock('@/features/collaboration/components/subscribe-button', () => ({
  SubscribeButton: () => <div>Subscribe</div>,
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

const OVERVIEW = {
  project: PROJECT,
  teams: [],
  labels: [],
  progress: {},
  recentActivity: [],
  totals: {
    teams: 0,
    members: 0,
    collaborators: 0,
    labels: 0,
    initiatives: 0,
    blockedIssues: 2,
  },
}

async function render(canEdit: boolean) {
  return renderToStaticMarkup(
    await ProjectDetailData({
      orgId: 'org_1',
      userId: 'user_1',
      projectId: 'project_1',
      canEdit,
      roleKeys: [],
    })
  )
}

describe('ProjectDetailData', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.overview.mockResolvedValue({ data: OVERVIEW, error: null })
    mocks.history.mockResolvedValue({ data: null, error: null })
    mocks.listUpdates.mockResolvedValue({ data: { data: [] }, error: null })
    mocks.listPins.mockResolvedValue({ data: { data: [] }, error: null })
    mocks.listIssues.mockResolvedValue({
      data: { data: ISSUES, total_count: 2, has_more: false },
      error: null,
    })
    mocks.listClaims.mockResolvedValue({ data: { claims: [] }, error: null })
    mocks.listFields.mockResolvedValue({ data: { data: [] }, error: null })
    mocks.memberLabels.mockResolvedValue({ labels: {}, error: null })
    mocks.nextIssues.mockResolvedValue({
      data: { data: [], cycles: [] },
      error: null,
    })
    mocks.metrics.mockResolvedValue({ data: { data: [] }, error: null })
  })

  it('renders the overview dashboard from the overview payload', async () => {
    const markup = await render(true)
    expect(markup).toContain('Overview Alpha')
    expect(markup).toContain('Work breakdown')
    expect(markup).toContain('ok')
    expect(mocks.nextIssues).toHaveBeenCalledWith('org_1', {
      scope: 'project',
      id: 'project_1',
    })
    expect(markup).toContain('Attachments')
    expect(markup).toContain('Project tabs')
    expect(mocks.metrics).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        scope: { type: 'project', id: 'project_1' },
        metrics: expect.arrayContaining([{ key: 'executions-running' }]),
      })
    )
  })

  it('lists only Issues with a live session or a genuine in-progress status as active work', async () => {
    const issue = (id: string, status: string, extra = {}) => ({
      ...ISSUES[0]!,
      id,
      identifier: id.toUpperCase(),
      status,
      ...extra,
    })
    mocks.listIssues.mockResolvedValue({
      data: {
        data: [
          issue('working', 'in-progress'),
          issue('claimed', 'in-review'),
          issue('waiting', 'in-review'),
          issue('queued', 'todo'),
          issue('bucket', 'in-progress', {
            creatorActorId: 'agent-sessions:standing',
          }),
        ],
        total_count: 5,
        has_more: false,
      },
      error: null,
    })
    mocks.listClaims.mockResolvedValue({
      data: { claims: [{ issueId: 'claimed' }, { issueId: 'bucket' }] },
      error: null,
    })
    expect(await render(true)).toContain('active=WORKING,CLAIMED')
  })

  it('loads agent drafts only for viewers who can edit', async () => {
    await render(false)
    expect(mocks.listUpdates).toHaveBeenCalledTimes(1)
    await render(true)
    expect(mocks.listUpdates).toHaveBeenCalledWith('org_1', 'project_1', {
      drafts: true,
    })
  })

  it('shows a notice when the overview cannot load', async () => {
    mocks.overview.mockResolvedValue({
      data: null,
      error: { code: 'projects/x', message: 'Boom' },
    })
    expect(await render(true)).toContain('Boom')
  })
})
