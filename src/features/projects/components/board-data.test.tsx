import type { Issue } from '@876/projects/contracts'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  listIssues: vi.fn(),
  listStates: vi.fn(),
  listProjects: vi.fn(),
  loadMembers: vi.fn(),
  update: vi.fn(),
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    issues: { list: mocks.listIssues },
    workflowStates: { list: mocks.listStates },
    projects: { list: mocks.listProjects },
  },
}))
vi.mock('@/features/projects/member-labels', () => ({
  loadMemberLabels: mocks.loadMembers,
}))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireProjectsContext: vi.fn(async () => ({ orgId: 'org_1' })),
}))
vi.mock('@/lib/client', () => ({
  issuesClient: { update: mocks.update },
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}))

const { BoardData } = await import('./board-data.js')

function issue(overrides: Partial<Issue> = {}): Issue {
  return {
    object: 'projects.issue',
    id: 'iss_1',
    tenantId: 'tnt_1',
    projectId: 'prj_1',
    projectKey: 'PROJ',
    number: 1,
    identifier: 'PROJ-1',
    title: 'Ship the release',
    description: null,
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

beforeEach(() => {
  vi.clearAllMocks()
  mocks.listIssues.mockResolvedValue({
    data: { data: [issue()], has_more: false },
    error: null,
  })
  mocks.listStates.mockResolvedValue({
    data: {
      data: [
        { key: 'todo', name: 'To do' },
        { key: 'done', name: 'Done' },
      ],
    },
    error: null,
  })
  mocks.loadMembers.mockResolvedValue({ labels: {}, error: null })
  mocks.listProjects.mockResolvedValue({ data: { data: [] }, error: null })
})

describe('BoardData', () => {
  it('requests issues within the list limit the API accepts', async () => {
    render(await BoardData({ query: {}, groupBy: 'status' }))

    expect(mocks.listIssues).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({ limit: 100 })
    )
  })

  it('renders one column per workflow state', async () => {
    render(await BoardData({ query: {}, groupBy: 'status' }))

    expect(screen.getAllByText('To do').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Done').length).toBeGreaterThan(0)
    // Desktop columns and the stacked mobile groups both render; CSS
    // shows one tree per viewport.
    expect(screen.getAllByText('Ship the release').length).toBeGreaterThan(0)
  })

  it('exposes card actions in non-status groupings', async () => {
    render(await BoardData({ query: {}, groupBy: 'priority' }))

    expect(
      screen.getAllByRole('button', { name: /actions for PROJ-1/i }).length
    ).toBeGreaterThan(0)
  })
})
