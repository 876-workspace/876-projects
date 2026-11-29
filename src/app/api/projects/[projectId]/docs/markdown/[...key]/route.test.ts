import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  resolveAccessContext: vi.fn(),
  canAccess: vi.fn(),
  pageByKey: vi.fn(),
}))
vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.access,
}))
vi.mock('@/lib/auth/access-context', () => ({
  resolveAccessContext: mocks.resolveAccessContext,
  canAccess: mocks.canAccess,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { docs: { pageByKey: mocks.pageByKey } },
}))

const { GET } = await import('./route.js')

const context = (key: string[] = ['billing', 'overview']) => ({
  params: Promise.resolve({ projectId: 'prj_1', key }),
})
const request = (suffix = 'billing/overview') =>
  new NextRequest(
    `http://localhost/api/projects/prj_1/docs/markdown/${suffix}`
  )

const VISIBILITY_BODY = [
  '{% visibility for="all" %}',
  'All-audience overview content.',
  '{% /visibility %}',
  '',
  '{% visibility for="humans" %}',
  'Human-only interactive UI tip.',
  '{% /visibility %}',
  '',
  '{% visibility for="agents" %}',
  'Agent-only automation instruction.',
  '{% /visibility %}',
  '',
  '{% visibility for="maintainers" %}',
  'Maintainer-only release runbook note.',
  '{% /visibility %}',
].join('\n')

function detail(
  page: Record<string, unknown> = {},
  sections: Array<Record<string, unknown>> = [
    {
      id: 's1',
      key: 'glossary',
      title: 'Glossary',
      visibility: 'internal',
      bodyMarkdown: 'Terms used here.',
    },
  ]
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
        id: 'p1',
        tenantId: 'ten_1',
        projectId: 'prj_1',
        key: 'billing/overview',
        title: 'Billing overview',
        summary: 'How billing works.',
        visibility: 'internal',
        lifecycle: 'active',
        archivedAt: null,
        publishedRevisionId: 'rev_1',
        updatedAt: 1,
        ...page,
      },
      sections,
      parents: [],
    },
    error: null,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({
    response: null,
    orgId: 'org_1',
    userId: 'usr_reader',
  })
  mocks.resolveAccessContext.mockResolvedValue({
    status: 'ok',
    context: {
      subject: { userId: 'usr_reader' },
      modules: ['projects'],
      permissions: ['projects.view'],
      features: [],
      experiments: {},
    },
  })
  mocks.canAccess.mockReturnValue(false)
})

