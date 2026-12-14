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
  bulkUpdate: vi.fn(),
  listGoals: vi.fn(),
  refresh: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))
vi.mock('@/lib/client', () => ({
  issuesClient: { bulkUpdate: mocks.bulkUpdate },
  goalsClient: { listOpenForProject: mocks.listGoals },
}))
vi.mock('@/components/ui/components/sonner', () => ({
  toast: { error: mocks.toastError, success: mocks.toastSuccess },
}))

import {
  IssueSelectionProvider,
  useIssueSelection,
} from '../issue-selection.js'
import { IssueBulkActions } from './issue-bulk-actions.js'
import { inverseOperation } from './issue-bulk-mutation.js'
import { clearIssueRevisions } from './issue-property-mutation.js'

const issues = [
  {
    id: 'iss_1',
    identifier: 'PROJ-1',
    revision: 2,
    priority: 'low',
    projectId: 'prj_1',
  },
  {
    id: 'iss_2',
    identifier: 'PROJ-2',
    revision: 4,
    priority: 'medium',
    projectId: 'prj_1',
  },
] as Issue[]

function Harness() {
  const { selectAll } = useIssueSelection()
  return (
    <>
      <button
        type="button"
        onClick={() => selectAll(issues.map((issue) => issue.id))}
      >
        Select all
      </button>
      <IssueBulkActions
        issues={issues}
        statuses={[{ key: 'done', label: 'Done' }]}
        members={[]}
        labels={[]}
        projects={[{ id: 'prj_2', name: 'Other' }]}
        currentUserId="usr_1"
      />
    </>
  )
}

function setup() {
  render(
    <IssueSelectionProvider visibleIds={issues.map((issue) => issue.id)}>
      <Harness />
    </IssueSelectionProvider>
  )
  fireEvent.click(screen.getByRole('button', { name: 'Select all' }))
}

beforeEach(() => {
  vi.clearAllMocks()
  clearIssueRevisions()
  mocks.bulkUpdate.mockResolvedValue({
    data: { object: 'list', data: issues },
    error: null,
  })
})
afterEach(cleanup)

describe('IssueBulkActions', () => {
  it('only offers a project inverse when the move preserves team and associations', () => {
    const before = {
      ...issues[0],
      projectId: 'prj_1',
      teamId: 'team_1',
      goal: null,
      taskListId: null,
      cycleId: null,
    }
    const after = { ...before, projectId: 'prj_2' }
    const operation = { type: 'set-project', projectId: 'prj_2' } as const
    expect(inverseOperation(before, operation, after)).toEqual({
      type: 'set-project',
      projectId: 'prj_1',
    })
    expect(
      inverseOperation({ ...before, cycleId: 'cyc_1' }, operation, after)
    ).toBeNull()
    expect(
      inverseOperation(before, operation, { ...after, teamId: 'team_2' })
    ).toBeNull()
  })
  it('sends one request with selected revisions', async () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Priority' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'High' }))
    await waitFor(() => expect(mocks.bulkUpdate).toHaveBeenCalledTimes(1))
    expect(mocks.bulkUpdate).toHaveBeenCalledWith({
      issueIds: ['iss_1', 'iss_2'],
      operations: [{ type: 'set-priority', value: 'high' }],
      expectedRevisions: { iss_1: 2, iss_2: 4 },
    })
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1))
  })

  it('sets one Goal for the selection in a single revision-checked request', async () => {
    mocks.listGoals.mockResolvedValue({
      data: [{ id: 'goal_1', name: 'Launch' }],
      error: null,
    })
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Set goal' }))
    await screen.findByRole('option', { name: 'Launch' })
    fireEvent.change(screen.getByLabelText('Goal'), {
      target: { value: 'goal_1' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    await waitFor(() =>
      expect(mocks.bulkUpdate).toHaveBeenCalledWith({
        issueIds: ['iss_1', 'iss_2'],
        operations: [{ type: 'set-goal', goalId: 'goal_1' }],
        expectedRevisions: { iss_1: 2, iss_2: 4 },
      })
    )
  })

  it('refreshes after a revision conflict', async () => {
    mocks.bulkUpdate.mockResolvedValue({
      data: null,
      error: { code: 'projects/issue-revision-conflict', message: 'Stale.' },
    })
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Priority' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'High' }))
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1))
    expect(mocks.toastError).toHaveBeenCalledWith(
      'Some issues changed elsewhere. Showing the latest versions.'
    )
  })

  it('undoes mixed previous priorities in one revision-guarded request', async () => {
    mocks.bulkUpdate.mockResolvedValueOnce({
      data: {
        object: 'list',
        data: issues.map((issue) => ({
          ...issue,
          revision: issue.revision + 1,
        })),
      },
      error: null,
    })
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Priority' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'High' }))
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalled())
    const action = mocks.toastSuccess.mock.calls[0][1].action
    action.onClick()
    await waitFor(() => expect(mocks.bulkUpdate).toHaveBeenCalledTimes(2))
    expect(mocks.bulkUpdate.mock.calls[1][0]).toEqual({
      issueIds: ['iss_1', 'iss_2'],
      operations: [{ type: 'set-priority', value: 'low' }],
      operationsByIssue: {
        iss_1: [{ type: 'set-priority', value: 'low' }],
        iss_2: [{ type: 'set-priority', value: 'medium' }],
      },
      expectedRevisions: { iss_1: 3, iss_2: 5 },
    })
  })

  it('reports an undo conflict without retrying', async () => {
    mocks.bulkUpdate
      .mockResolvedValueOnce({
        data: {
          object: 'list',
          data: issues.map((issue) => ({
            ...issue,
            revision: issue.revision + 1,
          })),
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: { code: 'projects/issue-revision-conflict', message: 'Stale.' },
      })
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Priority' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'High' }))
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalled())
    mocks.toastSuccess.mock.calls[0][1].action.onClick()
    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith(
        'Undo failed because some issues changed elsewhere.'
      )
    )
    expect(mocks.bulkUpdate).toHaveBeenCalledTimes(2)
  })

  it('shows each validation failure from the bulk response', async () => {
    mocks.bulkUpdate.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/bulk-issue-update-invalid',
        message: 'iss_1: Invalid status; iss_2: Invalid label',
      },
    })
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Priority' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'High' }))
    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith(
        'iss_1: Invalid status; iss_2: Invalid label'
      )
    )
  })
})

