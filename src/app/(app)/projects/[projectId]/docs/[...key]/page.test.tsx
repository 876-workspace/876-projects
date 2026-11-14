/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  pageByKey: vi.fn(),
  canAccess: vi.fn(),
}))
vi.mock('next/navigation', () => ({ notFound: vi.fn() }))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: async () => ({}),
  requireProjectsContext: async () => ({ orgId: 'org_1' }),
}))
vi.mock('@/lib/auth/access-context', () => ({ canAccess: mocks.canAccess }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { docs: { pageByKey: mocks.pageByKey } },
}))
vi.mock('../../_components/project-breadcrumb.js', () => ({
  ProjectBreadcrumb: () => null,
}))
vi.mock('../../_components/project-tabs.js', () => ({
  ProjectTabs: () => null,
}))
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
  DocsNavData: () => <nav aria-label="Docs pages" />,
  DocsPrevNext: () => null,
  DocsEntityRelations: () => null,
}))

const { default: Page } = await import('./page')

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
    publication: {
      boundary: 'run-completion',
      revision: null,
      evidence: { boundary: 'run-completion', runId: 'run_1' },
    },
    page: {
      id: 'pg_1',
      projectId: 'prj_1',
      key: 'billing/guide',
      title: 'Billing guide',
      summary: null,
      entityId: 'ent_1',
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

async function renderPage() {
  render(
    await Page({
      params: Promise.resolve({
        projectId: 'prj_1',
        key: ['billing', 'guide'],
      }),
    })
  )
}

beforeEach(() => {
  mocks.canAccess.mockReturnValue(true)
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Docs page route', () => {
  it('keeps sources, the publication label, review state and the Why panel inside the collapsed About block', async () => {
    mocks.pageByKey.mockResolvedValue({ data: detail(), error: null })
    await renderPage()
    const about = screen.getByText('About this page').closest('details')!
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
      screen.getByRole('navigation', { name: 'Breadcrumb' }),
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
      screen.getByRole('heading', { level: 1, name: 'Billing guide' })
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
})
