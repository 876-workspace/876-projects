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
  markDuplicate: vi.fn(),
  search: vi.fn(),
  refresh: vi.fn(),
  toastSuccess: vi.fn(),
}))

vi.mock('@/lib/client', () => ({
  issuesClient: {
    markDuplicate: mocks.markDuplicate,
    search: mocks.search,
  },
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))
vi.mock('@/components/ui/components/sonner', () => ({
  toast: { success: mocks.toastSuccess, error: vi.fn() },
}))

const { IssueDuplicateAction } = await import('./issue-duplicate-action.js')
const { clearIssueRevisions } = await import('./issue-property-mutation.js')

const issue = {
  id: 'iss_duplicate',
  identifier: 'CONSOLE-12',
  projectId: 'prj_1',
  revision: 4,
}

const canonical = {
  id: 'iss_canonical',
  identifier: 'CONSOLE-11',
  title: 'Canonical issue',
  stateCategory: 'todo',
  stateName: 'To do',
  projectKey: 'CONSOLE',
}

beforeEach(() => {
  vi.clearAllMocks()
  clearIssueRevisions()
  mocks.search.mockResolvedValue({
    data: { results: [canonical], hasMore: false, nextCursor: null },
    error: null,
  })
  mocks.markDuplicate.mockResolvedValue({
    data: {
      relation: { id: 'isr_dup' },
      duplicate: {
        id: 'iss_duplicate',
        identifier: 'CONSOLE-12',
        status: 'canceled',
        revision: 5,
      },
      canonical: { id: 'iss_canonical', identifier: 'CONSOLE-11' },
      statusChanged: true,
      canceledStateKey: 'canceled',
    },
    error: null,
  })
})

afterEach(cleanup)

describe('IssueDuplicateAction', () => {
  it('returns focus to its trigger after the dialog closes', async () => {
    render(<IssueDuplicateAction issue={issue} />)
    const trigger = screen.getByRole('button', { name: 'Mark as duplicate…' })
    trigger.focus()
    fireEvent.click(trigger)
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(trigger).toHaveFocus())
  })
  it('marks the issue as a duplicate with the current revision', async () => {
    render(<IssueDuplicateAction issue={issue} />)

    fireEvent.click(screen.getByRole('button', { name: 'Mark as duplicate…' }))
    fireEvent.change(
      screen.getByRole('combobox', { name: 'Canonical issue' }),
      {
        target: { value: 'CONSOLE-11' },
      }
    )
    fireEvent.click(
      await screen.findByRole('option', {
        name: /CONSOLE-11.*Canonical issue/,
      })
    )

    await waitFor(() =>
      expect(mocks.markDuplicate).toHaveBeenCalledWith('CONSOLE-12', {
        canonicalIssueRef: 'CONSOLE-11',
        expectedRevision: 4,
      })
    )
    expect(mocks.toastSuccess).toHaveBeenCalledWith(
      'Marked CONSOLE-12 as a duplicate of CONSOLE-11.'
    )
    expect(mocks.refresh).toHaveBeenCalled()
  })

  it('keeps the dialog open and reports a conflict inline', async () => {
    mocks.markDuplicate.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/issue-revision-conflict',
        message: 'This issue changed while it was being edited. Please retry.',
      },
    })
    render(<IssueDuplicateAction issue={issue} />)

    fireEvent.click(screen.getByRole('button', { name: 'Mark as duplicate…' }))
    fireEvent.change(
      screen.getByRole('combobox', { name: 'Canonical issue' }),
      {
        target: { value: 'CONSOLE-11' },
      }
    )
    fireEvent.click(
      await screen.findByRole('option', {
        name: /CONSOLE-11.*Canonical issue/,
      })
    )

    await waitFor(() =>
      expect(
        screen.getByText('The issue could not be marked as duplicate')
      ).toBeInTheDocument()
    )
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('hides the trigger when the menu owns the dialog', () => {
    render(
      <IssueDuplicateAction issue={issue} open={false} showTrigger={false} />
    )
    expect(
      screen.queryByRole('button', { name: 'Mark as duplicate…' })
    ).not.toBeInTheDocument()
  })
})
