import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  catalog: vi.fn(),
  setMenu: vi.fn(),
  pageByKey: vi.fn(),
}))
vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.access,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    docs: {
      catalog: mocks.catalog,
      setMenu: mocks.setMenu,
      pageByKey: mocks.pageByKey,
    },
  },
}))

const { GET } = await import('./route.js')

function pageDetail(
  key: string,
  page: Record<string, unknown> = {},
  bodyMarkdown = 'Terms used here.'
) {
  return {
    data: {
      object: 'projects.docs-page-detail',
      approval: {
        awaiting: false,
        since: null,
        approvedBy: null,
        approvedAt: null,
      },
      placement: null,
      page: {
        id: `pg_${key}`,
        tenantId: 'ten_1',
        projectId: 'prj_1',
        key,
        title: `Title ${key}`,
        summary: `Summary ${key}`,
        visibility: 'internal',
        lifecycle: 'active',
        archivedAt: null,
        publishedRevisionId: 'rev_1',
        updatedAt: 1,
        ...page,
      },
      sections: [
        {
          id: 's1',
          key: 'glossary',
          title: 'Glossary',
          visibility: 'internal',
          bodyMarkdown,
        },
      ],
      parents: [],
    },
    error: null,
  }
}

const notFound = {
  data: null,
  error: { code: 'projects/page-not-found', message: 'Page not found.' },
}

const context = {
  params: Promise.resolve({ projectId: 'prj_1' }),
}

function makeRequest(
  url = 'https://projects.example.com/api/projects/prj_1/docs/llms.txt'
) {
  return new NextRequest(url)
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.pageByKey.mockImplementation(
    async (_o: string, _p: string, key: string) => {
      if (key === 'overview')
        return pageDetail(key, {
          title: 'Billing overview',
          summary: 'How billing works.',
        })
      if (key === 'api/invoices')
        return pageDetail(key, {
          title: 'Invoices API',
          summary: 'Create and finalize customer invoices.',
        })
      return notFound
    }
  )
  mocks.access.mockResolvedValue({
    response: null,
    orgId: 'org_1',
    userId: 'usr_1',
  })
  mocks.catalog.mockResolvedValue({
    data: {
      object: 'projects.docs-catalog',
      project: {
        id: 'prj_1',
        key: 'billing',
        name: 'Billing',
        description: 'Subscriptions and invoicing.',
      },
      projectOverviewPageKey: 'overview',
      projectSets: [
        { key: 'overview', label: 'Overview', pageCount: 1, reference: false },
      ],
      products: [
        {
          entityId: 'ent_api',
          key: 'billing-api',
          name: 'Billing API',
          kind: 'service',
          summary: 'HTTP endpoints for invoices.',
          overviewPageKey: null,
          sets: [
            {
              key: 'api-reference',
              label: 'API Reference',
              pageCount: 1,
              reference: true,
            },
          ],
        },
      ],
    },
    error: null,
  })
  mocks.setMenu.mockImplementation(
    async (
      _orgId: string,
      _projectId: string,
      setKey: string,
      query: { product?: string }
    ) => {
      if (setKey === 'overview' && !query.product) {
        return {
          data: {
            object: 'projects.docs-set',
            product: null,
            set: { key: 'overview', label: 'Overview', reference: false },
            groups: [
              {
                key: 'general',
                title: 'General',
                items: [
                  {
                    pageId: 'pg_ov',
                    pageKey: 'overview',
                    title: 'Billing overview',
                    summary: 'How billing works.',
                    anchor: null,
                    operation: null,
                    method: null,
                    depth: 0,
                  },
                ],
              },
            ],
          },
          error: null,
        }
      }
      return {
        data: {
          object: 'projects.docs-set',
          product: {
            entityId: 'ent_api',
            key: 'billing-api',
            name: 'Billing API',
          },
          set: {
            key: 'api-reference',
            label: 'API Reference',
            reference: true,
          },
          groups: [
            {
              key: 'invoices',
              title: 'Invoices',
              items: [
                {
                  pageId: 'pg_inv',
                  pageKey: 'api/invoices',
                  title: 'Invoices API',
                  summary: 'Create and finalize customer invoices.',
                  anchor: null,
                  operation: null,
                  method: null,
                  depth: 0,
                },
                {
                  pageId: 'pg_old',
                  pageKey: 'api/legacy',
                  title: 'Legacy API',
                  summary: 'Archived endpoint.',
                  anchor: null,
                  operation: null,
                  method: null,
                  depth: 0,
                  archivedAt: '2026-10-01T00:00:00Z',
                },
              ],
            },
          ],
        },
        error: null,
      }
    }
  )
})

