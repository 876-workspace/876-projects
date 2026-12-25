/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import type { Label } from '@876/projects/contracts'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { pickRecord } from '@/test/pick-record'

const mocks = vi.hoisted(() => ({
  update: vi.fn(),
  listLabels: vi.fn(),
  refresh: vi.fn(),
}))

vi.mock('@/lib/client', () => ({
  issuesClient: { update: mocks.update },
  labelsClient: { list: mocks.listLabels },
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))

const {
  IssueAssigneeControl,
  IssueDueDateControl,
  IssueEstimateControl,
  IssueLabelsControl,
  IssuePriorityControl,
  IssueTypeControl,
} = await import('./issue-property-controls.js')
const { clearIssueRevisions } = await import('./issue-property-mutation.js')

const BUG_LABEL: Label = {
  object: 'projects.label',
  id: 'lbl_bug',
  tenantId: 'tnt_1',
  name: 'Bug',
  color: '#d73a4a',
  description: null,
  createdAt: 1,
  updatedAt: 1,
}

function issueUpdated() {
  return {
    data: { object: 'projects.issue', id: 'iss_1', revision: 4 },
    error: null,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  clearIssueRevisions()
  mocks.update.mockResolvedValue(issueUpdated())
  mocks.listLabels.mockResolvedValue({
    data: {
      object: 'list',
      data: [BUG_LABEL],
      has_more: false,
      total_count: 1,
      url: '/v1/organizations/tnt_1/labels',
    },
    error: null,
  })
})

afterEach(cleanup)

describe('IssuePriorityControl', () => {
  it('sends the chosen priority with the current revision', async () => {
    render(
      <IssuePriorityControl
        issueRef="PROJ-34"
        revision={3}
        priority="low"
        canEdit
      />
    )

    fireEvent.change(screen.getByLabelText('Priority'), {
      target: { value: 'urgent' },
    })

    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith('PROJ-34', {
        priority: 'urgent',
        expectedRevision: 3,
      })
    )
    expect(mocks.update).toHaveBeenCalledTimes(1)
    expect(mocks.refresh).toHaveBeenCalledTimes(1)
  })

  it('rolls the select back when the update fails', async () => {
    mocks.update.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/invalid-issue-assignee',
        message: 'That priority cannot be set.',
      },
    })
    render(
      <IssuePriorityControl
        issueRef="PROJ-34"
        revision={3}
        priority="low"
        canEdit
      />
    )

    fireEvent.change(screen.getByLabelText('Priority'), {
      target: { value: 'urgent' },
    })

    await waitFor(() =>
      expect(screen.getByLabelText('Priority')).toHaveValue('low')
    )
    expect(mocks.refresh).not.toHaveBeenCalled()
  })

  it('sends the new revision on a quick second edit before refresh lands', async () => {
    mocks.update.mockResolvedValue({
      data: { object: 'projects.issue', id: 'iss_1', revision: 4 },
      error: null,
    })
    render(
      <IssuePriorityControl
        issueRef="PROJ-34"
        revision={3}
        priority="low"
        canEdit
      />
    )

    fireEvent.change(screen.getByLabelText('Priority'), {
      target: { value: 'high' },
    })
    await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1))
    fireEvent.change(screen.getByLabelText('Priority'), {
      target: { value: 'urgent' },
    })

    await waitFor(() =>
      expect(mocks.update).toHaveBeenLastCalledWith('PROJ-34', {
        priority: 'urgent',
        expectedRevision: 4,
      })
    )
  })

  it('rolls back and refreshes on a revision conflict', async () => {
    mocks.update.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/issue-revision-conflict',
        message: 'The issue changed elsewhere.',
      },
    })
    render(
      <IssuePriorityControl
        issueRef="PROJ-34"
        revision={3}
        priority="low"
        canEdit
      />
    )

    fireEvent.change(screen.getByLabelText('Priority'), {
      target: { value: 'high' },
    })

    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1))
    expect(screen.getByLabelText('Priority')).toHaveValue('low')
  })

  it('renders the priority as text when the viewer cannot edit', () => {
    render(
      <IssuePriorityControl
        issueRef="PROJ-34"
        revision={3}
        priority="high"
        canEdit={false}
      />
    )

    expect(screen.getByText('High')).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })
})

describe('IssueTypeControl', () => {
  it('sends the chosen type key with the current revision', async () => {
    render(
      <IssueTypeControl
        issueRef="PROJ-34"
        revision={3}
        typeKey="task"
        types={[
          { key: 'task', name: 'Task' },
          { key: 'bug', name: 'Bug' },
        ]}
        canEdit
      />
    )

    fireEvent.change(screen.getByLabelText('Type'), {
      target: { value: 'bug' },
    })

    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith('PROJ-34', {
        typeKey: 'bug',
        expectedRevision: 3,
      })
    )
  })
})

