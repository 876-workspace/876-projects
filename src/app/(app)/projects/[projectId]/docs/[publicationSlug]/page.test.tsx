/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  retrieve: vi.fn(),
  catalog: vi.fn(),
  pageByKey: vi.fn(),
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect:${to}`)
  }),
  notFound: vi.fn(() => {
    throw new Error('not-found')
  }),
}))
vi.mock('next/navigation', () => ({
  notFound: mocks.notFound,
  redirect: mocks.redirect,
  usePathname: () => '/projects/prj_1/docs/projects-sdk-reference',
}))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: async () => ({}),
  requireProjectsContext: async () => ({ orgId: 'org_1' }),
}))
vi.mock('@/lib/auth/access-context', () => ({ canAccess: () => false }))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    docs: {
      publications: { list: mocks.list, retrieve: mocks.retrieve },
      catalog: mocks.catalog,
      pageByKey: mocks.pageByKey,
    },
  },
}))

const { default: Page } = await import('./page')
const { docsPageLocation } = await import('@/features/docs/docs-page-location')
import { catalogFixture } from '@/features/docs/docs-catalog-fixtures'

function publication(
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
    pageCount: 2,
    createdAt: 1,
    updatedAt: 1,
  }
}
const LIST = [
  publication('guides', 'guides', 'Guides', 2),
  publication(
    'api-reference',
    'projects-api-reference',
    'Projects API reference',
    4
  ),
  publication(
    'sdk-reference',
    'projects-sdk-reference',
    'Projects SDK reference',
    5
  ),
]

beforeEach(() => {
  vi.clearAllMocks()
  mocks.list.mockResolvedValue({
    data: { object: 'list', data: LIST, missing: [] },
    error: null,
  })
  mocks.catalog.mockResolvedValue({ data: catalogFixture(), error: null })
  mocks.retrieve.mockImplementation(async (_org, _project, ref: string) => ({
    data: {
      ...LIST.find((entry) => entry.id === ref)!,
      description: 'Every method of the Projects SDK.',
      pages: [
        {
          id: 'pg_issues',
          key: 'sdk/issues',
          title: 'Issues',
          unitKind: 'sdk-resource',
          unitKey: null,
          navigationOrder: 1,
          children: [
            {
              id: 'pg_list',
              key: 'sdk/issues/list',
              title: 'List issues',
              unitKind: 'sdk-method',
              unitKey: null,
              navigationOrder: 1,
              children: [],
            },
          ],
        },
      ],
    },
    error: null,
  }))
})
afterEach(cleanup)

const params = (publicationSlug: string) =>
  Promise.resolve({ projectId: 'prj_1', publicationSlug })

describe('publication route', () => {
  it('opens a publication by slug with its own sidebar and the publication switcher', async () => {
    render(await Page({ params: params('projects-sdk-reference') }))
    expect(mocks.retrieve).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'dpbk_sdk-reference'
    )
    expect(
      screen.getByRole('heading', { level: 1, name: 'Projects SDK reference' })
    ).toBeInTheDocument()
    expect(
      screen.getByText('Every method of the Projects SDK.')
    ).toBeInTheDocument()
    const location = screen.getByRole('navigation', { name: 'Docs location' })
    const switcher = within(location).getByRole('list', {
      name: 'Publications',
    })
    expect(
      within(switcher)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('aria-current')])
    ).toEqual([
      ['Guides', null],
      ['Projects API reference', null],
      ['Projects SDK reference', 'page'],
    ])
    const [sidebar] = screen.getAllByRole('navigation', {
      name: 'Projects SDK reference pages',
    })
    expect(
      within(sidebar!)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href'))
    ).toEqual([
      '/projects/prj_1/docs/projects-sdk-reference/sdk/issues',
      '/projects/prj_1/docs/projects-sdk-reference/sdk/issues/list',
    ])
  })

  it('opens the project’s publication of a kind from the kind alone', async () => {
    render(await Page({ params: params('api-reference') }))
    expect(mocks.retrieve).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'dpbk_api-reference'
    )
  })

  it('sends a page key from before publications to the page in its publication', async () => {
    mocks.pageByKey.mockResolvedValue({
      data: {
        page: { key: 'self-hosting' },
        placement: {
          product: null,
          set: { key: 'guides', label: 'Guides', reference: false },
        },
      },
      error: null,
    })
    await expect(Page({ params: params('self-hosting') })).rejects.toThrow(
      'redirect:/projects/prj_1/docs/guides/self-hosting'
    )
    mocks.pageByKey.mockResolvedValue({
      data: null,
      error: { code: 'projects/docs-page-not-found', message: 'Not found' },
    })
    await expect(Page({ params: params('nothing-here') })).rejects.toThrow(
      'not-found'
    )
  })
})

describe('every page key resolves under its publication', () => {
  it.each([
    [
      'projects-api/issues',
      'api-reference',
      '/projects/prj_1/docs/projects-api-reference/projects-api/issues',
    ],
    [
      'sdk/issues/list',
      'sdk-reference',
      '/projects/prj_1/docs/projects-sdk-reference/sdk/issues/list',
    ],
    ['guides/start', 'guides', '/projects/prj_1/docs/guides/guides/start'],
    ['loose-page', null, '/projects/prj_1/docs/pages/loose-page'],
  ])('%s', async (key, kind, location) => {
    mocks.pageByKey.mockResolvedValue({
      data: {
        page: { key },
        placement: kind
          ? { product: null, set: { key: kind, label: kind, reference: false } }
          : null,
      },
      error: null,
    })
    expect(await docsPageLocation('org_1', 'prj_1', key)).toBe(location)
  })
})
