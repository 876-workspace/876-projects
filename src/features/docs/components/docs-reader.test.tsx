/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DocsPageDetail, DocsSection } from '@876/projects/contracts'

import { docsPageMarkdown } from '../docs-markdown.js'
import { isDocsPageHidden } from '../docs-page-view.js'
import { DocsAboutPage } from './docs-about-page.js'
import { DocsDetail, DocsSearchResults, DocsToc } from './docs-data.js'

const mocks = vi.hoisted(() => ({
  pages: vi.fn(),
  pageByKey: vi.fn(),
  search: vi.fn(),
  catalog: vi.fn(),
  setMenu: vi.fn(),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    docs: {
      pages: mocks.pages,
      pageByKey: mocks.pageByKey,
      search: mocks.search,
      catalog: mocks.catalog,
      setMenu: mocks.setMenu,
    },
  },
}))
vi.mock('./docs-page-actions.js', () => ({
  DocsPageActions: () => null,
}))

beforeEach(() => {
  mocks.catalog.mockResolvedValue({
    data: {
      object: 'projects.docs-catalog',
      project: { id: 'prj', key: 'PRJ', name: 'Project', description: null },
      products: [],
      projectSets: [
        { key: 'guides', label: 'Guides', pageCount: 2, reference: false },
      ],
      projectOverviewPageKey: null,
    },
    error: null,
  })
  // `stub` is in no menu: only pages a reader can see are menu items.
  mocks.setMenu.mockResolvedValue({
    data: {
      object: 'projects.docs-set',
      product: null,
      set: { key: 'guides', label: 'Guides', reference: false },
      groups: [
        {
          key: 'general',
          title: 'General',
          items: ['shown', 'empty'].map((id) => ({
            pageId: id,
            pageKey: id,
            title: `Page ${id}`,
            summary: null,
            anchor: null,
            operation: null,
            method: null,
            depth: 0,
          })),
        },
      ],
    },
    error: null,
  })
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

function section(
  title: string,
  bodyMarkdown: string | null,
  over: Partial<DocsSection> = {}
): DocsSection {
  const key = title.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  return {
    object: 'projects.docs-section',
    id: `sec_${key}`,
    tenantId: 't',
    projectId: 'prj',
    pageId: 'p1',
    key,
    title,
    order: 0,
    owner: 'authored',
    bodyMarkdown,
    sourceFingerprint: null,
    verifiedRevision: null,
    verifiedAt: null,
    visibility: 'internal',
    version: 1,
    createdAt: 1,
    updatedAt: 1,
    ...over,
  }
}

function fieldsSection(fields: Record<string, unknown>): DocsSection {
  return section(
    'Structured fields',
    `\`\`\`json\n${JSON.stringify(fields)}\n\`\`\``,
    { key: 'fields' }
  )
}

function detailOf(
  sections: DocsSection[],
  page: Record<string, unknown> = {}
): DocsPageDetail {
  return {
    object: 'projects.docs-page-detail',
    placement: null,
    approval: {
      awaiting: false,
      since: null,
      approvedBy: null,
      approvedAt: null,
    },
    page: {
      object: 'projects.docs-page',
      id: 'p1',
      tenantId: 't',
      projectId: 'prj',
      key: 'billing/overview',
      title: 'Billing overview',
      summary: null,
      entityId: null,
      mode: 'overview',
      audience: 'developer',
      visibility: 'internal',
      lifecycle: 'active',
      parentPageId: null,
      navigationOrder: null,
      publishedRevisionId: 'rev_1',
      structureVersion: 1,
      createdAt: 1,
      updatedAt: 1_700_000_000,
      ...page,
    },
    sections,
    parents: [],
  } as unknown as DocsPageDetail
}

const overview = {
  kind: 'overview' as const,
  unitKey: 'k',
  status: 'draft' as const,
}

function provenance(
  origin: 'code-derived' | 'agent-inferred'
): NonNullable<DocsSection['provenance']> {
  return {
    origin,
    trust: 'client-observed',
    sources: [],
    verifiedAt: 1_900_000_000,
    scope: 'area',
    reviewState: 'unreviewed',
  }
}

const TRUST_TEXT =
  /checked against the code|indirect evidence|Nobody decided|Needs attention|Incomplete|Undecided|Observed in code|Not documented yet/i

const rulePage = {
  unitKind: 'business-rule',
  unitKey: 'business-rule:apps/billing-api/late-fees',
  unitStatus: 'draft',
  summary: 'Overdue invoices gain a late fee.',
}

const ruleFields = {
  purpose: 'Adds a fee to invoices paid late.',
  rule: 'A 5 percent fee is added 30 days after the due date.',
  status: 'observed',
  enforcedAt: ['apps/billing-api/src/late-fees.ts#applyLateFee'],
  inputs: [{ name: 'dueDate', type: 'date', source: 'invoice.dueDate' }],
  openQuestions: ['Is the fee taxed?'],
}

describe('DocsDetail tiers (D04, D05)', () => {
  it('shows a reader no trust, status, evidence or open-question text and no status dot', () => {
    const fields = fieldsSection(ruleFields)
    fields.provenance = provenance('agent-inferred')
    const { container } = render(
      <DocsDetail
        detail={detailOf(
          [
            fields,
            section('Rule', 'Applied nightly.', {
              possiblyStale: true,
              provenance: provenance('agent-inferred'),
            }),
            section('Open questions', 'Is the fee taxed?'),
          ],
          { ...rulePage, unitStatus: 'stale' }
        )}
      />
    )
    const article = container.querySelector('article')!
    expect(article).not.toHaveTextContent(TRUST_TEXT)
    expect(article).not.toHaveTextContent('Is the fee taxed?')
    expect(article).not.toHaveTextContent('Open questions')
    expect(screen.queryByTestId('docs-trust-line')).toBeNull()
    expect(screen.queryByTestId('docs-status-dot')).toBeNull()
  })

  it('renders the business-rule fixture with nothing about the code outside How it is built', () => {
    const { container } = render(
      <DocsDetail
        detail={detailOf([fieldsSection(ruleFields)], rulePage)}
        canMaintain
      />
    )
    const built = screen.getByTestId('docs-how-its-built')
    expect(built.tagName).toBe('DETAILS')
    expect(built).not.toHaveAttribute('open')
    expect(within(built).getByText("Where it's checked")).toBeInTheDocument()
    expect(
      within(built).getByText('apps/billing-api/src/late-fees.ts#applyLateFee')
    ).toBeInTheDocument()
    expect(within(built).getByText('Values it reads')).toBeInTheDocument()
    built.remove()
    const article = container.querySelector('article')!
    expect(article).not.toHaveTextContent(
      /Rule observed in code|Observed in code|Where it is enforced|Where it's checked|Enforced at|late-fees\.ts|Rule status/
    )
    // The maintainer gets the dot, and the same article otherwise.
    expect(article).not.toHaveTextContent('Is the fee taxed?')
    expect(screen.getByText(ruleFields.rule)).toBeInTheDocument()
  })

  it('renders the summary once, as the subtitle under the title, even when there is a purpose', () => {
    const { container } = render(
      <DocsDetail
        detail={detailOf(
          [
            fieldsSection({
              purpose: 'Overdue invoices gain a late fee.',
              rule: ruleFields.rule,
            }),
          ],
          rulePage
        )}
      />
    )
    const subtitle = screen.getByTestId('docs-summary')
    expect(subtitle).toHaveTextContent(rulePage.summary)
    expect(subtitle.parentElement?.querySelector('h1')).not.toBeNull()
    expect(
      container.textContent?.split('Overdue invoices gain a late fee.')
    ).toHaveLength(2)
  })

  it('keeps a purpose that says more than the summary as the body opening', () => {
    render(
      <DocsDetail detail={detailOf([fieldsSection(ruleFields)], rulePage)} />
    )
    expect(screen.getByTestId('docs-summary')).toHaveTextContent(
      rulePage.summary
    )
    expect(screen.getByText(ruleFields.purpose)).toBeInTheDocument()
  })

  it('labels reader fields from the template', () => {
    render(
      <DocsDetail
        detail={detailOf(
          [
            fieldsSection({
              ...ruleFields,
              workedExample: 'An invoice due on 1 May gains a fee on 31 May.',
            }),
          ],
          rulePage
        )}
      />
    )
    expect(
      screen.getByRole('heading', { name: 'Worked example' })
    ).toBeInTheDocument()
  })

  it.each([
    ['verified', {}, 'positive', /Checked against the code on/],
    ['stale', {}, 'warning', /The code changed after this page was checked/],
    ['draft', {}, 'warning', /Not yet checked against the code/],
    ['verified', { incomplete: true }, 'warning', /Incomplete/],
    [
      'verified',
      {
        approval: {
          awaiting: true,
          since: 1,
          approvedBy: null,
          approvedAt: null,
        },
      },
      'neutral',
      /Awaiting approval/,
    ],
  ] as const)(
    'gives a maintainer a %s page a dot (%o) with the trust line and a Maintain link',
    (status, over, tone, text) => {
      const detail = {
        ...detailOf(
          [section('Rule', 'Applied nightly.', { verifiedAt: 1_700_000_000 })],
          {
            ...rulePage,
            unitStatus: status,
          }
        ),
        ...over,
      } as DocsPageDetail
      render(<DocsDetail detail={detail} canMaintain />)
      const dot = screen.getByTestId('docs-status-dot')
      expect(dot).toHaveAttribute('data-tone', tone)
      expect(dot.getAttribute('title')).toMatch(text)
      expect(dot).toHaveAttribute(
        'href',
        '/projects/prj/docs/maintain/pages/billing/overview'
      )
      expect(dot.closest('h1')).not.toBeNull()
      expect(screen.queryByTestId('docs-trust-line')).toBeNull()
    }
  )

  it('shows everyone a neutral Deprecated notice', () => {
    render(
      <DocsDetail
        detail={detailOf([fieldsSection(ruleFields)], {
          ...rulePage,
          lifecycle: 'deprecated',
        })}
      />
    )
    expect(screen.getByRole('note')).toHaveTextContent(/^Deprecated$/)
  })

  it('gives an archived page the dot only for maintainers', () => {
    const detail = detailOf([], { ...rulePage, lifecycle: 'archived' })
    const { rerender } = render(<DocsDetail detail={detail} />)
    expect(screen.queryByTestId('docs-status-dot')).toBeNull()
    expect(screen.queryByText(TRUST_TEXT)).toBeNull()
    rerender(<DocsDetail detail={detail} canMaintain />)
    expect(screen.getByTestId('docs-status-dot')).toBeInTheDocument()
  })
})

describe('DocsDetail blocks', () => {
  it('renders one Purpose block with the field and the prose when they differ', () => {
    render(
      <DocsDetail
        unit={overview}
        detail={detailOf([
          fieldsSection({ purpose: 'Charge customers.' }),
          section('In plain words', 'Why billing exists in detail.'),
        ])}
      />
    )
    expect(
      screen.getAllByRole('heading', { name: 'In plain words' })
    ).toHaveLength(1)
    expect(screen.getByText('Charge customers.')).toBeInTheDocument()
    expect(
      screen.getByText('Why billing exists in detail.')
    ).toBeInTheDocument()
    expect(screen.queryByText(/Structured fields/)).toBeNull()
  })

  it('renders only the field when the prose is a placeholder', () => {
    render(
      <DocsDetail
        unit={overview}
        detail={detailOf([
          fieldsSection({ purpose: 'Charge customers.' }),
          section('In plain words', 'See fields.'),
        ])}
      />
    )
    expect(screen.getByText('Charge customers.')).toBeInTheDocument()
    expect(screen.queryByText('See fields.')).toBeNull()
  })

  it('renders only the field when the prose repeats it', () => {
    render(
      <DocsDetail
        unit={overview}
        detail={detailOf([
          fieldsSection({ purpose: 'Charge customers.' }),
          section('In plain words', 'charge `customers`'),
        ])}
      />
    )
    expect(screen.getAllByText(/charge/i)).toHaveLength(1)
  })

  it('renders no empty sections, and sections the template does not name come last', () => {
    render(
      <DocsDetail
        unit={overview}
        detail={detailOf([
          fieldsSection({ purpose: 'Charge customers.', boundaries: [] }),
          section('Boundaries', '{}'),
          section('Quickstart', ''),
          section('Glossary', 'Terms used here.'),
        ])}
      />
    )
    expect(screen.queryByRole('heading', { name: 'Boundaries' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Quickstart' })).toBeNull()
    const headings = screen
      .getAllByRole('heading', { level: 2 })
      .map((heading) => heading.textContent)
    expect(headings).toEqual(['In plain words', 'Glossary'])
  })

  it('lists only rendered blocks in the table of contents', () => {
    render(
      <DocsToc
        unit={overview}
        detail={detailOf([
          fieldsSection({ purpose: 'Charge customers.' }),
          section('Quickstart', 'See fields.'),
        ])}
      />
    )
    const links = within(
      screen.getByRole('navigation', { name: 'On this page' })
    ).getAllByRole('link')
    expect(links.map((link) => link.textContent)).toEqual(['In plain words'])
  })

  it('shows no audience line and no footer detail beyond the updated date', () => {
    render(
      <DocsDetail
        unit={overview}
        detail={detailOf([
          fieldsSection({ purpose: 'Charge customers.' }),
          section('Purpose', 'Details.', {
            provenance: {
              scope: 'orientation',
              reviewState: 'unreviewed',
            } as never,
          }),
        ])}
      />
    )
    expect(screen.queryByText(/Audience/)).toBeNull()
    expect(screen.queryByText(/Orientation/)).toBeNull()
    expect(screen.queryByText(/Not committed/)).toBeNull()
    expect(screen.getByText(/^Updated /)).toBeInTheDocument()
  })

  it('renders the tombstone and none of the sections for an archived page', () => {
    render(
      <DocsDetail
        unit={overview}
        detail={detailOf(
          [
            fieldsSection({ purpose: 'Charge customers.' }),
            section('Purpose', 'Details.'),
          ],
          { lifecycle: 'archived' }
        )}
      />
    )
    expect(
      screen.getByText(/^This page was archived on .+\.$/)
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Docs' })).toHaveAttribute(
      'href',
      '/projects/prj/docs'
    )
    expect(screen.queryByText('Charge customers.')).toBeNull()
    expect(screen.queryByText('Details.')).toBeNull()
  })
})

describe('About this page', () => {
  it('holds the publication label, review state and panels inside one collapsed block', () => {
    const detail = detailOf([
      section('Purpose', 'Details.', {
        provenance: {
          scope: 'orientation',
          reviewState: 'unreviewed',
        } as never,
      }),
    ])
    const { container } = render(
      <>
        <DocsDetail detail={detail} unit={null} />
        <DocsAboutPage detail={detail} base="/projects/prj/docs">
          <p>Why panel</p>
        </DocsAboutPage>
      </>
    )
    const block = container.querySelector('details')!
    expect(block).not.toHaveAttribute('open')
    expect(within(block).getByText('About this page')).toBeInTheDocument()
    expect(within(block).getByText('Why panel')).toBeInTheDocument()
    expect(within(block).getByText(/Orientation/)).toBeInTheDocument()
    // A reader's read carries no publication, so no label is guessed.
    expect(block).not.toHaveTextContent(/verification state/)
    expect(
      within(block).getByRole('link', { name: 'Revision history' })
    ).toBeInTheDocument()
    const article = container.querySelector('article')!
    expect(article).not.toHaveTextContent(/Orientation|Not committed|Why panel/)
  })
})

describe('About this page in words', () => {
  it('shows the last check date in words and each source once', () => {
    const sources = [
      { path: 'apps/billing-api/src/late-fees.ts', symbol: 'applyLateFee' },
      { path: 'apps/billing-api/src/late-fees.ts', symbol: 'applyLateFee' },
    ]
    const detail = detailOf([
      section('Rule', 'Applied nightly.', {
        verifiedAt: Date.UTC(2026, 10, 3, 12) / 1000,
        provenance: { ...provenance('code-derived'), sources },
      }),
    ])
    render(<DocsAboutPage detail={detail} base="/projects/prj/docs" />)
    expect(
      screen.getByText('Checked against the code on 3 November 2026')
    ).toBeInTheDocument()
    expect(
      screen.getAllByText('apps/billing-api/src/late-fees.ts · applyLateFee')
    ).toHaveLength(1)
  })
})

describe('hidden pages', () => {
  const navPage = (id: string, over: Record<string, unknown> = {}) => ({
    id,
    key: id,
    title: `Page ${id}`,
    summary: null,
    mode: 'reference',
    lifecycle: 'active',
    entityId: null,
    parentPageId: null,
    navigationOrder: null,
    unitKind: 'overview',
    unitKey: `overview:./${id}`,
    unitStatus: 'draft',
    ...over,
  })

  it('hides stubs, placeholder-only pages and pages without a published revision', () => {
    expect(
      isDocsPageHidden(detailOf([section('Purpose', 'See fields.')]), overview)
    ).toBe(true)
    expect(isDocsPageHidden(detailOf([fieldsSection({})]), overview)).toBe(true)
    expect(
      isDocsPageHidden(detailOf([section('Purpose', 'Real text.')]), {
        ...overview,
        status: 'stub',
      })
    ).toBe(true)
    expect(
      isDocsPageHidden(
        detailOf([section('Purpose', 'Real text.')], {
          publishedRevisionId: null,
        }),
        overview
      )
    ).toBe(true)
    expect(
      isDocsPageHidden(detailOf([section('Purpose', 'Real text.')]), overview)
    ).toBe(false)
  })

  it('leaves pages that are in no doc set menu out of search', async () => {
    mocks.pages.mockResolvedValue({
      error: null,
      data: [
        navPage('shown'),
        navPage('stub', { unitStatus: 'stub' }),
        navPage('empty'),
      ],
    })
    mocks.search.mockResolvedValue({
      error: null,
      data: {
        items: ['shown', 'stub', 'empty'].map((id) => ({
          pageId: id,
          pageKey: id,
          pageTitle: `Page ${id}`,
          sectionId: null,
          sectionKey: null,
          sectionTitle: null,
          match: 'title',
        })),
      },
    })
    render(
      await DocsSearchResults({
        orgId: 'o',
        projectId: 'prj',
        base: '/projects/prj/docs',
        query: 'p',
      })
    )
    expect(screen.getByRole('link', { name: 'Page shown' })).toBeInTheDocument()
    // An empty rendered page stays listed; opening it shows the empty state.
    expect(screen.getByRole('link', { name: 'Page empty' })).toBeInTheDocument()
    expect(screen.queryByText('Page stub')).toBeNull()
  })

  it('reads the catalog once, not one page at a time', async () => {
    mocks.pages.mockResolvedValue({
      error: null,
      data: [navPage('shown'), navPage('empty')],
    })
    mocks.search.mockResolvedValue({ error: null, data: { items: [] } })
    render(
      await DocsSearchResults({
        orgId: 'o2',
        projectId: 'prj2',
        base: '/projects/prj2/docs',
        query: 'p',
      })
    )
    expect(mocks.pageByKey).not.toHaveBeenCalled()
    expect(mocks.catalog).toHaveBeenCalledTimes(1)
  })
})

describe('Markdown', () => {
  it('builds one ## per block with the fields and prose and no placeholder text', () => {
    const detail = detailOf(
      [
        fieldsSection({
          purpose: 'Charge customers.',
          capabilities: ['Invoice', 'Refund'],
        }),
        section('In plain words', 'Why billing exists in detail.'),
        section('What it does', 'See fields.'),
        section('Quickstart', ''),
      ],
      { summary: 'How billing works.' }
    )
    const markdown = docsPageMarkdown(detail, overview)
    expect(markdown.match(/^## /gm)).toHaveLength(2)
    expect(markdown).toContain('# Billing overview')
    expect(markdown).toContain('How billing works.')
    expect(markdown).toContain('## In plain words')
    expect(markdown).toContain('Why billing exists in detail.')
    expect(markdown).toContain('- Invoice')
    expect(markdown).not.toContain('See fields.')
    expect(markdown).not.toContain('Structured fields')
  })
})
