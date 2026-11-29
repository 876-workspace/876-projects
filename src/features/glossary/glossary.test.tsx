/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Markdown } from '@/components/ui/components/markdown'
import { MarkdocContent } from '@/features/docs/markdoc/render'
import { GlossaryContextProvider } from './glossary-context'
import type { GlossaryTermEntry } from './glossary-matcher'
import { GlossaryView } from './glossary-view'

const TERMS: GlossaryTermEntry[] = [
  {
    id: 'glos_1',
    term: 'Credit note',
    definition: 'A document reducing the balance owed on an issued invoice.',
    context: 'Billing',
    avoid: ['refund memo', 'adjustment slip'],
    projectId: 'prj_inv',
    status: 'agreed',
    source: 'git',
    sourcePath: 'apps/invoice/GLOSSARY.md',
    sourceState: 'current',
  },
  {
    id: 'glos_2',
    term: 'Invoice',
    definition: 'A request for payment issued to a customer.',
    context: '',
    avoid: ['bill'],
    projectId: 'prj_inv',
    status: 'agreed',
    source: 'git',
    sourcePath: 'apps/invoice/GLOSSARY.md',
    sourceState: 'current',
  },
  {
    id: 'glos_3',
    term: 'Organization',
    definition: 'The top-level customer tenant owning projects and billing.',
    context: '',
    avoid: ['company', 'org'],
    projectId: null,
    status: 'agreed',
    source: 'git',
    sourcePath: 'GLOSSARY.md',
    sourceState: 'current',
  },
]

afterEach(cleanup)

