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
const { clearIssueRevisions } = await import('./issue-property-mutation.js')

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
    percentComplete: null,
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
  clearIssueRevisions()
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
  it('supports the undo shortcut outside text fields', async () => {
    mocks.update.mockResolvedValueOnce({
      data: makeIssue({ revision: 8 }),
      error: null,
    })
    renderMenu()
    await openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Set priority' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'High' }))
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalled())
    const input = document.createElement('input')
    document.body.append(input)
    fireEvent.keyDown(input, { key: 'z', ctrlKey: true })
    expect(mocks.update).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true })
    await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(2))
    input.remove()
  })

  it('undoes a priority change using the revision returned by the update', async () => {
    mocks.update.mockResolvedValueOnce({
      data: makeIssue({ priority: 'high', revision: 8 }),
      error: null,
    })
    renderMenu()
    await openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Set priority' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'High' }))
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalled())
    const options = mocks.toastSuccess.mock.calls.at(-1)?.[1]
    options.action.onClick()
    await waitFor(() =>
      expect(mocks.update).toHaveBeenLastCalledWith('ALP-1', {
        priority: 'medium',
        expectedRevision: 8,
      })
    )
  })

  it('reports an undo conflict without retrying the inverse', async () => {
    mocks.update
      .mockResolvedValueOnce({ data: makeIssue({ revision: 8 }), error: null })
      .mockResolvedValueOnce({
        data: null,
        error: {
          code: 'projects/issue-revision-conflict',
          message: 'Conflict',
        },
      })
    renderMenu()
    await openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Set priority' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'High' }))
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalled())
    mocks.toastSuccess.mock.calls.at(-1)?.[1].action.onClick()
    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith(
        'Undo failed because this issue changed elsewhere.'
      )
    )
    expect(mocks.update).toHaveBeenCalledTimes(2)
  })

  it('sends the status change with the issue revision', async () => {
    renderMenu()
    await openMenu()

    fireEvent.click(screen.getByRole('menuitem', { name: 'Set status' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Done' }))

    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith('ALP-1', {
        status: 'done',
        expectedRevision: 7,
        dependencyOrder: 'ask',
      })
    )
    expect(mocks.refresh).toHaveBeenCalled()
    await waitFor(() =>
      expect(
        document.getElementById('issue-action-announcements')
      ).toHaveTextContent('Issue updated')
    )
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
    await waitFor(() =>
      expect(
        document.getElementById('issue-failure-announcements')
      ).toHaveTextContent(
        'This issue changed elsewhere. Showing the latest version.'
      )
    )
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
