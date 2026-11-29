/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import {
  IssueSelectionProvider,
  useIssueSelection,
} from '../issue-selection.js'
import { IssueSelectionBar } from './issue-selection-bar.js'

function Harness() {
  const { toggle } = useIssueSelection()
  return (
    <>
      <button type="button" onClick={() => toggle('issue_1')}>
        Select first
      </button>
      <IssueSelectionBar>
        <span>Bulk actions slot</span>
      </IssueSelectionBar>
    </>
  )
}

function renderBar(visibleIds: readonly string[]) {
  return render(
    <IssueSelectionProvider visibleIds={visibleIds}>
      <Harness />
    </IssueSelectionProvider>
  )
}

afterEach(cleanup)

describe('IssueSelectionBar', () => {
  it('announces the count, renders the slot and clears', () => {
    renderBar(['issue_1'])
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Select first' }))

    expect(screen.getByRole('status')).toHaveTextContent('1 selected')
    expect(
      screen.getByRole('toolbar', { name: 'Selected issue actions' })
    ).toContainElement(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.getByText('Bulk actions slot')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('drops the selection when the visible list no longer contains it', async () => {
    const { rerender } = renderBar(['issue_1'])
    fireEvent.click(screen.getByRole('button', { name: 'Select first' }))
    expect(screen.getByRole('status')).toHaveTextContent('1 selected')

    rerender(
      <IssueSelectionProvider visibleIds={[]}>
        <Harness />
      </IssueSelectionProvider>
    )

    await waitFor(() =>
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    )
  })
})
