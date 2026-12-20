/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import type { Issue } from '@876/projects/contracts'
import { Sheet } from '@/components/ui/components/sheet'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  retrieve: vi.fn(),
  traces: vi.fn(),
  listIssues: vi.fn(),
  listEvents: vi.fn(),
  listFields: vi.fn(),
  listTypes: vi.fn(),
  memberLabels: vi.fn(),
  listStates: vi.fn(),
  linksData: vi.fn(),
  listFollowers: vi.fn(),
  listComments: vi.fn(),
  getIssueVisibility: vi.fn(),
  documentsData: vi.fn(),
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    issues: {
      retrieve: mocks.retrieve,
      traces: mocks.traces,
      list: mocks.listIssues,
      events: { list: mocks.listEvents },
    },
    comments: { list: mocks.listComments },
    customFields: { list: mocks.listFields },
    workItemTypes: { list: mocks.listTypes },
    workflowStates: { list: mocks.listStates },
    followers: { list: mocks.listFollowers },
  },
}))
vi.mock('@/features/projects/member-labels', () => ({
  loadMemberLabels: mocks.memberLabels,
}))
vi.mock('@/lib/visibility', () => ({
  getIssueVisibility: mocks.getIssueVisibility,
}))
vi.mock('@/features/projects/components/issue-links-data', () => ({
  IssueLinksData: (props: Record<string, unknown>) => {
    mocks.linksData(props)
    return <div>Links panel</div>
  },
}))
vi.mock(
  '@/features/projects/components/issue-acceptance-criteria-data',
  () => ({
    IssueAcceptanceCriteriaData: () => <div>Acceptance criteria panel</div>,
  })
)
vi.mock('@/features/projects/components/issue-development-links-data', () => ({
  IssueDevelopmentLinksData: () => null,
}))
vi.mock('@/features/projects/components/external-tracking-data', () => ({
  ExternalTrackingData: () => <span>Not linked</span>,
}))
vi.mock('@/features/projects/components/reminders-data', () => ({
  RemindersData: () => null,
}))
vi.mock('@/features/projects/components/issue-remind-me-data', () => ({
  IssueRemindMeData: () => null,
}))
vi.mock('@/features/projects/components/issue-comments-loader', () => ({
  IssueCommentsLoader: () => <div>Comment thread</div>,
}))
vi.mock('@/features/projects/components/attachments-data', () => ({
  AttachmentsData: () => <div>Attachments panel</div>,
}))
vi.mock('@/features/delivery/components/linked-documents-data', () => ({
  LinkedDocumentsData: (props: Record<string, unknown>) => {
    mocks.documentsData(props)
    return <div>Linked documents</div>
  },
}))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('notFound')
  },
  redirect: (href: string) => {
    throw new Error(`redirect:${href}`)
  },
  usePathname: () => '/issues/CONSOLE-2',
  useRouter: () => ({ refresh: vi.fn() }),
}))

import { IssueDetailData } from './issue-detail-data.js'

function makeIssue(overrides: Partial<Issue> = {}): Issue {
  return {
    object: 'projects.issue',
    id: 'iss_2',
    tenantId: 'tnt_1',
    projectId: 'prj_1',
    projectKey: 'CONSOLE',
    number: 2,
    identifier: 'CONSOLE-2',
    title: 'Verify the release',
    description: 'Check the production build.',
    status: 'todo',
    typeKey: 'task',
    type: null,
    state: null,
    goal: null,
    taskListId: null,
    cycleId: null,
    customFields: [],
    priority: 'none',
    assigneeUserId: null,
    creatorUserId: null,
    parentIssueId: null,
    estimate: null,
    dueDate: null,
    plannedStartDate: null,
    plannedFinishDate: null,
    plannedDurationMinutes: null,
    percentComplete: null,
    blocked: false,
    relationCount: 0,
    dependencyCount: 0,
    position: 0,
    revision: 0,
    labels: [],
    commentCount: 0,
    subIssueCount: 0,
    startedAt: null,
    completedAt: null,
    canceledAt: null,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  }
}

