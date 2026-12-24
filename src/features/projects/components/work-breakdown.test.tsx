/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import type {
  Goal,
  TaskList,
  WorkBreakdown as WorkBreakdownModel,
  WorkBreakdownIssue,
} from '@876/projects/contracts'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  archive: vi.fn(),
  restore: vi.fn(),
  reorder: vi.fn(),
  refresh: vi.fn(),
}))

vi.mock('@/lib/client', () => ({
  taskListsClient: {
    archive: mocks.archive,
    restore: mocks.restore,
    reorder: mocks.reorder,
  },
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))

import { WorkBreakdown } from './work-breakdown.js'

const goal: Goal = {
  object: 'projects.goal',
  id: 'ms_1',
  tenantId: 'tenant_1',
  projectId: 'prj_1',
  parentGoalId: null,
  key: 'M1',
  name: 'Release one',
  description: null,
  status: 'open',
  startDate: null,
  targetDate: null,
  completedAt: null,
  position: 0,
  createdAt: 1,
  updatedAt: 1,
}

function makeTaskList(overrides: Partial<TaskList> & { id: string }): TaskList {
  return {
    object: 'task-list',
    tenantId: 'tenant_1',
    projectId: 'prj_1',
    goalId: null,
    name: 'Backend groundwork',
    description: null,
    ownerUserId: null,
    startDate: null,
    targetDate: null,
    position: 0,
    archivedAt: null,
    progress: { total: 0, completed: 0 },
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  }
}

function makeIssue(
  overrides: Partial<WorkBreakdownIssue> & { id: string; identifier: string }
): WorkBreakdownIssue {
  return {
    title: 'Wire the API',
    status: 'todo',
    taskListId: null,
    goalId: null,
    parentIssueId: null,
    subIssueCount: 0,
    ...overrides,
  }
}

const taskList = makeTaskList({
  id: 'tl_1',
  name: 'Backend groundwork',
  goalId: 'ms_1',
  ownerUserId: 'usr_ana',
  progress: { total: 3, completed: 1 },
})

const secondTaskList = makeTaskList({
  id: 'tl_2',
  name: 'Client groundwork',
  goalId: 'ms_1',
  progress: { total: 2, completed: 2 },
})

const ungoaldTaskList = makeTaskList({
  id: 'tl_3',
  name: 'Operations',
  progress: { total: 1, completed: 0 },
})

const breakdown: WorkBreakdownModel = {
  object: 'work-breakdown',
  projectId: 'prj_1',
  goals: [
    {
      goal,
      taskLists: [
        {
          taskList,
          issues: [
            makeIssue({
              id: 'iss_9',
              identifier: 'CONSOLE-9',
              title: 'Wire the API',
              taskListId: taskList.id,
              goalId: goal.id,
            }),
          ],
        },
        { taskList: secondTaskList, issues: [] },
      ],
      unlistedIssues: [
        makeIssue({
          id: 'iss_8',
          identifier: 'CONSOLE-8',
          title: 'Goal-level item',
          goalId: goal.id,
        }),
      ],
    },
  ],
  ungroupedTaskLists: [{ taskList: ungoaldTaskList, issues: [] }],
  unlistedIssues: [
    makeIssue({ id: 'iss_10', identifier: 'CONSOLE-10', title: 'Loose item' }),
  ],
}

const ownerLabels = { usr_ana: 'Ana Brown' }

function renderBreakdown(canEdit = true) {
  return render(
    <WorkBreakdown
      breakdown={breakdown}
      ownerLabels={ownerLabels}
      canEdit={canEdit}
    />
  )
}

function taskListRow(name: string) {
  const row = within(screen.getByTestId('desktop-work-breakdown'))
    .getByText(name)
    .closest('li')
  if (!row) throw new Error(`No rendered row for ${name}`)
  return within(row)
}

function desktopBreakdown() {
  return within(screen.getByTestId('desktop-work-breakdown'))
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.archive.mockResolvedValue({ data: taskList, error: null })
  mocks.restore.mockResolvedValue({ data: taskList, error: null })
  mocks.reorder.mockResolvedValue({
    data: { object: 'list', data: [] },
    error: null,
  })
})

describe('WorkBreakdown', () => {

  it('keeps task lists without a goal in their own group', () => {
    const { container } = renderBreakdown()

    expect(desktopBreakdown().getByText('No goal')).toBeInTheDocument()
    expect(desktopBreakdown().getByText('Operations')).toBeInTheDocument()
    expect(container.querySelector('[data-slot="card"]')).not.toBeNull()
  })

  it('archives a task list through the client and refreshes', async () => {
    renderBreakdown()

    fireEvent.click(
      taskListRow('Backend groundwork').getByRole('button', { name: 'Archive' })
    )

    await waitFor(() => expect(mocks.archive).toHaveBeenCalledWith('tl_1'))
    expect(mocks.refresh).toHaveBeenCalled()
  })

  it('offers restore for an archived task list', async () => {
    const archivedList = { ...taskList, archivedAt: 1700000000 }
    render(
      <WorkBreakdown
        breakdown={{
          ...breakdown,
          goals: [
            {
              goal,
              taskLists: [{ taskList: archivedList, issues: [] }],
              unlistedIssues: [],
            },
          ],
        }}
        ownerLabels={ownerLabels}
        canEdit
      />
    )

    expect(desktopBreakdown().getByText('Archived')).toBeInTheDocument()
    fireEvent.click(desktopBreakdown().getByRole('button', { name: 'Restore' }))

    await waitFor(() => expect(mocks.restore).toHaveBeenCalledWith('tl_1'))
  })

  it('reorders task lists within their group through the client', async () => {
    renderBreakdown()

    fireEvent.click(
      desktopBreakdown().getByRole('button', {
        name: 'Move Backend groundwork down',
      })
    )

    await waitFor(() =>
      expect(mocks.reorder).toHaveBeenCalledWith('prj_1', ['tl_2', 'tl_1'])
    )
  })

  it('hides the mutating actions from a viewer without edit access', () => {
    renderBreakdown(false)

    expect(
      desktopBreakdown().queryByRole('button', { name: 'Archive' })
    ).not.toBeInTheDocument()
    expect(
      desktopBreakdown().queryByRole('button', { name: 'Restore' })
    ).not.toBeInTheDocument()
    expect(
      desktopBreakdown().queryByRole('button', {
        name: 'Move Backend groundwork up',
      })
    ).not.toBeInTheDocument()
    expect(
      desktopBreakdown().queryByRole('link', { name: 'Edit' })
    ).not.toBeInTheDocument()
  })
})
