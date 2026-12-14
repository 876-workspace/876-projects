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
  request: vi.fn(),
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
vi.mock('@/lib/client/request', () => ({ request: mocks.request }))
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
  mocks.request.mockReset().mockResolvedValue({
    data: {
      duplicateId: issue.id,
      canonicalId: canonical.id,
      canonicalIdentifier: canonical.identifier,
      marked: false,
      canConsolidate: true,
      items: [],
    },
    error: null,
  })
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

    expect(mocks.markDuplicate).not.toHaveBeenCalled()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Mark duplicate only' })
    )
    await waitFor(() =>
      expect(mocks.markDuplicate).toHaveBeenCalledWith('CONSOLE-12', {
        canonicalIssueRef: 'iss_canonical',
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

    fireEvent.click(
      await screen.findByRole('button', { name: 'Mark duplicate only' })
    )
    await waitFor(() =>
      expect(
        screen.getByText(
          'This issue changed while it was being edited. Please retry.'
        )
      ).toBeInTheDocument()
    )
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('reviews selected evidence and retries only consolidation after a transfer failure', async () => {
    const attachment = {
      kind: 'storage-file',
      referenceId: 'file_1',
      name: 'Source attachment',
    }
    mocks.request
      .mockResolvedValueOnce({
        data: {
          duplicateId: issue.id,
          canonicalId: canonical.id,
          canonicalIdentifier: canonical.identifier,
          marked: false,
          canConsolidate: true,
          items: [attachment],
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: { message: 'Evidence is temporarily unavailable.' },
      })
      .mockResolvedValueOnce({
        data: { added: 1, alreadyPresent: 0, skipped: [] },
        error: null,
      })

    render(<IssueDuplicateAction issue={issue} />)
    fireEvent.click(screen.getByRole('button', { name: 'Mark as duplicate…' }))
    fireEvent.change(
      screen.getByRole('combobox', { name: 'Canonical issue' }),
      { target: { value: 'CONSOLE-11' } }
    )
    fireEvent.click(
      await screen.findByRole('option', { name: /CONSOLE-11.*Canonical issue/ })
    )
    const selection = await screen.findByRole('checkbox', {
      name: 'Source attachment',
    })
    expect(selection).not.toBeChecked()
    expect(mocks.markDuplicate).not.toHaveBeenCalled()
    fireEvent.click(selection)
    fireEvent.click(
      screen.getByRole('button', { name: 'Mark and link selected evidence' })
    )
    expect(
      await screen.findByText('Evidence is temporarily unavailable.')
    ).toBeVisible()
    expect(
      screen.getByText('The duplicate relationship is saved.')
    ).toBeVisible()
    fireEvent.click(
      screen.getByRole('button', { name: 'Link selected evidence' })
    )
    expect(await screen.findByText(/1 linked/)).toBeVisible()
    expect(mocks.markDuplicate).toHaveBeenCalledTimes(1)
    expect(JSON.parse(mocks.request.mock.calls[2]![1].body)).toEqual({
      canonicalIssueRef: canonical.id,
      selection: [{ kind: 'storage-file', referenceId: 'file_1' }],
    })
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