describe('GlossaryView', () => {
  it('filters by term, avoided words, and scope while showing read-only Git source and links', () => {
    render(
      <GlossaryView
        terms={TERMS}
        projectId="prj_inv"
        projectName="876 Invoice"
        docsHref="/projects/prj_inv/docs"
        decisionsHref="/projects/prj_inv/decisions"
        sharedGlossaryHref="/glossary"
      />
    )

    expect(screen.getByRole('link', { name: 'Docs' })).toHaveAttribute(
      'href',
      '/projects/prj_inv/docs'
    )
    expect(screen.getByRole('link', { name: 'Decisions' })).toHaveAttribute(
      'href',
      '/projects/prj_inv/decisions'
    )
    expect(screen.getByRole('link', { name: 'Shared glossary' })).toHaveAttribute(
      'href',
      '/glossary'
    )
    expect(screen.getAllByText('apps/invoice/GLOSSARY.md')).toHaveLength(2)

    // Filter to shared terms only
    fireEvent.click(screen.getByRole('button', { name: 'Shared' }))
    expect(screen.getByText('Organization')).toBeVisible()
    expect(screen.queryByText('Credit note')).toBeNull()

    // Back to All and search by an avoided word
    fireEvent.click(screen.getByRole('button', { name: 'All' }))
    fireEvent.change(screen.getByLabelText('Search glossary'), {
      target: { value: 'refund memo' },
    })
    expect(screen.getByText('Credit note')).toBeVisible()
    expect(
      screen.getByText('Use Credit note instead of refund memo.')
    ).toBeVisible()
    expect(screen.queryByText('Organization')).toBeNull()
  })

  it('paginates >50 terms via cursor Load more and queries /api/glossary when searching across unloaded pages (S11)', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    try {
      const page2Term: GlossaryTermEntry = {
        id: 'glos_51',
        term: 'Settlement Batch',
        definition: 'A daily payout grouping settled customer payments.',
        context: 'Billing',
        avoid: ['payout pile'],
        projectId: 'prj_inv',
        status: 'agreed',
        source: 'git',
        sourcePath: 'apps/invoice/GLOSSARY.md',
        sourceState: 'current',
      }
      const searchOnlyTerm: GlossaryTermEntry = {
        id: 'glos_77',
        term: 'Write-off',
        definition: 'Forgiving an uncollectible balance.',
        context: 'Billing',
        avoid: [],
        projectId: 'prj_inv',
        status: 'agreed',
        source: 'git',
        sourcePath: 'apps/invoice/GLOSSARY.md',
        sourceState: 'current',
      }

      fetchMock.mockImplementation(async (url: string) => {
        if (url.includes('q=Write-off')) {
          return new Response(
            JSON.stringify({
              data: {
                data: [searchOnlyTerm],
                has_more: false,
              },
              error: null,
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          )
        }
        return new Response(
          JSON.stringify({
            data: {
              data: [page2Term],
              has_more: false,
            },
            error: null,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      })

      render(
        <GlossaryView
          terms={TERMS}
          initialHasMore
          fetchParams={{ project: 'prj_inv' }}
          projectId="prj_inv"
          projectName="876 Invoice"
        />
      )

      // Searching while more pages exist queries the server endpoint.
      fireEvent.change(screen.getByLabelText('Search glossary'), {
        target: { value: 'Write-off' },
      })
      await waitFor(() => {
        expect(screen.getByText('Write-off')).toBeVisible()
      })
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/api/glossary?project=prj_inv&q=Write-off'),
        expect.any(Object)
      )

      // Clear search and click Load more terms to append page 2.
      fireEvent.change(screen.getByLabelText('Search glossary'), {
        target: { value: '' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Load more terms' }))
      await waitFor(() => {
        expect(screen.getByText('Settlement Batch')).toBeVisible()
      })
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/api/glossary?project=prj_inv&after=glos_3')
      )
      expect(
        screen.queryByRole('button', { name: 'Load more terms' })
      ).toBeNull()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('Glossary hover and tap definitions in Docs and Decisions', () => {
  it('shows definition on hover and stays open on tap inside Markdown (Decisions and Markdown docs)', () => {
    render(
      <GlossaryContextProvider
        value={{
          projectId: 'prj_inv',
          glossaryHref: '/projects/prj_inv/glossary',
          terms: TERMS,
        }}
      >
        <Markdown content="Issue a Credit note against the Invoice for your Organization. Do not annotate `Invoice` in code." />
      </GlossaryContextProvider>
    )

    const creditNoteButton = screen.getByRole('button', {
      name: 'Credit note',
    })
    // Hover opens definition
    fireEvent.mouseEnter(creditNoteButton.parentElement!)
    expect(
      screen.getByRole('dialog', { name: 'Glossary term: Credit note' })
    ).toBeVisible()
    expect(
      screen.getByText(
        'A document reducing the balance owed on an issued invoice.'
      )
    ).toBeVisible()
    expect(screen.getByText(/refund memo, adjustment slip/)).toBeVisible()

    // Mouse leave closes unpinned hover popover
    fireEvent.mouseLeave(creditNoteButton.parentElement!)
    expect(
      screen.queryByRole('dialog', { name: 'Glossary term: Credit note' })
    ).toBeNull()

    // Tap (click) opens and pins definition even if mouse leaves; second tap closes it
    fireEvent.click(creditNoteButton)
    expect(
      screen.getByRole('dialog', { name: 'Glossary term: Credit note' })
    ).toBeVisible()
    fireEvent.mouseLeave(creditNoteButton.parentElement!)
    expect(
      screen.getByRole('dialog', { name: 'Glossary term: Credit note' })
    ).toBeVisible()
    fireEvent.click(creditNoteButton)
    expect(
      screen.queryByRole('dialog', { name: 'Glossary term: Credit note' })
    ).toBeNull()

    // Code spans stay raw <code> and are not turned into term buttons
    expect(screen.getAllByRole('button', { name: 'Invoice' })).toHaveLength(1)
  })

  it('shows definition on hover and tap inside Markdoc docs prose while skipping code and headings', () => {
    render(
      <GlossaryContextProvider
        value={{
          projectId: 'prj_inv',
          glossaryHref: '/projects/prj_inv/glossary',
          terms: TERMS,
        }}
      >
        <MarkdocContent
          markdown={`# Invoice overview\n\nEvery Organization can issue an Invoice, never a \`Credit note\` inside code.`}
        />
      </GlossaryContextProvider>
    )

    // Heading "Invoice overview" should not contain a glossary button, only prose "Invoice" does.
    expect(screen.getAllByRole('button', { name: 'Invoice' })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Credit note' })).toBeNull()

    const orgButton = screen.getByRole('button', { name: 'Organization' })
    fireEvent.click(orgButton)
    expect(
      screen.getByRole('dialog', { name: 'Glossary term: Organization' })
    ).toBeVisible()
    expect(
      screen.getByText(
        'The top-level customer tenant owning projects and billing.'
      )
    ).toBeVisible()

    fireEvent.keyDown(orgButton.parentElement!, { key: 'Escape' })
    expect(
      screen.queryByRole('dialog', { name: 'Glossary term: Organization' })
    ).toBeNull()
  })
})
