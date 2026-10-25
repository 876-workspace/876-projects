/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Issue } from '@876/projects/contracts'

const mocks = vi.hoisted(() => ({
  update: vi.fn(),
  archive: vi.fn(),
  refresh: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  clipboardWrite: vi.fn(),
}))

vi.mock('@/lib/client', () => ({
  issuesClient: { update: mocks.update, archive: mocks.archive },
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh, push: vi.fn() }),
}))
vi.mock('@/components/ui/components/sonner', () => ({
  toast: { error: mocks.toastError, success: mocks.toastSuccess },
}))

const { IssueActionsMenu } = await import('./issue-actions-menu.js')

const STATUSES = [
  { key: 'todo', label: 'To do' },
  { key: 'done', label: 'Done' },
]

function makeIssue(overrides: Partial<Issue> = {}): Issue {
  return {
    object: 'projects.issue',
    id: 'issue_1',
    tenantId: 'tenant_1',
    projectId: 'proj_1',
    projectKey: 'ALP',
    number: 1,
    identifier: 'ALP-1',
    title: 'Fix the auth race condition',
    description: null,
    status: 'todo',
    typeKey: 'task',
    type: null,
    state: null,
    goal: null,
    customFields: [],
    priority: 'medium',
    assigneeUserId: null,
    creatorUserId: 'user_2',
    parentIssueId: null,
    taskListId: null,
    cycleId: null,
    plannedStartDate: null,
    plannedFinishDate: null,
    plannedDurationMinutes: null,
    blocked: false,
    relationCount: 0,
    dependencyCount: 0,
    estimate: null,
    dueDate: null,
    position: 1,
    revision: 7,
    labels: [],
    commentCount: 0,
    subIssueCount: 0,
    startedAt: null,
    completedAt: null,
    canceledAt: null,
    createdAt: 1700000000,
    updatedAt: 1700000000,
    ...overrides,
  }
}

function renderMenu(overrides: Partial<Issue> = {}) {
  return render(
    <IssueActionsMenu
      issue={makeIssue(overrides)}
      issuesHref="/issues"
      statuses={STATUSES}
      currentUserId="user_1"
    />
  )
}

async function openMenu() {
  fireEvent.click(
    screen.getByRole('button', { name: 'More actions for ALP-1' })
  )
  await screen.findByRole('menuitem', { name: 'Open' })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.update.mockResolvedValue({
    data: makeIssue(),
    error: null,
  })
  mocks.archive.mockResolvedValue({
    data: makeIssue(),
    error: null,
  })
  mocks.clipboardWrite.mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: mocks.clipboardWrite },
  })
})

afterEach(cleanup)

describe('IssueActionsMenu', () => {
  it('sends the status change with the issue revision', async () => {
    renderMenu()
    await openMenu()

    fireEvent.click(screen.getByRole('menuitem', { name: 'Set status' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Done' }))

    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith('ALP-1', {
        status: 'done',
        expectedRevision: 7,
      })
    )
    expect(mocks.refresh).toHaveBeenCalled()
  })

  it('sends the priority change with the issue revision', async () => {
    renderMenu()
    await openMenu()

    fireEvent.click(screen.getByRole('menuitem', { name: 'Set priority' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'High' }))

    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith('ALP-1', {
        priority: 'high',
        expectedRevision: 7,
      })
    )
  })

  it('assigns the issue to the current user', async () => {
    renderMenu()
    await openMenu()

    fireEvent.click(screen.getByRole('menuitem', { name: 'Assign to me' }))

    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith('ALP-1', {
        assigneeUserId: 'user_1',
        expectedRevision: 7,
      })
    )
  })

  it('unassigns an issue already owned by the current user', async () => {
    renderMenu({ assigneeUserId: 'user_1' })
    await openMenu()

    fireEvent.click(screen.getByRole('menuitem', { name: 'Unassign' }))

    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith('ALP-1', {
        assigneeUserId: null,
        expectedRevision: 7,
      })
    )
  })

  it('announces a revision conflict and refreshes the view', async () => {
    mocks.update.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/issue-revision-conflict',
        message: 'This issue was updated by someone else.',
      },
    })
    renderMenu()
    await openMenu()

    fireEvent.click(screen.getByRole('menuitem', { name: 'Set priority' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Low' }))

    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith(
        'This issue changed elsewhere. Showing the latest version.'
      )
    )
    expect(mocks.refresh).toHaveBeenCalled()
  })

  it('shows the server message for other failures', async () => {
    mocks.update.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/transition-not-allowed',
        message: 'This state change is not allowed.',
      },
    })
    renderMenu()
    await openMenu()

    fireEvent.click(screen.getByRole('menuitem', { name: 'Set status' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Done' }))

    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith(
        'This state change is not allowed.'
      )
    )
  })

  it('archives through the archive endpoint and refreshes', async () => {
    renderMenu()
    await openMenu()

    fireEvent.click(screen.getByRole('menuitem', { name: 'Archive' }))

    await waitFor(() => expect(mocks.archive).toHaveBeenCalledWith('ALP-1'))
    expect(mocks.refresh).toHaveBeenCalled()
  })

  it('copies the issue identifier', async () => {
    renderMenu()
    await openMenu()

    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy ID' }))

    await waitFor(() =>
      expect(mocks.clipboardWrite).toHaveBeenCalledWith('ALP-1')
    )
    expect(mocks.toastSuccess).toHaveBeenCalledWith('ID copied')
  })
})