describe('IssueAssigneeControl', () => {
  function renderAssignee(
    assigneeUserId: string | null,
    currentUserId = 'usr_me'
  ) {
    return render(
      <IssueAssigneeControl
        issueRef="PROJ-34"
        revision={3}
        assigneeUserId={assigneeUserId}
        userLabels={{
          mem_me: 'Alex S',
          usr_me: 'Alex S',
          usr_peer: 'Alex S',
          usr_ada: 'Ada L',
        }}
        assigneeOptions={[
          { userId: 'usr_me', label: 'Alex S' },
          { userId: 'usr_peer', label: 'Alex S' },
          { userId: 'usr_ada', label: 'Ada L' },
        ]}
        currentUserId={currentUserId}
        canEdit
      />
    )
  }

  function assignee() {
    return screen.getByRole('combobox', { name: 'Assignee' })
  }

  it('lists canonical user IDs only, without collapsing people who share a name', async () => {
    renderAssignee('usr_me')
    expect(assignee()).toHaveTextContent('Alex S')

    fireEvent.click(assignee())

    const options = await screen.findAllByRole('option', { name: 'Alex S' })
    expect(options.map((option) => option.getAttribute('data-value'))).toEqual([
      'usr_me',
      'usr_peer',
    ])
  })

  it('sends the chosen assignee with the current revision', async () => {
    renderAssignee('usr_me')

    await pickRecord('Assignee', 'Ada L')

    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith('PROJ-34', {
        assigneeUserId: 'usr_ada',
        expectedRevision: 3,
      })
    )
  })

  it('assigns the issue to the current viewer from the shortcut button', async () => {
    renderAssignee('usr_ada')

    fireEvent.click(screen.getByRole('button', { name: 'Assign to me' }))

    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith('PROJ-34', {
        assigneeUserId: 'usr_me',
        expectedRevision: 3,
      })
    )
  })

  it('hides the shortcut when the viewer already owns the issue', () => {
    renderAssignee('usr_me')

    expect(
      screen.queryByRole('button', { name: 'Assign to me' })
    ).not.toBeInTheDocument()
  })

  it('unassigns through the empty option', async () => {
    renderAssignee('usr_ada')

    await pickRecord('Assignee', 'Not assigned')

    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith('PROJ-34', {
        assigneeUserId: null,
        expectedRevision: 3,
      })
    )
  })

  it('renders the assignee as text when the viewer cannot edit', () => {
    render(
      <IssueAssigneeControl
        issueRef="PROJ-34"
        revision={3}
        assigneeUserId={null}
        userLabels={{}}
        assigneeOptions={[]}
        currentUserId="usr_me"
        canEdit={false}
      />
    )

    expect(screen.getByText('Not assigned')).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Assign to me' })
    ).not.toBeInTheDocument()
  })

  it('rolls the assignee back when the update fails', async () => {
    mocks.update.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/invalid-issue-assignee',
        message: 'That person cannot be assigned.',
      },
    })
    renderAssignee('usr_ada')

    fireEvent.click(screen.getByRole('button', { name: 'Assign to me' }))

    await waitFor(() => expect(mocks.update).toHaveBeenCalled())
    await waitFor(() => expect(assignee()).toHaveTextContent('Ada L'))
  })
})

describe('IssueLabelsControl', () => {
  it('loads tenant labels on open and sends the full label set', async () => {
    render(
      <IssueLabelsControl issueRef="PROJ-34" revision={3} labels={[]} canEdit />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Edit labels' }))
    const checkbox = await screen.findByRole('checkbox', { name: 'Bug' })
    expect(mocks.listLabels).toHaveBeenCalledTimes(1)

    fireEvent.click(checkbox)

    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith('PROJ-34', {
        labelIds: ['lbl_bug'],
        expectedRevision: 3,
      })
    )
    expect(mocks.update).toHaveBeenCalledTimes(1)
  })

  it('removes an already applied label from the update', async () => {
    render(
      <IssueLabelsControl
        issueRef="PROJ-34"
        revision={3}
        labels={[BUG_LABEL]}
        canEdit
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Edit labels' }))
    const checkbox = await screen.findByRole('checkbox', { name: 'Bug' })
    expect(checkbox).toBeChecked()

    fireEvent.click(checkbox)

    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith('PROJ-34', {
        labelIds: [],
        expectedRevision: 3,
      })
    )
  })

  it('renders the applied labels as text when the viewer cannot edit', () => {
    render(
      <IssueLabelsControl
        issueRef="PROJ-34"
        revision={3}
        labels={[BUG_LABEL]}
        canEdit={false}
      />
    )

    expect(screen.getByText('Bug')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Edit labels' })
    ).not.toBeInTheDocument()
  })

  it('unchecks the label again when the update fails', async () => {
    mocks.update.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/label-update-failed',
        message: 'The labels could not be changed.',
      },
    })
    render(
      <IssueLabelsControl issueRef="PROJ-34" revision={3} labels={[]} canEdit />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Edit labels' }))
    const checkbox = await screen.findByRole('checkbox', { name: 'Bug' })
    fireEvent.click(checkbox)

    await waitFor(() =>
      expect(screen.getByRole('checkbox', { name: 'Bug' })).not.toBeChecked()
    )
  })
})

