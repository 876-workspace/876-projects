/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { DocsChanges } from '@876/projects/contracts'
import { DocsChangesView } from './docs-changes'

afterEach(cleanup)

const data: DocsChanges = {
  object: 'projects.docs-changes',
  hasMore: false,
  nextCursor: null,
  entries: [
    {
      runId: 'run1',
      runTitle: 'Add invoices',
      issueIdentifier: 'PROJ-1',
      completedAt: 1794614400,
      outcome: 'Invoices can be sent.',
      howItWorks: 'A request creates the invoice.',
      pages: [
        { unitKey: 'feature:invoices', title: 'Invoices', change: 'created' },
      ],
      decisions: [{ id: 'd1', displayId: 'PLAN/D01', title: 'Use PDF' }],
      behaviourChanges: [],
    },
    {
      runId: 'run2',
      runTitle: 'No report',
      issueIdentifier: null,
      completedAt: 1794528000,
      outcome: null,
      howItWorks: null,
      pages: [],
      decisions: [],
      behaviourChanges: [],
    },
  ],
}

describe('DocsChangesView', () => {
  it('renders the outcome, the How it works now heading and links', () => {
    render(<DocsChangesView data={data} projectId="project" />)
    const [first, second] = screen
      .getAllByRole('listitem', { name: '' })
      .filter((item) => item.parentElement?.className.includes('divide-y'))
    const entry = within(first!)
    expect(entry.getByRole('link', { name: 'Add invoices' })).toHaveAttribute(
      'href',
      '/runs/run1'
    )
    expect(entry.getByText('Invoices can be sent.')).toBeInTheDocument()
    expect(
      entry.getByRole('heading', { name: 'How it works now' })
    ).toBeInTheDocument()
    expect(
      entry.getByText('A request creates the invoice.')
    ).toBeInTheDocument()
    expect(entry.getByRole('link', { name: 'Invoices' })).toHaveAttribute(
      'href',
      '/projects/project/docs/feature%3Ainvoices'
    )
    expect(
      entry.getByRole('link', { name: /PLAN\/D01 Use PDF/ })
    ).toHaveAttribute('href', '/projects/project/decisions/d1')
    expect(
      within(second!).queryByRole('heading', { name: 'How it works now' })
    ).toBeNull()
  })
})
