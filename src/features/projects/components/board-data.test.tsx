import type { Issue } from '@876/projects/contracts'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  listIssues: vi.fn(),
  listStates: vi.fn(),
  listProjects: vi.fn(),
  listLabels: vi.fn(),
  loadMembers: vi.fn(),
  update: vi.fn(),
  claims: vi.fn(),
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    issues: { list: mocks.listIssues },
    workflowStates: { list: mocks.listStates },
    projects: { list: mocks.listProjects },
    labels: { list: mocks.listLabels },
    agentSessions: { claims: mocks.claims },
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
  mocks.listLabels.mockResolvedValue({ data: { data: [] }, error: null })
  mocks.claims.mockResolvedValue({ data: { claims: [] }, error: null })
})

describe('BoardData', () => {
  it('requests issues within the list limit the API accepts', async () => {
    render(await BoardData({ query: {}, groupBy: 'status' }))

    expect(mocks.listIssues).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({ limit: 100 })
    )
  })

  it('shows who holds a claim on a card, and still renders when claims cannot be read', async () => {
    mocks.claims.mockResolvedValue({
      data: {
        claims: [
          {
            issueId: 'iss_1',
            issueIdentifier: 'PROJ-1',
            harness: 'claude',
            accountLabel: 'account-2',
            startedAt: Math.floor(Date.now() / 1000) - 600,
            joined: false,
          },
        ],
      },
      error: null,
    })
    const { unmount } = render(await BoardData({ query: {}, groupBy: 'status' }))
    expect(
      screen.getAllByTestId('board-claim')[0]
    ).toHaveTextContent('Claimed by claude (account-2) · 10m')
    unmount()
    mocks.claims.mockResolvedValue({ data: null, error: { message: 'down' } })
    render(await BoardData({ query: {}, groupBy: 'status' }))
    expect(screen.queryByTestId('board-claim')).toBeNull()
    expect(screen.getAllByText('Ship the release').length).toBeGreaterThan(0)
  })

  it('renders one column per workflow state', async () => {
    render(await BoardData({ query: {}, groupBy: 'status' }))

    expect(screen.getAllByText('To do').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Done').length).toBeGreaterThan(0)
    // Desktop columns and the stacked mobile groups both render; CSS
    // shows one tree per viewport.
    expect(screen.getAllByText('Ship the release').length).toBeGreaterThan(0)
  })

  it('keeps the same workflow columns in every assignee swimlane and uses one board selection', async () => {
    const first = issue({ id: 'iss_1', assigneeUserId: 'usr_ana', title: 'Ana work' })
    const second = issue({ id: 'iss_2', identifier: 'PROJ-2', assigneeUserId: null, status: 'done', title: 'Unassigned work' })
    mocks.listIssues.mockResolvedValue({ data: { data: [first, second] }, error: null })
    mocks.loadMembers.mockResolvedValue({ labels: { usr_ana: 'Ana Brown' }, error: null })
    render(await BoardData({ query: {}, groupBy: 'assignee' }))

    const ana = screen.getByRole('region', { name: 'Ana Brown' })
    const unassigned = screen.getByRole('region', { name: 'Unassigned' })
    function stateColumn(lane: HTMLElement, key: string) {
      const element = lane.querySelector(`[data-slot="board-drag-column"][data-state="${key}"]`)
      if (!(element instanceof HTMLElement)) throw new Error(`No workflow column: ${key}`)
      return within(element)
    }
    expect(stateColumn(ana, 'todo').getByText('Ana work')).toBeTruthy()
    expect(stateColumn(ana, 'done').queryByText('Unassigned work')).toBeNull()
    expect(stateColumn(unassigned, 'done').getByText('Unassigned work')).toBeTruthy()
    expect(stateColumn(unassigned, 'todo').queryByText('Ana work')).toBeNull()
    expect(screen.getAllByRole('checkbox', { name: 'Select all visible issues' })).toHaveLength(1)
  })

  it('moves an issue between states within its lane without transferring its assignee', async () => {
    const first = issue({ id: 'iss_1', assigneeUserId: 'usr_ana' })
    const second = issue({ id: 'iss_2', identifier: 'PROJ-2', assigneeUserId: null, status: 'done' })
    mocks.listIssues.mockResolvedValue({ data: { data: [first, second] }, error: null })
    mocks.loadMembers.mockResolvedValue({ labels: { usr_ana: 'Ana Brown' }, error: null })
    mocks.update.mockResolvedValue({ data: { ...first, status: 'done', revision: 1 }, error: null })
    render(await BoardData({ query: {}, groupBy: 'assignee' }))
    const target = (lane: string) =>
      screen.getByRole('region', { name: lane }).querySelector('[data-state="done"]')!
    const payload = { dataTransfer: { getData: () => first.id } }

    fireEvent.drop(target('Unassigned'), payload)
    expect(mocks.update).not.toHaveBeenCalled()
    fireEvent.drop(target('Ana Brown'), payload)
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith(
      first.identifier,
      {
        status: 'done',
        expectedRevision: first.revision,
        dependencyOrder: 'ask',
      }
    ))
  })

  it('exposes card actions in non-status groupings', async () => {
    render(await BoardData({ query: {}, groupBy: 'priority' }))

    expect(
      screen.getAllByRole('button', { name: /actions for PROJ-1/i }).length
    ).toBeGreaterThan(0)
  })

  it.each(['status', 'priority'] as const)(
    'selects a card and exposes bulk actions in the %s board',
    async (groupBy) => {
      const user = userEvent.setup()
      render(await BoardData({ query: {}, groupBy }))
      const checkbox = screen.getAllByRole('checkbox', {
        name: 'Select PROJ-1',
      })[0]!
      checkbox.focus()
      await user.keyboard(' ')
      expect(checkbox).toBeChecked()
      expect(
        screen.getByRole('toolbar', { name: 'Selected issue actions' })
      ).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Clear' }))
      expect(checkbox).not.toBeChecked()
      await user.click(
        screen.getByRole('checkbox', { name: 'Select all visible issues' })
      )
      expect(checkbox).toBeChecked()
    }
  )

  it('opens card property actions from the keyboard', async () => {
    const user = userEvent.setup()
    render(await BoardData({ query: {}, groupBy: 'status' }))
    const trigger = screen.getAllByRole('button', {
      name: 'More actions for PROJ-1',
    })[0]!
    trigger.focus()
    await user.keyboard('{Enter}')
    expect(
      await screen.findByRole('menuitem', { name: 'Set priority' })
    ).toBeInTheDocument()
  })

  it('selects the visible range when a second card is shift-clicked', async () => {
    mocks.listIssues.mockResolvedValue({
      data: {
        data: [
          issue(),
          issue({ id: 'iss_2', identifier: 'PROJ-2', number: 2 }),
        ],
        has_more: false,
      },
      error: null,
    })
    const user = userEvent.setup()
    render(await BoardData({ query: {}, groupBy: 'status' }))
    const first = screen.getAllByRole('checkbox', { name: 'Select PROJ-1' })[0]!
    const second = screen.getAllByRole('checkbox', {
      name: 'Select PROJ-2',
    })[0]!
    await user.click(first)
    await user.keyboard('{Shift>}')
    await user.click(second)
    await user.keyboard('{/Shift}')
    expect(first).toBeChecked()
    expect(second).toBeChecked()
    expect(screen.getByText('2 selected')).toBeInTheDocument()
  })
})
