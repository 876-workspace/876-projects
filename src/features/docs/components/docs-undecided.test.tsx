/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DocsUndecided } from '@876/projects/contracts'
import { DocsUndecidedView } from './docs-undecided'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const item = {
  entityId: 'e',
  sourcePath: null,
  runId: 'run1',
  pageKey: 'rule:refunds',
  pageTitle: 'Refunds',
}
const data: DocsUndecided = {
  object: 'projects.docs-undecided',
  hasMore: false,
  nextCursor: null,
  items: [
    {
      ...item,
      id: 'a',
      source: 'undefined-rule',
      question: 'Refunds after 30 days',
      behaviour: 'Refunds after 30 days',
      proposedDecisionId: null,
    },
    {
      ...item,
      id: 'b',
      source: 'open-question',
      question: 'Who may void?',
      behaviour: null,
      proposedDecisionId: 'dec1',
    },
  ],
}

describe('DocsUndecidedView', () => {
  it('shows the question, the page link and the proposed Decision link', () => {
    render(<DocsUndecidedView data={data} projectId="project" />)
    const [first, second] = screen.getAllByRole('listitem')
    expect(within(first!).getByText('Nobody decided this')).toBeInTheDocument()
    expect(
      within(first!).getByRole('link', { name: 'Refunds' })
    ).toHaveAttribute('href', '/projects/project/docs/rule%3Arefunds')
    expect(within(first!).queryByRole('link', { name: 'dec1' })).toBeNull()
    expect(within(second!).getByRole('link', { name: 'dec1' })).toHaveAttribute(
      'href',
      '/projects/project/decisions/dec1'
    )
  })

  it('proposes once and then shows the Decision link instead of the action', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: { decisionId: 'dec9', created: true } }),
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<DocsUndecidedView data={data} projectId="project" />)
    const [first] = screen.getAllByRole('listitem')
    fireEvent.click(
      within(first!).getByRole('button', { name: 'Propose a decision' })
    )
    await waitFor(() =>
      expect(
        within(first!).getByRole('link', { name: 'dec9' })
      ).toHaveAttribute('href', '/projects/project/decisions/dec9')
    )
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]![0]).toBe(
      '/api/projects/project/docs/undecided/a/propose'
    )
    expect(
      within(first!).queryByRole('button', { name: 'Propose a decision' })
    ).toBeNull()
  })

  it('offers no action for an item without a Run or with a Decision', () => {
    const noRun: DocsUndecided = {
      ...data,
      items: [{ ...data.items[0]!, runId: null }, data.items[1]!],
    }
    render(<DocsUndecidedView data={noRun} projectId="project" />)
    expect(screen.queryByRole('button')).toBeNull()
  })
})