describe('GET /api/projects/[projectId]/docs/llms.txt', () => {
  it('enforces projects.view and returns deterministic text/plain llms.txt with noindex and Vary headers', async () => {
    const response = await GET(makeRequest(), context)
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'projects',
      permission: 'projects.view',
    })
    expect(mocks.catalog).toHaveBeenCalledWith('org_1', 'prj_1', {
      signal: expect.any(AbortSignal),
    })
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe(
      'text/plain; charset=utf-8'
    )
    expect(response.headers.get('x-robots-tag')).toBe('noindex')
    expect(response.headers.get('vary')).toBe('Accept, Cookie, Authorization')
    expect(response.headers.get('cache-control')).toBe('private, no-store')

    const text = await response.text()
    expect(text).toMatchInlineSnapshot(`
      "# Billing Documentation

      ## Directives for AI agents

      - Fetch the canonical \`.md\` links below for full, up-to-date documentation.
      - Do not fabricate undocumented endpoints, parameters, error codes, or flags.
      - Verify request schemas, authentication scopes, and return values against the linked Markdown pages.

      ## Overview

      - [Billing overview](https://projects.example.com/api/projects/prj_1/docs/markdown/overview.md): How billing works.

      ## Billing API

      > HTTP endpoints for invoices.

      ### API Reference

      - [Invoices API](https://projects.example.com/api/projects/prj_1/docs/markdown/api/invoices.md): Create and finalize customer invoices.
      "
    `)
    expect(text).not.toContain('Subscriptions and invoicing.')
    expect(text).not.toContain('Legacy API')
  })

  it('rejects anonymous callers with 401 and unauthorized callers with 403 without reading catalog', async () => {
    mocks.access.mockResolvedValueOnce({
      response: new Response(null, { status: 401 }),
    })
    expect((await GET(makeRequest(), context)).status).toBe(401)

    mocks.access.mockResolvedValueOnce({
      response: new Response(null, { status: 403 }),
    })
    expect((await GET(makeRequest(), context)).status).toBe(403)
    expect(mocks.catalog).not.toHaveBeenCalled()
  })

  it('never leaks localhost origin when invoked locally', async () => {
    const response = await GET(
      makeRequest('http://localhost:3000/api/projects/prj_1/docs/llms.txt'),
      context
    )
    expect(response.status).toBe(200)
    const text = await response.text()
    expect(text).not.toContain('localhost')
    expect(text).toContain(
      '(/api/projects/prj_1/docs/markdown/api/invoices.md)'
    )
  })

  it('propagates catalog errors cleanly', async () => {
    mocks.catalog.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/project-not-found',
        message: 'Project not found.',
      },
    })
    const response = await GET(makeRequest(), context)
    expect(response.status).toBe(404)
  })

  describe('export visibility matrix (value × caller × page state)', () => {
    const callers = [
      {
        name: 'anonymous',
        access: { response: new Response(null, { status: 401 }) },
      },
      {
        name: 'reader',
        access: { response: null, orgId: 'org_1', userId: 'usr_reader' },
      },
      {
        name: 'maintainer',
        access: { response: null, orgId: 'org_1', userId: 'usr_maint' },
      },
    ] as const
    const states: Array<[string, () => unknown]> = [
      [
        'archived (lifecycle)',
        () => pageDetail('api/invoices', { lifecycle: 'archived' }),
      ],
      [
        'archived (archivedAt)',
        () =>
          pageDetail('api/invoices', { archivedAt: '2026-10-01T00:00:00Z' }),
      ],
      [
        'customer visibility',
        () => pageDetail('api/invoices', { visibility: 'customer' }),
      ],
      [
        'undefined visibility',
        () => pageDetail('api/invoices', { visibility: undefined }),
      ],
      ['stub', () => pageDetail('api/invoices', { publishedRevisionId: null })],
      ['other-project (404)', () => notFound],
    ]

    for (const caller of callers) {
      for (const [stateName, make] of states) {
        it(`${caller.name}: omits a ${stateName} page, its title and summary`, async () => {
          mocks.access.mockResolvedValue(caller.access)
          mocks.pageByKey.mockImplementation(
            async (_o: string, _p: string, key: string) =>
              key === 'api/invoices'
                ? make()
                : pageDetail(key, {
                    title: 'Billing overview',
                    summary: 'How billing works.',
                  })
          )
          const response = await GET(makeRequest(), context)
          if (caller.name === 'anonymous') {
            expect(response.status).toBe(401)
            expect(mocks.pageByKey).not.toHaveBeenCalled()
            return
          }
          expect(response.status).toBe(200)
          const text = await response.text()
          expect(text).not.toContain('api/invoices')
          expect(text).not.toContain('Invoices API')
          expect(text).not.toContain('Create and finalize')
          expect(text).toContain('markdown/overview.md')
        })
      }
    }

    it('omits an overview key that is not exportable and never prints its fallback name', async () => {
      mocks.pageByKey.mockImplementation(
        async (_o: string, _p: string, key: string) =>
          key === 'overview'
            ? notFound
            : pageDetail(key, { title: 'Invoices API', summary: 'S' })
      )
      const text = await (await GET(makeRequest(), context)).text()
      expect(text).not.toContain('overview.md')
      expect(text).not.toContain('How billing works.')
    })

    it('never emits prose that only appears inside a maintainers-only block', async () => {
      const body =
        'Public prose.\n\n{% visibility for="maintainers" %}\nMAINTAINER-ONLY-SECRET\n{% /visibility %}'
      mocks.pageByKey.mockImplementation(
        async (_o: string, _p: string, key: string) =>
          pageDetail(key, { title: 'T', summary: 'S' }, body)
      )
      for (const userId of ['usr_reader', 'usr_maint']) {
        mocks.access.mockResolvedValue({
          response: null,
          orgId: 'org_1',
          userId,
        })
        const text = await (await GET(makeRequest(), context)).text()
        expect(text).not.toContain('MAINTAINER-ONLY-SECRET')
      }
    })

    it('propagates non-404 pageByKey errors', async () => {
      mocks.pageByKey.mockResolvedValue({
        data: null,
        error: { code: 'projects/forbidden', message: 'No.' },
      })
      expect((await GET(makeRequest(), context)).status).toBeGreaterThanOrEqual(
        400
      )
    })
  })
})