async function renderDetail(
  issue: Issue,
  section:
    'overview' | 'delivery' | 'discussion' | 'activity' | 'files' = 'overview',
  canViewDocs = false
) {
  mocks.retrieve.mockResolvedValue({ data: issue, error: null })
  return render(
    <Sheet>
      {await IssueDetailData({
        orgId: 'org_1',
        userId: 'usr_1',
        canEdit: true,
        canToggleVisibility: false,
        canViewDelivery: false,
        canViewDocs,
        issueRef: 'CONSOLE-2',
        section,
      })}
    </Sheet>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.listIssues.mockResolvedValue({ data: { data: [] }, error: null })
  mocks.listEvents.mockResolvedValue({ data: { data: [] }, error: null })
  mocks.listFields.mockResolvedValue({ data: { data: [] }, error: null })
  mocks.listTypes.mockResolvedValue({ data: { data: [] }, error: null })
  mocks.memberLabels.mockResolvedValue({ labels: {} })
  mocks.listStates.mockResolvedValue({ data: { data: [] }, error: null })
  mocks.listFollowers.mockResolvedValue({ data: { data: [] }, error: null })
  mocks.listComments.mockResolvedValue({ data: { data: [] }, error: null })
  mocks.getIssueVisibility.mockResolvedValue(null)
  mocks.traces.mockResolvedValue({
    data: {
      object: 'projects.issue-traces',
      entityLinks: [],
      planLinks: [],
      runs: [],
      criteriaCount: 0,
      docLinks: [],
    },
    error: null,
  })
})

describe('IssueDetailData', () => {
  it('loads work item types for the details rail', async () => {
    await renderDetail(makeIssue())
    expect(mocks.listTypes).toHaveBeenCalledWith('org_1')
  })

  it('loads workflow states for the Issue Team', async () => {
    await renderDetail(makeIssue({ teamId: 'team_1' }))
    expect(mocks.listStates).toHaveBeenCalledWith('org_1', { teamId: 'team_1' })
  })

  it('shows Issue-linked documentation only with Projects read access', async () => {
    const restricted = await renderDetail(makeIssue())
    expect(mocks.documentsData).not.toHaveBeenCalled()
    restricted.unmount()
    await renderDetail(makeIssue(), 'overview', true)
    expect(screen.getByText('Linked documents')).toBeInTheDocument()
    expect(mocks.documentsData).toHaveBeenCalledWith({
      orgId: 'org_1',
      projectId: 'prj_1',
      issueId: 'iss_2',
    })
  })
  it('does not expose the creator ID when the member cannot be resolved', async () => {
    await renderDetail(makeIssue({ creatorUserId: 'usr_missing_creator' }))

    expect(screen.getByText('Former member')).toBeInTheDocument()
    expect(screen.queryByText('usr_missing_creator')).not.toBeInTheDocument()
  })

  it('renders the directory label for a known creator', async () => {
    mocks.memberLabels.mockResolvedValue({ labels: { usr_creator: 'Ada L' } })
    await renderDetail(makeIssue({ creatorUserId: 'usr_creator' }))

    expect(screen.getByText('Ada L')).toBeInTheDocument()
  })

  it('does not render a redundant blocked status badge', async () => {
    await renderDetail(makeIssue({ blocked: true }))
    expect(screen.queryByText('Blocked')).not.toBeInTheDocument()
  })

  it('mounts the relationships and dependencies panel for the work item', async () => {
    await renderDetail(makeIssue())

    expect(screen.getByText('Links panel')).toBeInTheDocument()
    expect(mocks.linksData).toHaveBeenCalledWith({
      orgId: 'org_1',
      issueRef: 'CONSOLE-2',
      canEdit: true,
    })
  })

  it('shows the comment thread on Overview and retains the Discussion route', async () => {
    const overview = await renderDetail(makeIssue({ commentCount: 3 }))

    expect(screen.getByText('Links panel')).toBeInTheDocument()
    expect(screen.getByText('Comment thread')).toBeInTheDocument()
    overview.unmount()

    await renderDetail(makeIssue({ commentCount: 3 }), 'discussion')
    expect(screen.getByText('Comment thread')).toBeInTheDocument()
  })
})
