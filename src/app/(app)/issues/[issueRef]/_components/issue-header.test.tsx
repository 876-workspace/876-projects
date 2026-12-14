/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import type { Issue } from '@876/projects/contracts'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  update: vi.fn(),
  refresh: vi.fn(),
}))

vi.mock('@/lib/client', () => ({
  issuesClient: { update: mocks.update },
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))

const { IssueHeader } = await import('./issue-header.js')

function makeIssue(overrides: Partial<Issue> = {}): Issue {
  return {
    object: 'projects.issue',
    id: 'iss_34',
    tenantId: 'tnt_1',
    projectId: 'prj_1',
    projectKey: 'PROJ',
    number: 34,
    identifier: 'PROJ-34',
    title: 'Edit issue properties right on the issue page',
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
    revision: 7,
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
  mocks.update.mockResolvedValue({
    data: { object: 'projects.issue', id: 'iss_34' },
    error: null,
  })
})

afterEach(cleanup)

describe('IssueHeader title editing', () => {
  it('keeps a plain heading when the viewer cannot edit', () => {
    render(<IssueHeader issue={makeIssue()} />)

    expect(
      screen.getByRole('heading', {
        name: 'Edit issue properties right on the issue page',
      })
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Edit title' })
    ).not.toBeInTheDocument()
  })

  it('saves a new title on Enter with the current revision', async () => {
    render(<IssueHeader issue={makeIssue()} canEdit />)

    fireEvent.click(screen.getByRole('button', { name: 'Edit title' }))
    const input = screen.getByLabelText('Issue title')
    fireEvent.change(input, {
      target: { value: '  Inline issue properties  ' },
    })
    fireEvent.keyDown(input, { key: 'Enter' })

    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith('PROJ-34', {
        title: 'Inline issue properties',
        expectedRevision: 7,
      })
    )
    expect(mocks.update).toHaveBeenCalledTimes(1)
    expect(mocks.refresh).toHaveBeenCalledTimes(1)
  })

  it('cancels the edit on Escape without saving', () => {
    render(<IssueHeader issue={makeIssue()} canEdit />)

    fireEvent.click(screen.getByRole('button', { name: 'Edit title' }))
    const input = screen.getByLabelText('Issue title')
    fireEvent.change(input, { target: { value: 'Discarded title' } })
    fireEvent.keyDown(input, { key: 'Escape' })

    expect(mocks.update).not.toHaveBeenCalled()
    expect(screen.queryByLabelText('Issue title')).not.toBeInTheDocument()
    expect(
      screen.getByRole('heading', {
        name: 'Edit issue properties right on the issue page',
      })
    ).toBeInTheDocument()
  })

  it('rejects an empty title without saving', () => {
    render(<IssueHeader issue={makeIssue()} canEdit />)

    fireEvent.click(screen.getByRole('button', { name: 'Edit title' }))
    const input = screen.getByLabelText('Issue title')
    fireEvent.change(input, { target: { value: '   ' } })
    fireEvent.keyDown(input, { key: 'Enter' })

    expect(mocks.update).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a title.')
    expect(screen.getByLabelText('Issue title')).toBeInTheDocument()
  })
})