describe('IssueSelectionCommands', () => {
  it('runs a selection command through the same bulk request', async () => {
    const { IssueSelectionCommands } =
      await import('./issue-selection-commands.js')
    const { CommandMenu } = await import('@/components/patterns/command-menu')
    function Menu() {
      const { selectAll } = useIssueSelection()
      return (
        <>
          <button
            type="button"
            onClick={() => selectAll(issues.map((issue) => issue.id))}
          >
            Select all
          </button>
          <IssueSelectionCommands
            issues={issues}
            projects={[]}
            statuses={[{ key: 'done', label: 'Done' }]}
          />
          <CommandMenu items={[]} onNavigate={() => {}} />
        </>
      )
    }
    render(
      <IssueSelectionProvider visibleIds={issues.map((issue) => issue.id)}>
        <Menu />
      </IssueSelectionProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Select all' }))
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    fireEvent.click(
      await screen.findByRole('option', { name: /Set status: Done/ })
    )
    await waitFor(() => expect(mocks.bulkUpdate).toHaveBeenCalledTimes(1))
    expect(mocks.bulkUpdate.mock.calls[0][0]).toMatchObject({
      issueIds: ['iss_1', 'iss_2'],
      operations: [{ type: 'set-status', value: 'done' }],
    })
  })

  it('rolls the optimistic preview back when the bulk request fails', async () => {
    const { useOptimisticIssues } = await import('../issue-optimistic.js')
    mocks.bulkUpdate.mockResolvedValue({
      data: null,
      error: { code: 'projects/bulk-issue-update-invalid', message: 'Nope' },
    })
    function Probe() {
      const rows = useOptimisticIssues(issues)
      return <p data-testid="p">{rows.map((r) => r.priority).join(',')}</p>
    }
    function Harness2() {
      const { selectAll } = useIssueSelection()
      return (
        <>
          <button
            type="button"
            onClick={() => selectAll(issues.map((issue) => issue.id))}
          >
            Select all
          </button>
          <IssueBulkActions
            issues={issues}
            statuses={[]}
            members={[]}
            labels={[]}
            projects={[]}
          />
          <Probe />
        </>
      )
    }
    render(
      <IssueSelectionProvider visibleIds={issues.map((issue) => issue.id)}>
        <Harness2 />
      </IssueSelectionProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Select all' }))
    fireEvent.click(screen.getByRole('button', { name: 'Priority' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'High' }))
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('Nope'))
    expect(screen.getByTestId('p').textContent).toBe('low,medium')
  })
})
