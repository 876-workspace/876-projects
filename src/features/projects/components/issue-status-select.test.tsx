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

const { IssueStatusSelect } = await import('./issue-status-select.js')

const STATUSES = [
  { key: 'todo', label: 'To do' },
  { key: 'done', label: 'Done' },
]

function renderSelect() {
  return render(
    <IssueStatusSelect
      issueRef="PROJ-1"
      currentStatus="todo"
      statuses={STATUSES}
      canEdit
    />
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.update.mockResolvedValue({
    data: { object: 'projects.issue', id: 'iss_1' },
    error: null,
  })
})

afterEach(cleanup)

describe('IssueStatusSelect', () => {
  it('keeps a disabled status control when the viewer cannot edit', () => {
    render(
      <IssueStatusSelect
        issueRef="PROJ-1"
        currentStatus="todo"
        statuses={STATUSES}
        canEdit={false}
      />
    )

    const select = screen.getByLabelText('Status')
    expect(select).toBeDisabled()
    expect(select).toHaveAttribute(
      'title',
      "You don't have permission to change status"
    )
  })

  it('sends the new status to the issue route', async () => {
    renderSelect()

    fireEvent.change(screen.getByLabelText('Status'), {
      target: { value: 'done' },
    })

    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith('PROJ-1', {
        status: 'done',
        dependencyOrder: 'ask',
      })
    )
  })

  it('sends the issue revision with the status change', async () => {
    render(
      <IssueStatusSelect
        issueRef="PROJ-1"
        currentStatus="todo"
        statuses={STATUSES}
        canEdit
        revision={5}
      />
    )

    fireEvent.change(screen.getByLabelText('Status'), {
      target: { value: 'done' },
    })

    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith('PROJ-1', {
        status: 'done',
        expectedRevision: 5,
        dependencyOrder: 'ask',
      })
    )
  })

  it('shows an AppError and a comment field when a comment is required', async () => {
    renderSelect()
    mocks.update.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/transition-requirements-unmet',
        message: 'This transition requires a comment.',
      },
    })

    fireEvent.change(screen.getByLabelText('Status'), {
      target: { value: 'done' },
    })

    expect(await screen.findByText('Status not changed')).toBeInTheDocument()
    expect(
      screen.getByLabelText('Comment (required by this transition)')
    ).toBeInTheDocument()
  })

  it('retries with the comment once one is entered', async () => {
    renderSelect()
    mocks.update.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/transition-requirements-unmet',
        message: 'This transition requires a comment.',
      },
    })

    fireEvent.change(screen.getByLabelText('Status'), {
      target: { value: 'done' },
    })
    const comment = await screen.findByLabelText(
      'Comment (required by this transition)'
    )
    fireEvent.change(comment, { target: { value: 'Verified on staging' } })
    fireEvent.click(screen.getByRole('button', { name: 'Retry with comment' }))

    expect(mocks.update).toHaveBeenLastCalledWith('PROJ-1', {
      status: 'done',
      comment: 'Verified on staging',
      dependencyOrder: 'ask',
    })
  })

  it('names a disallowed transition without offering a comment retry', async () => {
    renderSelect()
    mocks.update.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/transition-not-allowed',
        message: 'This state change is not allowed by the blueprint.',
      },
    })

    fireEvent.change(screen.getByLabelText('Status'), {
      target: { value: 'done' },
    })

    expect(
      await screen.findByText('Status change not allowed')
    ).toBeInTheDocument()
    expect(
      screen.queryByLabelText('Comment (required by this transition)')
    ).not.toBeInTheDocument()
  })

  describe('dependency order', () => {
    const dependencyWarning = {
      transition: 'complete',
      predecessorsByType: {
        'finish-to-finish': [
          {
            id: 'iss_0',
            identifier: 'PROJ-0',
            title: 'Write the migration',
            status: 'in_progress',
            satisfiedWhen: 'completed',
            waitingFor: 'finish',
          },
        ],
      },
    }

    it('asks before completing ahead of open predecessors and resends once confirmed', async () => {
      mocks.update
        .mockResolvedValueOnce({
          data: null,
          error: {
            code: 'projects/issue-dependency-order-unconfirmed',
            message: 'Confirm to change it anyway.',
            details: { dependencyWarning },
          },
        })
        .mockResolvedValueOnce({
          data: { object: 'projects.issue', id: 'iss_1', revision: 2 },
          error: null,
        })
      renderSelect()
      fireEvent.change(screen.getByLabelText('Status'), {
        target: { value: 'done' },
      })

      expect(
        await screen.findByText('Complete before its dependencies allow?')
      ).toBeInTheDocument()
      expect(screen.getByText('Finish to finish')).toBeInTheDocument()
      expect(
        screen.getByText('PROJ-0 Write the migration: not finished')
      ).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Complete anyway' }))

      await waitFor(() =>
        expect(mocks.update).toHaveBeenLastCalledWith('PROJ-1', {
          status: 'done',
          dependencyOrder: 'proceed',
        })
      )
      expect(mocks.refresh).toHaveBeenCalled()
    })

    it('leaves the status unchanged when the person cancels', async () => {
      mocks.update.mockResolvedValueOnce({
        data: null,
        error: {
          code: 'projects/issue-dependency-order-unconfirmed',
          message: 'Confirm to change it anyway.',
          details: { dependencyWarning },
        },
      })
      renderSelect()
      fireEvent.change(screen.getByLabelText('Status'), {
        target: { value: 'done' },
      })
      fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))

      await waitFor(() =>
        expect(screen.getByLabelText('Status')).toHaveValue('todo')
      )
      expect(mocks.update).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('names the open predecessors when the workspace makes it a hard stop', async () => {
      mocks.update.mockResolvedValueOnce({
        data: null,
        error: {
          code: 'projects/issue-dependency-order-blocked',
          message: 'This workspace does not allow that.',
          details: { dependencyWarning },
        },
      })
      renderSelect()
      fireEvent.change(screen.getByLabelText('Status'), {
        target: { value: 'done' },
      })

      expect(
        await screen.findByText('Status change not allowed')
      ).toBeInTheDocument()
      expect(
        screen.getByText(
          'This workspace does not allow that. Waiting on PROJ-0.'
        )
      ).toBeInTheDocument()
      expect(mocks.update).toHaveBeenCalledTimes(1)
    })
  })
})
