/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  pageByKey: vi.fn(),
  catalog: vi.fn(),
  setMenu: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND')
  },
}))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: async () => ({}),
  requireProjectsContext: async () => ({ orgId: 'org_1' }),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    docs: {
      pageByKey: mocks.pageByKey,
      catalog: mocks.catalog,
      setMenu: mocks.setMenu,
    },
  },
}))
vi.mock('../../../_components/project-breadcrumb.js', () => ({
  ProjectBreadcrumb: () => null,
}))
vi.mock('../../../_components/project-tabs.js', () => ({
  ProjectTabs: () => null,
}))
vi.mock('@/features/docs/components/docs-page-actions', () => ({
  DocsPageActions: () => null,
}))

const { default: Page, generateMetadata } = await import('./page')

import {
  catalogFixture,
  menuFixture,
} from '@/features/docs/docs-catalog-fixtures'

function overviewDetail() {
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
      id: 'pg_overview',
      projectId: 'prj_1',
      key: 'projects-api/overview',
      title: 'Projects API overview',
      summary: 'What the API does.',
      visibility: 'internal',
      lifecycle: 'active',
      publishedRevisionId: 'rev_1',
      updatedAt: 1_700_000_000,
    },
    sections: [
      {
        object: 'projects.docs-section',
        id: 'sec_purpose',
        key: 'purpose',
        title: 'Purpose',
        bodyMarkdown: 'Reads and writes Issues.',
        verifiedAt: null,
      },
    ],
    parents: [],
  }
}

function render_(productKey = 'projects-api') {
  return Page({
    params: Promise.resolve({ projectId: 'prj_1', productKey }),
  })
}

beforeEach(() => {
  mocks.catalog.mockResolvedValue({ data: catalogFixture(), error: null })
  mocks.pageByKey.mockResolvedValue({ data: overviewDetail(), error: null })
  mocks.setMenu.mockResolvedValue({
    data: menuFixture({
      set: { key: 'overview', label: 'Overview', reference: false },
    }),
    error: null,
  })
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Product page', () => {
  it('renders the overview page in place under the reader header, Overview first and current (D03)', async () => {
    render(await render_())
    expect(
      screen.getByRole('heading', { level: 1, name: 'Projects API' })
    ).toBeInTheDocument()
    const location = screen.getByRole('navigation', { name: 'Docs location' })
    const tabs = within(location).getByRole('list', { name: 'Doc sets' })
    expect(
      within(tabs)
        .getAllByRole('link')
        .map((link) => link.textContent)
    ).toEqual(['Overview', 'Guides', 'API reference'])
    expect(
      within(tabs).getByRole('link', { name: 'Overview' })
    ).toHaveAttribute('aria-current', 'page')
    expect(mocks.pageByKey).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'projects-api/overview'
    )
    // The overview page's own title and section render in the article.
    const article = screen.getByRole('article')
    expect(
      within(article).getByRole('heading', {
        level: 1,
        name: 'Projects API overview',
      })
    ).toBeInTheDocument()
    expect(
      within(article).getByText('Reads and writes Issues.')
    ).toBeInTheDocument()
    expect(
      within(location)
        .getAllByRole('link')
        .slice(0, 2)
        .map((link) => link.textContent)
    ).toEqual(['Docs', 'Projects API'])
    expect(screen.queryByRole('navigation', { name: 'Breadcrumb' })).toBeNull()
  })

  it('lists the product sets without page counts when there is no overview page', async () => {
    const base = catalogFixture()
    mocks.catalog.mockResolvedValue({
      data: catalogFixture({
        products: [
          {
            ...base.products[0]!,
            overviewPageKey: null,
            sets: base.products[0]!.sets.filter(
              (set) => set.key !== 'overview'
            ),
          },
        ],
      }),
      error: null,
    })
    render(await render_())
    expect(mocks.pageByKey).not.toHaveBeenCalled()
    const list = screen.getByRole('region', { name: 'Doc sets' })
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent)
    ).toEqual(['Guides', 'API reference'])
    expect(
      within(list).getByRole('link', { name: 'API reference' })
    ).toHaveAttribute(
      'href',
      '/projects/prj_1/docs/products/projects-api/api-reference'
    )
  })

  it('lists the product sets when the overview lookup returns no data', async () => {
    mocks.pageByKey.mockResolvedValue({
      data: null,
      error: { code: 'projects/not-found', message: 'Page not found.' },
    })

    render(await render_())

    expect(screen.queryByRole('article')).not.toBeInTheDocument()
    expect(
      within(screen.getByRole('region', { name: 'Doc sets' })).getByRole(
        'link',
        { name: 'API reference' }
      )
    ).toHaveAttribute(
      'href',
      '/projects/prj_1/docs/products/projects-api/api-reference'
    )
  })

  it('is not found for an unknown product', async () => {
    await expect(render_('nope')).rejects.toThrow('NEXT_NOT_FOUND')
  })

  it('titles the page {product} · Docs', async () => {
    expect(
      await generateMetadata({
        params: Promise.resolve({
          projectId: 'prj_1',
          productKey: 'projects-api',
        }),
      })
    ).toEqual({ title: 'Projects API · Docs' })
  })
})
