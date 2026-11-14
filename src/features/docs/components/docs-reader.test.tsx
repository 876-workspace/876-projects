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

describe('DocsDetail trust', () => {
  it('reads stored unit status and places one trust line directly below the title, above plain words', () => {
    const { container } = render(
      <DocsDetail
        detail={detailOf([fieldsSection({ purpose: 'Charge customers.' })], {
          unitKind: 'overview',
          unitKey: 'overview:./billing',
          unitStatus: 'draft',
        })}
      />
    )
    const line = screen.getByTestId('docs-trust-line')
    expect(line).toHaveTextContent('Not yet checked against the code')
    expect(
      container.querySelector('h1')?.parentElement?.nextElementSibling
    ).toBe(line)
    expect(
      line.compareDocumentPosition(screen.getByText('Charge customers.'))
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('uses the last verification evidence, never page updates or provenance creation time', () => {
    const detail = detailOf(
      [
        section('In plain words', 'Charge customers.', {
          provenance: provenance('code-derived'),
          verifiedAt: 1_600_000_000,
        }),
      ],
      { updatedAt: 1_800_000_000 }
    )
    detail.publication = {
      boundary: 'provider-merge',
      revision: 'checked-revision',
      evidence: { boundary: 'provider-merge', observedAt: 1_700_000_000 },
    }
    const { container, rerender } = render(
      <DocsDetail detail={detail} unit={{ ...overview, status: 'verified' }} />
    )
    expect(container.querySelector('time')).toHaveAttribute(
      'dateTime',
      new Date(1_700_000_000 * 1000).toISOString()
    )
    detail.sections[0]!.verifiedAt = 1_750_000_000
    rerender(
      <DocsDetail detail={detail} unit={{ ...overview, status: 'verified' }} />
    )
    expect(container.querySelector('time')).toHaveAttribute(
      'dateTime',
      new Date(1_750_000_000 * 1000).toISOString()
    )
    expect(screen.queryByText('Written from indirect evidence')).toBeNull()
  })

  it('replaces the older freshness warning on a stale unit page', () => {
    render(
      <DocsDetail
        unit={{ ...overview, status: 'stale' }}
        detail={detailOf([
          section('In plain words', 'Charge customers.', {
            possiblyStale: true,
          }),
        ])}
      />
    )
    expect(
      screen.getAllByText('The code changed after this page was checked')
    ).toHaveLength(1)
    expect(screen.queryByText('Needs attention')).toBeNull()
    expect(
      screen.queryByText(
        'The software has changed since this documentation was verified.'
      )
    ).toBeNull()
  })

  it('marks inferred template prose and extra sections beside their headings, leaving observed sections unmarked', () => {
    render(
      <DocsDetail
        unit={overview}
        detail={detailOf([
          section('In plain words', 'Charge customers.', {
            provenance: provenance('agent-inferred'),
          }),
          section('Glossary', 'Terms used here.', {
            provenance: provenance('agent-inferred'),
          }),
          section('Quickstart', 'Details.', {
            provenance: provenance('code-derived'),
          }),
        ])}
      />
    )
    expect(
      within(screen.getByTestId('docs-trust-line')).getByText(
        'Written from indirect evidence'
      )
    ).toBeInTheDocument()
    for (const name of ['In plain words', 'Glossary']) {
      const heading = screen.getByRole('heading', {
        name: `${name} · Written from indirect evidence`,
      })
      expect(
        within(heading).getByText('Written from indirect evidence')
      ).toBeInTheDocument()
    }
    expect(
      screen.getByRole('heading', { name: 'Quickstart' })
    ).not.toHaveTextContent('Written from indirect evidence')
  })

  it('marks every rendered group of inferred structured fields at its local heading', () => {
    const fields = fieldsSection({
      purpose: 'Charge customers.',
      capabilities: ['Invoice', 'Refund'],
    })
    fields.provenance = provenance('agent-inferred')
    render(<DocsDetail unit={overview} detail={detailOf([fields])} />)
    for (const name of ['In plain words', 'What it does']) {
      expect(
        screen.getByRole('heading', {
          name: `${name} · Written from indirect evidence`,
        })
      ).toBeInTheDocument()
    }
  })

  it('reads the undefined rule status from the structured fields', () => {
    render(
      <DocsDetail
        unit={{ ...overview, kind: 'business-rule' }}
        detail={detailOf([
          fieldsSection({ purpose: 'Charge customers.', status: 'undefined' }),
        ])}
      />
    )
    expect(
      within(screen.getByTestId('docs-trust-line')).getByText(
        'Nobody decided this'
      )
    ).toBeInTheDocument()
  })

  it('keeps the trust line directly under the title on archived unit pages', () => {
    const { container } = render(
      <DocsDetail
        unit={overview}
        detail={detailOf([], { lifecycle: 'archived' })}
      />
    )
    expect(container.querySelector('h1')?.nextElementSibling).toBe(
      screen.getByTestId('docs-trust-line')
    )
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
    expect(
      within(block).getByText(/Unknown verification state/)
    ).toBeInTheDocument()
    expect(
      within(block).getByRole('link', { name: 'Revision history' })
    ).toBeInTheDocument()
    const article = container.querySelector('article')!
    expect(article).not.toHaveTextContent(/Orientation|Not committed|Why panel/)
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
