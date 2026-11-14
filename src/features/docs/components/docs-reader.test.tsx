/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DocsPageDetail, DocsSection } from '@876/projects/contracts'

import { docsPageMarkdown } from '../docs-markdown.js'
import { isDocsPageHidden } from '../docs-page-view.js'
import { DocsAboutPage } from './docs-about-page.js'
import {
  DocsDetail,
  DocsNavData,
  DocsSearchResults,
  DocsToc,
} from './docs-data.js'

const mocks = vi.hoisted(() => ({
  pages: vi.fn(),
  pageByKey: vi.fn(),
  search: vi.fn(),
  list: vi.fn(),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    docs: {
      pages: mocks.pages,
      pageByKey: mocks.pageByKey,
      search: mocks.search,
    },
    software: { list: mocks.list },
  },
}))
vi.mock('./docs-page-actions.js', () => ({
  DocsPageActions: () => null,
}))

beforeEach(() => {
  mocks.list.mockResolvedValue({ data: { data: [] }, error: null })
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

describe('DocsDetail blocks', () => {
  it('renders one Purpose block with the field and the prose when they differ', () => {
    render(
      <DocsDetail
        unit={overview}
        detail={detailOf([
          fieldsSection({ purpose: 'Charge customers.' }),
          section('Purpose', 'Why billing exists in detail.'),
        ])}
      />
    )
    expect(screen.getAllByRole('heading', { name: 'Purpose' })).toHaveLength(1)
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
          section('Purpose', 'See fields.'),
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
          section('Purpose', 'charge `customers`'),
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
    expect(headings).toEqual(['Purpose', 'Glossary'])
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
    expect(links.map((link) => link.textContent)).toEqual(['Purpose'])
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

  it('leaves them out of the menu and search, and groups unknown entities under Other pages', async () => {
    mocks.pages.mockResolvedValue({
      error: null,
      data: [
        navPage('shown', { entityId: 'gone' }),
        navPage('stub', { unitStatus: 'stub' }),
        navPage('empty'),
      ],
    })
    mocks.pageByKey.mockImplementation(
      async (_o: string, _p: string, key: string) => ({
        error: null,
        data:
          key === 'shown'
            ? detailOf([section('Purpose', 'Real text.')], { id: 'shown', key })
            : detailOf([section('Purpose', 'See fields.')], {
                id: 'empty',
                key,
              }),
      })
    )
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
    const base = '/projects/prj/docs'
    const nav = render(
      await DocsNavData({ orgId: 'o', projectId: 'prj', base })
    )
    expect(nav.getByText('Other pages')).toBeInTheDocument()
    expect(nav.getByRole('link', { name: 'Page shown' })).toBeInTheDocument()
    expect(nav.queryByText('Page stub')).toBeNull()
    expect(nav.queryByText('Page empty')).toBeNull()
    expect(nav.queryByText(/overview:|\.\//)).toBeNull()
    cleanup()
    render(
      await DocsSearchResults({
        orgId: 'o',
        projectId: 'prj',
        base,
        query: 'p',
      })
    )
    expect(screen.getByRole('link', { name: 'Page shown' })).toBeInTheDocument()
    expect(screen.queryByText('Page stub')).toBeNull()
    expect(screen.queryByText('Page empty')).toBeNull()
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
        section('Purpose', 'Why billing exists in detail.'),
        section('Capabilities', 'See fields.'),
        section('Quickstart', ''),
      ],
      { summary: 'How billing works.' }
    )
    const markdown = docsPageMarkdown(detail, overview)
    expect(markdown.match(/^## /gm)).toHaveLength(2)
    expect(markdown).toContain('# Billing overview')
    expect(markdown).toContain('How billing works.')
    expect(markdown).toContain('## Purpose')
    expect(markdown).toContain('Why billing exists in detail.')
    expect(markdown).toContain('- Invoice')
    expect(markdown).not.toContain('See fields.')
    expect(markdown).not.toContain('Structured fields')
  })
})
