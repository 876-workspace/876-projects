/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  pageByKey: vi.fn(),
  catalog: vi.fn(),
  setMenu: vi.fn(),
  canAccess: vi.fn(),
  relations: vi.fn(),
  pages: vi.fn(),
  featureLinks: vi.fn(),
  glossaryTerms: vi.fn(),
  publications: vi.fn(),
  redirect: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  notFound: vi.fn(),
  redirect: mocks.redirect,
}))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: async () => ({}),
  requireProjectsContext: async () => ({ orgId: 'org_1' }),
}))
vi.mock('@/lib/auth/access-context', () => ({ canAccess: mocks.canAccess }))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    knowledge: { glossaryTerms: { list: mocks.glossaryTerms } },
    docs: {
      pageByKey: mocks.pageByKey,
      catalog: mocks.catalog,
      setMenu: mocks.setMenu,
      pages: mocks.pages,
      publications: { list: mocks.publications },
    },
  },
}))
vi.mock('../../_components/project-breadcrumb.js', () => ({
  ProjectBreadcrumb: () => <p>Project breadcrumb marker</p>,
}))
vi.mock('../../_components/project-tabs.js', () => ({
  ProjectTabs: () => <p>Project tabs marker</p>,
}))

/** The reader header's location links and set switcher (D03). */
function readerHeader() {
  const location = screen.getByRole('navigation', { name: 'Docs location' })
  return {
    location,
    links: within(location)
      .getAllByRole('link')
      .map((link) => link.textContent),
    sets: within(location).queryByRole('list', { name: 'Publications' }),
  }
}
// Async server components that read other services are replaced by markers;
// everything else on the page is the real component.
vi.mock('@/features/docs/components/docs-why-data', () => ({
  DocsWhyData: () => <p>Why panel marker</p>,
}))
vi.mock('@/features/docs/components/docs-sources', () => ({
  DocsSources: () => <p>Sources marker</p>,
}))
vi.mock('@/features/projects/docs/project-docs-readiness-data', () => ({
  DocsPageProvenanceData: () => <p>Traces marker</p>,
}))
vi.mock('@/features/docs/components/docs-data', async (importActual) => ({
  ...(await importActual<
    typeof import('@/features/docs/components/docs-data')
  >()),
  DocsEntityRelations: (props: { entityId: string }) => {
    mocks.relations(props)
    return null
  },
}))
vi.mock(
  '@/features/docs/components/docs-feature-links',
  async (importActual) => ({
    ...(await importActual<
      typeof import('@/features/docs/components/docs-feature-links')
    >()),
    DocsFeatureLinksData: (props: unknown) => {
      mocks.featureLinks(props)
      return null
    },
  })
)

const { default: Page, generateMetadata } = await import('./page')

import {
  catalogFixture,
  guidesSet,
  menuFixture,
  placementFixture,
} from '@/features/docs/docs-catalog-fixtures'

function section(title: string, bodyMarkdown: string, provenance?: unknown) {
  const key = title.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  return {
    object: 'projects.docs-section',
    id: `sec_${key}`,
    key,
    title,
    bodyMarkdown,
    provenance,
    verifiedAt: null,
  }
}

function detail(page: Record<string, unknown> = {}) {
  return {
    object: 'projects.docs-page-detail',
    placement: placementFixture(),
    approval: {
      awaiting: false,
      since: null,
      approvedBy: null,
      approvedAt: null,
    },
    publication: {
      boundary: 'run-completion',
      revision: null,
      evidence: { boundary: 'run-completion', runId: 'run_1' },
    },
    page: {
      id: 'pg_issues',
      projectId: 'prj_1',
      key: 'projects-api/issues',
      title: 'Billing guide',
      summary: null,
      entityId: 'ent_1',
      visibility: 'internal',
      lifecycle: 'active',
      audience: 'developer',
      publishedRevisionId: 'rev_1',
      updatedAt: 1_700_000_000,
      ...page,
    },
    sections: [
      section('Glossary', 'Terms used here.', {
        scope: 'orientation',
        reviewState: 'unreviewed',
      }),
      section('Limits', 'Known limits.'),
    ],
    parents: [],
  }
}