describe('GET Docs page as Markdown', () => {
  it('requires reader access, returns text/markdown with noindex & Vary headers, and accepts canonical .md URLs', async () => {
    mocks.pageByKey.mockImplementation(async (_o, _p, key: string) =>
      key === 'billing/overview'
        ? detail({})
        : {
            data: null,
            error: { code: 'projects/page-not-found', message: 'nf' },
          }
    )
    const response = await GET(
      request('billing/overview.md'),
      context(['billing', 'overview.md'])
    )
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'projects',
      permission: 'projects.view',
    })
    expect(mocks.pageByKey).toHaveBeenNthCalledWith(
      1,
      'org_1',
      'prj_1',
      'billing/overview.md',
      { signal: expect.any(AbortSignal) }
    )
    expect(mocks.pageByKey).toHaveBeenNthCalledWith(
      2,
      'org_1',
      'prj_1',
      'billing/overview',
      { signal: expect.any(AbortSignal) }
    )
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(response.headers.get('content-type')).toBe(
      'text/markdown; charset=utf-8'
    )
    expect(response.headers.get('x-robots-tag')).toBe('noindex')
    expect(response.headers.get('vary')).toBe('Accept, Cookie, Authorization')
    const text = await response.text()
    expect(text).toContain('# Billing overview')
    expect(text).toContain('## Glossary')
  })

  it('serves a page whose real key ends in .md without a second lookup', async () => {
    mocks.pageByKey.mockResolvedValue(detail({ key: 'notes/readme.md' }))
    const response = await GET(
      request('notes/readme.md'),
      context(['notes', 'readme.md'])
    )
    expect(response.status).toBe(200)
    expect(mocks.pageByKey).toHaveBeenCalledTimes(1)
    expect(mocks.pageByKey.mock.calls[0]![2]).toBe('notes/readme.md')
  })

  it('answers 404 when visibility is undefined (fail closed)', async () => {
    mocks.pageByKey.mockResolvedValue(detail({ visibility: undefined }))
    expect((await GET(request(), context())).status).toBe(404)
  })

  describe('export visibility matrix (all | humans | agents | maintainers × anonymous | reader | maintainer)', () => {
    it('anonymous caller receives 401 and never fetches page content', async () => {
      mocks.access.mockResolvedValue({
        response: new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
        }),
      })
      const response = await GET(request(), context())
      expect(response.status).toBe(401)
      expect(mocks.pageByKey).not.toHaveBeenCalled()
    })

    it('reader (projects.view without docs.maintain) gets all + agents and strips humans + maintainers', async () => {
      mocks.pageByKey.mockResolvedValue(
        detail({}, [
          {
            id: 's1',
            key: 'guide',
            title: 'Guide',
            visibility: 'internal',
            bodyMarkdown: VISIBILITY_BODY,
          },
        ])
      )
      mocks.canAccess.mockReturnValue(false)

      const response = await GET(request(), context())
      expect(response.status).toBe(200)
      const text = await response.text()
      expect(text).toContain('All-audience overview content.')
      expect(text).toContain('Agent-only automation instruction.')
      expect(text).not.toContain('Human-only interactive UI tip.')
      expect(text).not.toContain('Maintainer-only release runbook note.')
    })

    it('maintainer (projects.view + docs.maintain) gets all + agents + maintainers and still strips humans', async () => {
      mocks.access.mockResolvedValue({
        response: null,
        orgId: 'org_1',
        userId: 'usr_maintainer',
      })
      mocks.resolveAccessContext.mockResolvedValue({
        status: 'ok',
        context: {
          subject: { userId: 'usr_maintainer' },
          modules: ['projects'],
          permissions: ['projects.view', 'docs.maintain'],
          features: [],
          experiments: {},
        },
      })
      mocks.canAccess.mockImplementation(
        (_ctx: unknown, permission: string) => permission === 'docs.maintain'
      )
      mocks.pageByKey.mockResolvedValue(
        detail({}, [
          {
            id: 's1',
            key: 'guide',
            title: 'Guide',
            visibility: 'internal',
            bodyMarkdown: VISIBILITY_BODY,
          },
        ])
      )

      const response = await GET(request(), context())
      expect(response.status).toBe(200)
      const text = await response.text()
      expect(text).toContain('All-audience overview content.')
      expect(text).toContain('Agent-only automation instruction.')
      expect(text).toContain('Maintainer-only release runbook note.')
      expect(text).not.toContain('Human-only interactive UI tip.')
    })

    it('fails closed on maintainer check when access context resolution is unavailable', async () => {
      mocks.resolveAccessContext.mockResolvedValue({
        status: 'unavailable',
        code: 'platform/unavailable',
      })
      mocks.pageByKey.mockResolvedValue(
        detail({}, [
          {
            id: 's1',
            key: 'guide',
            title: 'Guide',
            visibility: 'internal',
            bodyMarkdown: VISIBILITY_BODY,
          },
        ])
      )

      const response = await GET(request(), context())
      expect(response.status).toBe(200)
      const text = await response.text()
      expect(text).toContain('All-audience overview content.')
      expect(text).toContain('Agent-only automation instruction.')
      expect(text).not.toContain('Maintainer-only release runbook note.')
    })
  })

  it('answers 404 for archived pages (lifecycle=archived or archivedAt timestamp)', async () => {
    mocks.pageByKey.mockResolvedValueOnce(detail({ lifecycle: 'archived' }))
    expect((await GET(request(), context())).status).toBe(404)

    mocks.pageByKey.mockResolvedValueOnce(
      detail({ archivedAt: '2026-11-18T00:00:00Z' })
    )
    expect((await GET(request(), context())).status).toBe(404)
  })

  it('answers 404 for non-internal visibility pages and stubs', async () => {
    mocks.pageByKey.mockResolvedValueOnce(detail({ visibility: 'customer' }))
    expect((await GET(request(), context())).status).toBe(404)

    mocks.pageByKey.mockResolvedValueOnce(
      detail({ unitKind: 'overview', unitKey: 'k', unitStatus: 'stub' })
    )
    expect((await GET(request(), context())).status).toBe(404)
  })

  it('answers the access response when access is refused', async () => {
    mocks.access.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })
    expect((await GET(request(), context())).status).toBe(403)
    expect(mocks.pageByKey).not.toHaveBeenCalled()
  })
})
