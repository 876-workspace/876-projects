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
  createSubIssues: vi.fn(),
  reorder: vi.fn(),
  refresh: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock('@/lib/client', () => ({
  issuesClient: {
    createSubIssues: mocks.createSubIssues,
    reorder: mocks.reorder,
  },
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))
vi.mock('@/components/ui/components/sonner', () => ({
  toast: { error: mocks.toastError, success: vi.fn() },
}))

const { IssueSubIssues } = await import('./issue-sub-issues.js')

function makeIssue(overrides: Partial<Issue> = {}): Issue {
  return {
    object: 'projects.issue',
    id: 'iss_parent',
    tenantId: 'ten_1',
    projectId: 'prj_1',
    projectKey: 'CONSOLE',
    number: 10,
    identifier: 'CONSOLE-10',
    title: 'Parent issue',
    description: null,
    status: 'todo',
    typeKey: 'task',
    type: null,
    state: null,
    goal: null,
    customFields: [],
    priority: 'none',
    assigneeUserId: null,
    creatorUserId: 'usr_1',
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
    position: 0,
    revision: 1,
    labels: [],
    commentCount: 0,
    subIssueCount: 3,
    startedAt: null,
    completedAt: null,
    canceledAt: null,
    createdAt: 1700000000,
    updatedAt: 1700000000,
    ...overrides,
  }
}

const children = [
  makeIssue({
    id: 'iss_child_1',
    identifier: 'CONSOLE-11',
    title: 'First child',
    state: {
      object: 'projects.workflow-state',
      id: 'wfs_todo',
      tenantId: 'ten_1',
      key: 'todo',
      name: 'To do',
      category: 'unstarted',
      color: '#64748b',
      description: null,
      isDefault: true,
      position: 0,
      archivedAt: null,
      createdAt: 1,
      updatedAt: 1,
    },
  }),
  makeIssue({
    id: 'iss_child_2',
    identifier: 'CONSOLE-12',
    title: 'Second child',
    state: {
      object: 'projects.workflow-state',
      id: 'wfs_done',
      tenantId: 'ten_1',
      key: 'done',
      name: 'Done',
      category: 'completed',
      color: '#16a34a',
      description: null,
      isDefault: false,
      position: 1,
      archivedAt: null,
      createdAt: 1,
      updatedAt: 1,
    },
  }),
  makeIssue({
    id: 'iss_child_3',
    identifier: 'CONSOLE-13',
    title: 'Third child',
  }),
]

function renderSection() {
  return render(
    <IssueSubIssues
      issue={makeIssue()}
      subIssues={children}
      goalWord="goal"
      canEdit
    />
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.createSubIssues.mockResolvedValue({ data: children, error: null })
  mocks.reorder.mockResolvedValue({
    data: { issue: makeIssue(), renumbered: false },
    error: null,
  })
})

afterEach(cleanup)

describe('IssueSubIssues', () => {
  it('creates one child from the inline composer', async () => {
    renderSection()

    fireEvent.change(screen.getByLabelText('Sub-issue title'), {
      target: { value: 'New child' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add sub-issue' }))

    await waitFor(() =>
      expect(mocks.createSubIssues).toHaveBeenCalledWith('CONSOLE-10', [
        'New child',
      ])
    )
    expect(mocks.refresh).toHaveBeenCalled()
  })

  it('previews and creates several children at once', async () => {
    renderSection()

    fireEvent.click(screen.getByRole('button', { name: 'Add several' }))
    fireEvent.change(screen.getByLabelText('Sub-issue titles, one per line'), {
      target: { value: 'First pasted\nSecond pasted\n' },
    })

    expect(screen.getByText('Preview: 2 sub-issues')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Create 2 sub-issues' }))

    await waitFor(() =>
      expect(mocks.createSubIssues).toHaveBeenCalledWith('CONSOLE-10', [
        'First pasted',
        'Second pasted',
      ])
    )
  })

  it('shows progress and can hide completed children', () => {
    renderSection()

    expect(screen.getByText('1 of 3 done')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Hide done'))
    expect(screen.queryByText('Second child')).not.toBeInTheDocument()
  })

  it('moves a child down using the keyboard-accessible buttons', async () => {
    renderSection()

    fireEvent.click(
      screen.getByRole('button', { name: 'Move CONSOLE-11 down' })
    )

    await waitFor(() =>
      expect(mocks.reorder).toHaveBeenCalledWith('CONSOLE-11', {
        afterIssueRef: 'CONSOLE-12',
        beforeIssueRef: 'CONSOLE-13',
      })
    )
    expect(mocks.refresh).toHaveBeenCalled()
  })

  it('moves a child to the top of the list', async () => {
    renderSection()

    fireEvent.click(screen.getByRole('button', { name: 'Move CONSOLE-12 up' }))

    await waitFor(() =>
      expect(mocks.reorder).toHaveBeenCalledWith('CONSOLE-12', {
        beforeIssueRef: 'CONSOLE-11',
      })
    )
  })

  it('exposes a drag handle for each child when editing is allowed', () => {
    renderSection()
    expect(
      screen.getByRole('button', { name: 'Drag CONSOLE-11' })
    ).toHaveAttribute('draggable', 'true')
  })

  it('hides the composer without edit permission', () => {
    render(
      <IssueSubIssues
        issue={makeIssue()}
        subIssues={children}
        goalWord="goal"
        canEdit={false}
      />
    )
    expect(screen.queryByLabelText('Sub-issue title')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Move CONSOLE-11 down' })
    ).not.toBeInTheDocument()
  })
})
