/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Issue } from '@876/projects/contracts'

const mocks = vi.hoisted(() => ({
  bulkUpdate: vi.fn(),
  refresh: vi.fn(),
  toastError: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }))
vi.mock('@/lib/client', () => ({ issuesClient: { bulkUpdate: mocks.bulkUpdate } }))
vi.mock('@/components/ui/components/sonner', () => ({ toast: { error: mocks.toastError } }))

import { IssueSelectionProvider, useIssueSelection } from '../issue-selection.js'
import { IssueBulkActions } from './issue-bulk-actions.js'

const issues = [
  { id: 'iss_1', identifier: 'PROJ-1', revision: 2 },
  { id: 'iss_2', identifier: 'PROJ-2', revision: 4 },
] as Issue[]

function Harness() {
  const { selectAll } = useIssueSelection()
  return <>
    <button type="button" onClick={() => selectAll(issues.map((issue) => issue.id))}>Select all</button>
    <IssueBulkActions issues={issues} statuses={[{ key: 'done', label: 'Done' }]} members={[]} labels={[]} currentUserId="usr_1" />
  </>
}

function setup() {
  render(<IssueSelectionProvider visibleIds={issues.map((issue) => issue.id)}><Harness /></IssueSelectionProvider>)
  fireEvent.click(screen.getByRole('button', { name: 'Select all' }))
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.bulkUpdate.mockResolvedValue({ data: { object: 'list', data: issues }, error: null })
})
afterEach(cleanup)

describe('IssueBulkActions', () => {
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

  it('refreshes after a revision conflict', async () => {
    mocks.bulkUpdate.mockResolvedValue({ data: null, error: { code: 'projects/issue-revision-conflict', message: 'Stale.' } })
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Priority' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'High' }))
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1))
    expect(mocks.toastError).toHaveBeenCalledWith('Some issues changed elsewhere. Showing the latest versions.')
  })

  it('shows each validation failure from the bulk response', async () => {
    mocks.bulkUpdate.mockResolvedValue({
      data: null,
      error: { code: 'projects/bulk-issue-update-invalid', message: 'iss_1: Invalid status; iss_2: Invalid label' },
    })
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Priority' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'High' }))
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('iss_1: Invalid status; iss_2: Invalid label'))
  })
})
