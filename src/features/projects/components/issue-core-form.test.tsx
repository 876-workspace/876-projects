import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  Issue,
  IssueTemplate,
  Project,
  WorkflowState,
} from '@876/projects/contracts'
const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  offerUndo: vi.fn(),
}))
vi.mock('./issue-property-mutation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./issue-property-mutation')>()),
  currentIssueRevision: (_id: string, revision: number) => revision,
  recordIssueRevision: vi.fn(),
  offerPropertyUndo: mocks.offerUndo,
}))
vi.mock('@/lib/client', () => ({ issuesClient: mocks }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}))
vi.mock('@/components/ui/components/markdown-editor', () => ({
  MarkdownEditor: ({
    id,
    value,
    onValueChange,
  }: {
    id: string
    value: string
    onValueChange: (s: string) => void
  }) => (
    <textarea
      id={id}
      value={value}
      onChange={(e) => onValueChange(e.target.value)}
    />
  ),
}))
import { IssueCoreForm } from './issue-core-form.js'
const state = {
  id: 'wfs_todo',
  key: 'todo',
  name: 'Todo',
  isDefault: true,
} as WorkflowState
const project = { id: 'prj_1', name: 'Shop' } as Project
const props = {
  projects: [project],
  workflowStates: [state],
  members: [{ userId: 'user_1', label: 'Alex' }],
}
beforeEach(() => {
  vi.clearAllMocks()
  mocks.create.mockResolvedValue({
    data: { identifier: 'ISS-142' },
    error: null,
  })
  mocks.update.mockResolvedValue({
    data: { identifier: 'ISS-142' },
    error: null,
  })
})
describe('Issue foundation creation', () => {
  it.each([false, true])(
    'offers project move undo only when associations are preserved (lossy: %s)',
    async (lossy) => {
      const issue = {
        id: 'i1',
        identifier: 'ISS-142',
        revision: 3,
        title: 'Issue',
        description: null,
        projectId: null,
        status: 'todo',
        priority: 'none',
        assigneeUserId: null,
        dueDate: null,
        teamId: 'team',
        goal: lossy ? { id: 'goal' } : null,
        taskListId: null,
        cycleId: null,
      } as unknown as Issue
      mocks.update.mockResolvedValue({
        data: { ...issue, projectId: 'prj_1', goal: null, revision: 4 },
        error: null,
      })
      render(<IssueCoreForm {...props} issue={issue} />)
      fireEvent.change(screen.getByLabelText('Project'), {
        target: { value: 'prj_1' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Save issue' }))
      await waitFor(() => expect(mocks.push).toHaveBeenCalled())
      expect(mocks.update).toHaveBeenCalledWith(
        'ISS-142',
        expect.objectContaining({ expectedRevision: 3 })
      )
      if (lossy) expect(mocks.offerUndo).not.toHaveBeenCalled()
      else
        expect(mocks.offerUndo).toHaveBeenCalledWith(
          'ISS-142',
          4,
          { projectId: null },
          expect.any(Function)
        )
    }
  )
  it('creates a workspace Issue with core defaults and navigates to the returned permanent identifier', async () => {
    render(<IssueCoreForm {...props} />)
    expect(screen.getByLabelText('Project')).toHaveValue('')
    expect(screen.getByLabelText('Status')).toHaveValue('todo')
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: '  Reconnect presence  ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create issue' }))
    await waitFor(() =>
      expect(mocks.push).toHaveBeenCalledWith('/issues/ISS-142')
    )
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Reconnect presence',
        projectId: null,
        status: 'todo',
        priority: 'none',
        assigneeUserId: null,
        dueDate: null,
      })
    )
    expect(screen.queryByLabelText('Labels')).not.toBeInTheDocument()
  })
  it('preselects the current Project and submits priority, assignment and UTC due date', async () => {
    render(<IssueCoreForm {...props} initialProjectId="prj_1" />)
    expect(screen.getByLabelText('Project')).toHaveValue('prj_1')
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Shop issue' },
    })
    fireEvent.change(screen.getByLabelText('Priority'), {
      target: { value: 'high' },
    })
    fireEvent.change(screen.getByLabelText('Assignee'), {
      target: { value: 'user_1' },
    })
    fireEvent.change(screen.getByLabelText('Due date'), {
      target: { value: '2026-11-01' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create issue' }))
    await waitFor(() =>
      expect(mocks.create).toHaveBeenCalledWith(
        expect.objectContaining({
          projectId: 'prj_1',
          priority: 'high',
          assigneeUserId: 'user_1',
          dueDate: Date.parse('2026-11-01T00:00:00Z') / 1000,
        })
      )
    )
  })
  it('opens a prefilled form without creating anything and does not copy the description', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    const template = {
      id: 'itpl_1',
      teamId: 'team_1',
      definition: { defaults: { description: 'Private body' } },
    } as IssueTemplate
    render(
      <IssueCoreForm
        {...props}
        workspaceId="org_1"
        initialProjectId="prj_1"
        initialTitle="Review me"
        initialTemplate={template}
      />
    )
    expect(screen.getByLabelText('Title')).toHaveValue('Review me')
    expect(screen.getByLabelText('Description')).toHaveValue('Private body')
    fireEvent.click(screen.getByRole('button', { name: 'Copy creation link' }))
    await screen.findByText('Creation link copied.')
    const url = new URL(writeText.mock.calls[0]![0])
    expect(Object.fromEntries(url.searchParams)).toEqual({
      compose: '1',
      workspace: 'org_1',
      project: 'prj_1',
      template: 'itpl_1',
      title: 'Review me',
    })
    expect(url.href).not.toContain('Private')
    expect(mocks.create).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Create issue' }))
    await waitFor(() =>
      expect(mocks.create).toHaveBeenCalledWith(
        expect.objectContaining({
          projectId: 'prj_1',
          templateId: 'itpl_1',
          teamId: 'team_1',
          title: 'Review me',
          description: 'Private body',
        })
      )
    )
  })

  it('preserves entered values and surfaces a denied mutation without navigating', async () => {
    mocks.create.mockResolvedValue({
      data: null,
      error: { code: 'projects/forbidden', message: 'Permission denied' },
    })
    render(<IssueCoreForm {...props} />)
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Keep this title' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create issue' }))
    expect(await screen.findByText('Permission denied')).toBeInTheDocument()
    expect(screen.getByLabelText('Title')).toHaveValue('Keep this title')
    expect(mocks.push).not.toHaveBeenCalled()
  })
})