function publicationFixture(
  kind: string,
  slug: string,
  title: string,
  position: number
) {
  return {
    object: 'projects.docs-publication',
    id: `dpbk_${kind}`,
    projectId: 'prj_1',
    kind,
    title,
    slug,
    description: null,
    subjectEntityId: null,
    visibility: 'internal',
    profile: 'stripe',
    position,
    pageCount: 3,
    createdAt: 1,
    updatedAt: 1,
  }
}
const PUBLICATIONS = [
  publicationFixture('overview', 'overview', 'Overview', 0),
  publicationFixture(
    'api-reference',
    'projects-api-reference',
    'Projects API reference',
    4
  ),
]

async function renderPage() {
  render(
    await Page({
      params: Promise.resolve({
        projectId: 'prj_1',
        publicationSlug: 'projects-api-reference',
        key: ['projects-api', 'issues'],
      }),
    })
  )
}

beforeEach(() => {
  mocks.glossaryTerms.mockResolvedValue({
    data: { data: [], has_more: false },
    error: null,
  })
  mocks.canAccess.mockReturnValue(true)
  mocks.catalog.mockResolvedValue({ data: catalogFixture(), error: null })
  mocks.publications.mockResolvedValue({
    data: { object: 'list', data: PUBLICATIONS, missing: [] },
    error: null,
  })
  mocks.setMenu.mockResolvedValue({ data: menuFixture(), error: null })
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Docs page route', () => {
  it('streams the published rule references into a feature page without blocking its purpose', async () => {
    const rule = {
      ...detail({
        id: 'rule',
        key: 'rules/date',
        title: 'Invoice date',
        unitKind: 'business-rule',
        unitKey: 'business-rule:date',
        unitStatus: 'verified',
        entityId: null,
      }),
      sections: [
        section(
          'Structured fields',
          JSON.stringify({ rule: 'Invoices have a date.', status: 'specified' })
        ),
      ].map((entry) => ({ ...entry, key: 'fields' })),
    }
    const feature = {
      ...detail({
        unitKind: 'feature',
        unitKey: 'feature:invoices',
        unitStatus: 'verified',
      }),
      sections: [
        section(
          'Structured fields',
          JSON.stringify({
            purpose: 'Create an invoice.',
            entryPoints: 'POST /invoices',
            businessRules: ['business-rule:date'],
          })
        ),
      ].map((entry) => ({ ...entry, key: 'fields' })),
    }
    mocks.pageByKey.mockImplementation(async (_org, _project, key) => ({
      data: key === 'rules/date' ? rule : feature,
      error: null,
    }))
    mocks.pages.mockResolvedValue({ data: [rule.page], error: null })
    await renderPage()
    expect(screen.getByText('Create an invoice.')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'The rules it follows' })
    ).toBeInTheDocument()
    const props = mocks.featureLinks.mock.calls[0][0]
    expect(props).toMatchObject({
      name: 'businessRules',
      keys: ['business-rule:date'],
      base: '/projects/prj_1/docs/projects-api-reference',
    })
    expect((await props.references).get('business-rule:date')).toMatchObject({
      title: 'Invoice date',
      rule: 'Invoices have a date.',
      status: 'specified',
      pageKey: 'rules/date',
    })
    expect(mocks.pageByKey).toHaveBeenCalledWith('org_1', 'prj_1', 'rules/date')
  })

  it('keeps sources, the publication label, review state and the Why panel inside the collapsed About block', async () => {
    mocks.pageByKey.mockResolvedValue({ data: detail(), error: null })
    await renderPage()
    const about = screen.getByText('About Billing guide').closest('details')!
    expect(about).not.toHaveAttribute('open')
    for (const text of [
      'Sources marker',
      'Why panel marker',
      'Traces marker',
      /Completed Run · Not committed/,
      /Orientation — unreviewed/,
    ])
      expect(within(about).getByText(text)).toBeInTheDocument()
    expect(
      within(about).getByRole('link', { name: 'Revision history' })
    ).toBeInTheDocument()

    // Nothing outside the block shows any of it.
    const article = screen.getByRole('article')
    const outside = [
      article,
      screen.getByRole('navigation', { name: 'Docs location' }),
    ]
    for (const element of outside)
      expect(element).not.toHaveTextContent(
        /Orientation|Not committed|Sources marker|Why panel marker|Traces marker/
      )
    expect(screen.getAllByText(/Sources marker/)).toHaveLength(1)
    expect(screen.getAllByText(/Why panel marker/)).toHaveLength(1)
    expect(document.body.textContent?.match(/Orientation/g)).toHaveLength(1)
    expect(document.body.textContent?.match(/Not committed/g)).toHaveLength(1)

    // The footer shows only the updated date.
    const footer = article.querySelector('footer')!
    expect(footer.textContent).toMatch(/^Updated [A-Z][a-z]{2} \d{1,2}, \d{4}$/)
  })

  it('leaves out the sources panel for readers who cannot maintain', async () => {
    mocks.canAccess.mockReturnValue(false)
    mocks.pageByKey.mockResolvedValue({ data: detail(), error: null })
    await renderPage()
    expect(screen.queryByText('Sources marker')).toBeNull()
    expect(screen.getByText('Why panel marker')).toBeInTheDocument()
  })

  it('shows the tombstone for an archived page and none of its sections or panels', async () => {
    mocks.pageByKey.mockResolvedValue({
      data: detail({ lifecycle: 'archived' }),
      error: null,
    })
    await renderPage()
    expect(
      // A maintainer sees the status dot inside the title (D04).
      screen.getByRole('heading', { level: 1, name: /^Billing guide/ })
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        /^This page was archived on [A-Z][a-z]{2} \d{1,2}, \d{4}\.$/
      )
    ).toBeInTheDocument()
    const article = screen.getByRole('article')
    expect(within(article).getByRole('link', { name: 'Docs' })).toHaveAttribute(
      'href',
      '/projects/prj_1/docs'
    )
    for (const text of [
      'Terms used here.',
      'Known limits.',
      'Glossary',
      'Limits',
      'About this page',
      'Why panel marker',
      'Sources marker',
      'Traces marker',
      'Copy as Markdown',
    ])
      expect(screen.queryByText(text)).toBeNull()
  })

  it('reads in reader mode: one header with the set switcher, no Project frame, and the menu item current (D03)', async () => {
    mocks.pageByKey.mockResolvedValue({ data: detail(), error: null })
    await renderPage()
    expect(mocks.setMenu).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'api-reference',
      { product: 'projects-api' }
    )
    expect(screen.queryByText('Project tabs marker')).toBeNull()
    expect(screen.queryByText('Project breadcrumb marker')).toBeNull()
    expect(screen.queryByRole('navigation', { name: 'Breadcrumb' })).toBeNull()
    const header = readerHeader()
    // Products have no pages of their own any more (D02).
    expect(header.links.slice(0, 2)).toEqual(['Docs', 'PROJ'])
    expect(header.sets).not.toBeNull()
    expect(
      within(header.sets!).getByRole('link', {
        name: 'Projects API reference',
      })
    ).toHaveAttribute('aria-current', 'page')
    expect(
      within(header.sets!).getByRole('link', { name: 'Overview' })
    ).not.toHaveAttribute('aria-current')
    expect(screen.getByRole('link', { name: 'Maintain' })).toHaveAttribute(
      'href',
      '/projects/prj_1/docs/maintain'
    )
    const menus = screen.getAllByRole('navigation', {
      name: 'API reference pages',
    })
    for (const menu of menus)
      expect(
        within(menu).getByRole('link', { name: 'The Issue object' })
      ).toHaveAttribute('aria-current', 'page')
  })

  it('shows Maintain in the header only to maintainers (D04)', async () => {
    mocks.canAccess.mockReturnValue(false)
    mocks.pageByKey.mockResolvedValue({ data: detail(), error: null })
    await renderPage()
    expect(screen.queryByRole('link', { name: 'Maintain' })).toBeNull()
  })

  it('shows the status dot beside the title to maintainers only (D04)', async () => {
    mocks.pageByKey.mockResolvedValue({ data: detail(), error: null })
    await renderPage()
    const title = screen.getByRole('heading', { level: 1 })
    expect(
      within(title).getByTestId('docs-status-dot').getAttribute('href')
    ).toMatch(/^\/projects\/prj_1\/docs\/maintain/)
    cleanup()

    mocks.canAccess.mockReturnValue(false)
    await renderPage()
    expect(screen.queryByTestId('docs-status-dot')).toBeNull()
  })

  it('uses three panes for a reference set', async () => {
    mocks.pageByKey.mockResolvedValue({ data: detail(), error: null })
    const { container } = render(
      await Page({
        params: Promise.resolve({
          projectId: 'prj_1',
          publicationSlug: 'projects-api-reference',
          key: ['projects-api', 'issues'],
        }),
      })
    )
    expect(
      container
        .querySelector('[data-docs-shell]')
        ?.getAttribute('data-docs-shell')
    ).toBe('reference')
  })

  it('follows the set menu for previous and next on non-continuous sets', async () => {
    mocks.pageByKey.mockResolvedValue({
      data: {
        ...detail({ key: 'guides/start', id: 'pg_start' }),
        placement: placementFixture({
          product: null,
          set: { key: 'guides', label: 'Guides', reference: false },
        }),
      },
      error: null,
    })
    mocks.catalog.mockResolvedValue({
      data: catalogFixture({ products: [], projectSets: [guidesSet] }),
      error: null,
    })
    mocks.setMenu.mockResolvedValue({
      data: menuFixture({
        product: null,
        set: { key: 'guides', label: 'Guides', reference: false },
        groups: [
          {
            key: 'general',
            title: 'General',
            items: [
              {
                pageId: 'pg_start',
                pageKey: 'guides/start',
                title: 'Getting started',
                summary: null,
                anchor: null,
                operation: null,
                method: null,
                depth: 0,
              },
              {
                pageId: 'pg_next',
                pageKey: 'guides/next',
                title: 'Next steps',
                summary: null,
                anchor: null,
                operation: null,
                method: null,
                depth: 0,
              },
            ],
          },
        ],
      }),
      error: null,
    })
    mocks.publications.mockResolvedValue({
      data: {
        object: 'list',
        data: [publicationFixture('guides', 'guides', 'Guides', 2)],
        missing: [],
      },
      error: null,
    })
    render(
      await Page({
        params: Promise.resolve({
          projectId: 'prj_1',
          publicationSlug: 'guides',
          key: ['guides', 'start'],
        }),
      })
    )
    const nav = screen.getByRole('navigation', {
      name: 'Previous and next page',
    })
    // Links stay inside the publication being read (D02).
    expect(within(nav).getByRole('link', { name: /Next/ })).toHaveAttribute(
      'href',
      '/projects/prj_1/docs/guides/guides/next'
    )
    expect(within(nav).queryByRole('link', { name: /Previous/ })).toBeNull()
  })

  it("shows a three-part breadcrumb and the Project's set tabs for a Project page", async () => {
    mocks.pageByKey.mockResolvedValue({
      data: {
        ...detail({ key: 'self-hosting', id: 'pg_self' }),
        placement: placementFixture({
          product: null,
          set: { key: 'guides', label: 'Guides', reference: false },
        }),
      },
      error: null,
    })
    mocks.catalog.mockResolvedValue({
      data: catalogFixture({ products: [], projectSets: [guidesSet] }),
      error: null,
    })
    mocks.setMenu.mockResolvedValue({
      data: menuFixture({
        product: null,
        set: { key: 'guides', label: 'Guides', reference: false },
        groups: [
          {
            key: 'general',
            title: 'General',
            items: [
              {
                pageId: 'pg_self',
                pageKey: 'self-hosting',
                title: 'Self-hosting',
                summary: null,
                anchor: null,
                operation: null,
                method: null,
                depth: 0,
              },
            ],
          },
        ],
      }),
      error: null,
    })
    mocks.publications.mockResolvedValue({
      data: {
        object: 'list',
        data: [publicationFixture('guides', 'guides', 'Guides', 2)],
        missing: [],
      },
      error: null,
    })
    render(
      await Page({
        params: Promise.resolve({
          projectId: 'prj_1',
          publicationSlug: 'guides',
          key: ['self-hosting'],
        }),
      })
    )
    expect(mocks.setMenu).toHaveBeenCalledWith('org_1', 'prj_1', 'guides', {})
    const header = readerHeader()
    expect(header.links).toEqual(['Docs', 'PROJ'])
    // One publication: a plain label, no switcher.
    expect(header.sets).toBeNull()
    expect(within(header.location).getByText('Guides')).toHaveAttribute(
      'aria-current',
      'page'
    )
    expect(
      screen
        .getAllByRole('navigation', { name: 'Guides pages' })[0]
        ?.closest('[data-docs-shell]')
        ?.getAttribute('data-docs-shell')
    ).toBe('guide')
  })

  it('keeps its own menu and asks for related entities when the page relates to another product', async () => {
    mocks.pageByKey.mockResolvedValue({
      data: detail({ entityId: 'ent_web' }),
      error: null,
    })
    await renderPage()
    expect(mocks.relations).toHaveBeenCalledWith(
      expect.objectContaining({ entityId: 'ent_web' })
    )
    const [menu] = screen.getAllByRole('navigation', {
      name: 'API reference pages',
    })
    expect(
      within(menu!)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href'))
    ).toEqual([
      '/projects/prj_1/docs/projects-api-reference/projects-api/issues',
      '/projects/prj_1/docs/projects-api-reference/projects-api/issues#issues-create',
      '/projects/prj_1/docs/projects-api-reference/projects-api/goals',
    ])
  })

  it('renders without tabs or menu for a page readers cannot place', async () => {
    mocks.pageByKey.mockResolvedValue({
      data: { ...detail(), placement: null },
      error: null,
    })
    render(
      await Page({
        params: Promise.resolve({
          projectId: 'prj_1',
          publicationSlug: 'pages',
          key: ['projects-api', 'issues'],
        }),
      })
    )
    expect(mocks.setMenu).not.toHaveBeenCalled()
    const header = readerHeader()
    expect(header.sets).toBeNull()
    expect(header.links).toEqual(['Docs', 'Project'])
  })

  it('SSR-renders a 3-section continuous window [target, next_1, next_2] for reference sets', async () => {
    const pagesByKey: Record<string, ReturnType<typeof detail>> = {
      'projects-api/issues': detail({
        id: 'pg_issues',
        key: 'projects-api/issues',
        title: 'The Issue object',
      }),
      'projects-api/goals': detail({
        id: 'pg_goals',
        key: 'projects-api/goals',
        title: 'The Goal object',
      }),
      'projects-api/cycles': detail({
        id: 'pg_cycles',
        key: 'projects-api/cycles',
        title: 'The Cycle object',
      }),
      'projects-api/runs': detail({
        id: 'pg_runs',
        key: 'projects-api/runs',
        title: 'The Run object',
      }),
    }
    mocks.pageByKey.mockImplementation(async (_org, _project, key) => ({
      data: pagesByKey[key],
      error: null,
    }))
    mocks.setMenu.mockResolvedValue({
      data: menuFixture({
        groups: [
          {
            key: 'core',
            title: 'Core',
            items: [
              {
                pageId: 'pg_issues',
                pageKey: 'projects-api/issues',
                title: 'The Issue object',
                summary: null,
                anchor: null,
                operation: 'object',
                method: null,
                depth: 0,
              },
              {
                pageId: 'pg_goals',
                pageKey: 'projects-api/goals',
                title: 'The Goal object',
                summary: null,
                anchor: null,
                operation: 'object',
                method: null,
                depth: 0,
              },
              {
                pageId: 'pg_cycles',
                pageKey: 'projects-api/cycles',
                title: 'The Cycle object',
                summary: null,
                anchor: null,
                operation: 'object',
                method: null,
                depth: 0,
              },
              {
                pageId: 'pg_runs',
                pageKey: 'projects-api/runs',
                title: 'The Run object',
                summary: null,
                anchor: null,
                operation: 'object',
                method: null,
                depth: 0,
              },
            ],
          },
        ],
      }),
      error: null,
    })

    const { container } = render(
      await Page({
        params: Promise.resolve({
          projectId: 'prj_1',
          publicationSlug: 'projects-api-reference',
          key: ['projects-api', 'issues'],
        }),
      })
    )

    expect(
      container.querySelector('[data-type="multi-page-reference"]')
    ).toBeInTheDocument()
    expect(
      [...container.querySelectorAll('[data-section-key]')].map((el) =>
        el.getAttribute('data-section-key')
      )
    ).toEqual([
      'projects-api/issues',
      'projects-api/goals',
      'projects-api/cycles',
    ])
    // The 4th page is in the left menu but outside the initial 3-section SSR window.
    expect(screen.getAllByText('The Run object').length).toBeGreaterThanOrEqual(
      1
    )
    expect(
      container.querySelector('[data-section-key="projects-api/runs"]')
    ).toBeNull()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(
      screen.getByRole('heading', { level: 1, name: /^The Issue object/ })
    ).toBeInTheDocument()
    // Continuous mode omits redundant prev/next links and labels the collapsed footer with the target page title.
    expect(
      screen.queryByRole('navigation', { name: 'Previous and next page' })
    ).toBeNull()
    const aboutFooter = screen
      .getByText('About The Issue object')
      .closest('details')!
    expect(aboutFooter).toBeInTheDocument()
    expect(aboutFooter).not.toHaveAttribute('open')

    // Standalone deep-link metadata still titles the page cleanly.
    expect(
      await generateMetadata({
        params: Promise.resolve({
          projectId: 'prj_1',
          publicationSlug: 'pages',
          key: ['projects-api', 'goals'],
        }),
      })
    ).toEqual({ title: 'The Goal object · Docs' })
  })

  it('marks the first TOC section aria-current="location" on guide pages without JS', async () => {
    mocks.pageByKey.mockResolvedValue({
      data: {
        ...detail({ key: 'self-hosting', id: 'pg_self' }),
        placement: placementFixture({
          product: null,
          set: { key: 'guides', label: 'Guides', reference: false },
        }),
      },
      error: null,
    })
    mocks.catalog.mockResolvedValue({
      data: catalogFixture({ products: [], projectSets: [guidesSet] }),
      error: null,
    })
    mocks.setMenu.mockResolvedValue({
      data: menuFixture({
        product: null,
        set: { key: 'guides', label: 'Guides', reference: false },
        groups: [
          {
            key: 'general',
            title: 'General',
            items: [
              {
                pageId: 'pg_self',
                pageKey: 'self-hosting',
                title: 'Self-hosting',
                summary: null,
                anchor: null,
                operation: null,
                method: null,
                depth: 0,
              },
            ],
          },
        ],
      }),
      error: null,
    })
    render(
      await Page({
        params: Promise.resolve({
          projectId: 'prj_1',
          publicationSlug: 'projects-api-reference',
          key: ['self-hosting'],
        }),
      })
    )
    const tocs = screen.getAllByRole('navigation', { name: 'On this page' })
    for (const toc of tocs) {
      expect(
        within(toc).getByRole('link', { name: 'Glossary' })
      ).toHaveAttribute('aria-current', 'location')
      expect(
        within(toc).getByRole('link', { name: 'Limits' })
      ).not.toHaveAttribute('aria-current')
    }
  })

  it('honours ?view=built on first server render via DocsLayerProvider (F02)', async () => {
    const markdocBody = [
      '{% under-the-hood title="Under the hood" targetEntity="module:apps/api/invoices" %}',
      'Acquires an organization sequence lock.',
      '{% /under-the-hood %}',
    ].join('\n')
    mocks.pageByKey.mockResolvedValue({
      data: {
        ...detail({
          key: 'self-hosting',
          id: 'pg_self',
          entityId: null,
        }),
        placement: placementFixture({
          product: null,
          set: { key: 'guides', label: 'Guides', reference: false },
        }),
        sections: [section('Overview', markdocBody)],
      },
      error: null,
    })
    mocks.catalog.mockResolvedValue({
      data: catalogFixture({ products: [], projectSets: [guidesSet] }),
      error: null,
    })
    mocks.setMenu.mockResolvedValue({
      data: menuFixture({
        product: null,
        set: { key: 'guides', label: 'Guides', reference: false },
      }),
      error: null,
    })

    const html = renderToStaticMarkup(
      await Page({
        params: Promise.resolve({
          projectId: 'prj_1',
          publicationSlug: 'projects-api-reference',
          key: ['self-hosting'],
        }),
        searchParams: Promise.resolve({ view: 'built' }),
      })
    )
    expect(html).toContain('data-layer-mode="built"')
    expect(html).toMatch(/<details[^>]*\bopen=""[^>]*data-layer-state="open"/)
  })
})
