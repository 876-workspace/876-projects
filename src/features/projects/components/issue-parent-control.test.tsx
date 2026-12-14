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
  search: vi.fn(),
  refresh: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock('@/lib/client', () => ({
  issuesClient: { update: mocks.update, search: mocks.search },
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))
vi.mock('@/components/ui/components/sonner', () => ({
  toast: { error: mocks.toastError, success: vi.fn() },
}))

const { IssueParentControl } = await import('./issue-parent-control.js')
const { clearIssueRevisions } = await import('./issue-property-mutation.js')

function makeIssue(overrides: Partial<Issue> = {}): Issue {
  return {
    object: 'projects.issue',
    id: 'iss_parent_old',
    tenantId: 'ten_1',
    projectId: 'prj_1',
    projectKey: 'CONSOLE',
    number: 5,
    identifier: 'CONSOLE-5',
    title: 'Old parent',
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
    subIssueCount: 0,
    startedAt: null,
    completedAt: null,
    canceledAt: null,
    createdAt: 1700000000,
    updatedAt: 1700000000,
    ...overrides,
  }
}

const parent = makeIssue()

function renderControl(
  overrides: { parentIssue?: Issue | null; canEdit?: boolean } = {}
) {
  return render(
    <IssueParentControl
      issueRef="CONSOLE-10"
      issueId="iss_10"
      projectId="prj_1"
      revision={4}
      canEdit={overrides.canEdit ?? true}
      parentIssue={overrides.parentIssue ?? null}
    />
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  clearIssueRevisions()
  mocks.update.mockResolvedValue({
    data: { object: 'projects.issue', id: 'iss_10', revision: 5 },
    error: null,
  })
  mocks.search.mockResolvedValue({
    data: {
      results: [
        {
          id: 'iss_candidate',
          identifier: 'CONSOLE-77',
          title: 'Candidate parent',
          stateCategory: 'todo',
          stateName: 'To do',
          projectKey: 'CONSOLE',
        },
      ],
      hasMore: false,
      nextCursor: null,
    },
    error: null,
  })
})

afterEach(cleanup)

describe('IssueParentControl', () => {
  it('sets a parent with the current revision', async () => {
    renderControl()

    fireEvent.click(screen.getByRole('button', { name: 'Set parent' }))
    fireEvent.change(
      screen.getByRole('combobox', { name: 'Search for a parent issue' }),
      { target: { value: 'CONSOLE-77' } }
    )
    fireEvent.click(
      await screen.findByRole('option', {
        name: /CONSOLE-77.*Candidate parent/,
      })
    )

    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith('CONSOLE-10', {
        parentIssueId: 'iss_candidate',
        expectedRevision: 4,
      })
    )
    expect(mocks.refresh).toHaveBeenCalled()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Set parent' })).toHaveFocus()
    )
  })

  it('returns focus to the parent button after cancelling the picker', () => {
    renderControl()
    fireEvent.click(screen.getByRole('button', { name: 'Set parent' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Set parent' })).toHaveFocus()
  })

  it('removes the current parent', async () => {
    renderControl({ parentIssue: parent })

    fireEvent.click(screen.getByRole('button', { name: 'Remove parent' }))

    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith('CONSOLE-10', {
        parentIssueId: null,
        expectedRevision: 4,
      })
    )
    expect(screen.getByRole('link', { name: 'CONSOLE-5' })).toHaveAttribute(
      'href',
      '/issues/CONSOLE-5'
    )
  })

  it('renders the parent link read-only without edit controls', () => {
    renderControl({ parentIssue: parent, canEdit: false })

    expect(screen.getByRole('link', { name: 'CONSOLE-5' })).toHaveAttribute(
      'href',
      '/issues/CONSOLE-5'
    )
    expect(
      screen.queryByRole('button', { name: 'Remove parent' })
    ).not.toBeInTheDocument()
  })
})
