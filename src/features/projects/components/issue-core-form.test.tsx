import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Project, WorkflowState } from '@876/projects/contracts'
const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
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
  members: [{ userId: 'user_1', label: 'Raheem' }],
}
beforeEach(() => {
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