describe('IssueEstimateControl', () => {
  it('commits an estimate on blur with the current revision', async () => {
    render(
      <IssueEstimateControl
        issueRef="PROJ-34"
        revision={3}
        estimate={4}
        canEdit
      />
    )

    const input = screen.getByLabelText('Estimate')
    fireEvent.change(input, { target: { value: '7' } })
    fireEvent.blur(input)

    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith('PROJ-34', {
        estimate: 7,
        expectedRevision: 3,
      })
    )
    expect(mocks.update).toHaveBeenCalledTimes(1)
  })

  it('sends null when the estimate is cleared', async () => {
    render(
      <IssueEstimateControl
        issueRef="PROJ-34"
        revision={3}
        estimate={4}
        canEdit
      />
    )

    const input = screen.getByLabelText('Estimate')
    fireEvent.change(input, { target: { value: '' } })
    fireEvent.blur(input)

    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith('PROJ-34', {
        estimate: null,
        expectedRevision: 3,
      })
    )
  })

  it('reverts without saving on Escape', () => {
    render(
      <IssueEstimateControl
        issueRef="PROJ-34"
        revision={3}
        estimate={4}
        canEdit
      />
    )

    const input = screen.getByLabelText('Estimate')
    fireEvent.change(input, { target: { value: '9' } })
    fireEvent.keyDown(input, { key: 'Escape' })

    expect(input).toHaveValue(4)
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('rejects an out-of-range estimate without saving', () => {
    render(
      <IssueEstimateControl
        issueRef="PROJ-34"
        revision={3}
        estimate={4}
        canEdit
      />
    )

    const input = screen.getByLabelText('Estimate')
    fireEvent.change(input, { target: { value: '101' } })
    fireEvent.blur(input)

    expect(input).toHaveValue(4)
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('rolls the field back when the update fails', async () => {
    mocks.update.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/invalid-issue-estimate',
        message: 'Enter an estimate between 0 and 100.',
      },
    })
    render(
      <IssueEstimateControl
        issueRef="PROJ-34"
        revision={3}
        estimate={4}
        canEdit
      />
    )

    const input = screen.getByLabelText('Estimate')
    fireEvent.change(input, { target: { value: '7' } })
    fireEvent.blur(input)

    await waitFor(() => expect(input).toHaveValue(4))
  })

  it('renders points as text when the viewer cannot edit', () => {
    render(
      <IssueEstimateControl
        issueRef="PROJ-34"
        revision={3}
        estimate={4}
        canEdit={false}
      />
    )

    expect(screen.getByText('4 points')).toBeInTheDocument()
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument()
  })
})

describe('IssueDueDateControl', () => {
  it('commits a UTC-midnight due date with the current revision', async () => {
    render(
      <IssueDueDateControl
        issueRef="PROJ-34"
        revision={3}
        dueDate={Date.UTC(2026, 0, 15) / 1000}
        canEdit
      />
    )

    const input = screen.getByLabelText('Due date')
    expect(input).toHaveValue('2026-01-15')

    fireEvent.change(input, { target: { value: '2026-02-01' } })

    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith('PROJ-34', {
        dueDate: Date.UTC(2026, 1, 1) / 1000,
        expectedRevision: 3,
      })
    )
  })

  it('clears the due date', async () => {
    render(
      <IssueDueDateControl
        issueRef="PROJ-34"
        revision={3}
        dueDate={Date.UTC(2026, 0, 15) / 1000}
        canEdit
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Clear due date' }))

    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith('PROJ-34', {
        dueDate: null,
        expectedRevision: 3,
      })
    )
  })

  it('rolls the date back when the update fails', async () => {
    mocks.update.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/invalid-issue-due-date',
        message: 'Enter a valid due date.',
      },
    })
    render(
      <IssueDueDateControl
        issueRef="PROJ-34"
        revision={3}
        dueDate={Date.UTC(2026, 0, 15) / 1000}
        canEdit
      />
    )

    const input = screen.getByLabelText('Due date')
    fireEvent.change(input, { target: { value: '2026-02-01' } })

    await waitFor(() => expect(input).toHaveValue('2026-01-15'))
  })

  it('renders the formatted date as text when the viewer cannot edit', () => {
    render(
      <IssueDueDateControl
        issueRef="PROJ-34"
        revision={3}
        dueDate={Date.UTC(2026, 0, 15) / 1000}
        canEdit={false}
      />
    )

    expect(screen.getByText('Jan 15, 2026')).toBeInTheDocument()
    expect(screen.queryByLabelText('Due date')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Clear due date' })
    ).not.toBeInTheDocument()
  })
})
