import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Issue, IssueTemplate, Project, WorkflowState } from '@876/projects/contracts'
const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  listGoals: vi.fn(),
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
vi.mock('@/lib/client', () => ({
  issuesClient: mocks,
  goalsClient: { listOpenForProject: mocks.listGoals },
}))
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
vi.mock('./issue-template-picker.js', () => ({
  IssueTemplatePicker: ({ onSelect }: { onSelect: (template: IssueTemplate) => void }) => (
    <button type="button" onClick={() => onSelect({
      id: 'tpl_bug', name: 'Bug', teamId: 'team_a',
      definition: {
        defaults: { typeKey: 'bug', assigneeUserId: 'user_1', labelIds: ['label_1'] },
        requiredFields: ['description', 'labelIds'],
      },
    } as IssueTemplate)}>Select bug template</button>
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
  mocks.listGoals.mockResolvedValue({
    data: [{ id: 'goal_1', name: 'Launch' }],
    error: null,
  })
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
  it('shows the Type select without a template', () => {
    render(<IssueCoreForm {...props} workItemTypes={[{ key: 'bug', name: 'Bug' }]} />)

    expect(screen.getByLabelText('Type')).toHaveValue('')
    expect(screen.getByRole('option', { name: 'Use project default' })).toHaveValue('')
    expect(screen.getByRole('option', { name: 'Bug' })).toHaveValue('bug')
  })
  it('submits the selected Type without a template', async () => {
    render(<IssueCoreForm {...props} workItemTypes={[{ key: 'bug', name: 'Bug' }]} />)

    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Fix the crash' },
    })
    fireEvent.change(screen.getByLabelText('Type'), {
      target: { value: 'bug' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create issue' }))

    await waitFor(() =>
      expect(mocks.create).toHaveBeenCalledWith(
        expect.objectContaining({ typeKey: 'bug' })
      )
    )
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
  it('prefills template defaults and prevents submission until required content is provided', async () => {
    render(<IssueCoreForm {...props} workItemTypes={[{ key: 'bug', name: 'Bug' }]}
      labels={[{ id: 'label_1', name: 'Support' }]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Select bug template' }))
    expect(screen.getByLabelText('Type')).toHaveValue('bug')
    expect(screen.getByLabelText('Labels')).toHaveValue(['label_1'])
    expect(screen.getByLabelText('Assignee')).toHaveValue('user_1')
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Crash' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create issue' }))
    expect(screen.getByText('This issue template requires: Description.')).toBeVisible()
    expect(mocks.create).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: '## Steps\n\nOpen the record.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create issue' }))
    await waitFor(() => expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({
      templateId: 'tpl_bug', teamId: 'team_a', typeKey: 'bug', labelIds: ['label_1'], assigneeUserId: 'user_1',
      description: '## Steps\n\nOpen the record.',
    })))
  })
  it('loads Goals for the selected Project and sends the selected Goal on creation', async () => {
    render(<IssueCoreForm {...props} initialProjectId="prj_1" />)
    await screen.findByRole('option', { name: 'Launch' })
    fireEvent.change(screen.getByLabelText('Goal'), {
      target: { value: 'goal_1' },
    })
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Ship' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create issue' }))
    await waitFor(() =>
      expect(mocks.create).toHaveBeenCalledWith(
        expect.objectContaining({ projectId: 'prj_1', goalId: 'goal_1' })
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
