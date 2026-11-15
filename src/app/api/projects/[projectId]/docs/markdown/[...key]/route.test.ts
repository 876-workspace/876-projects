import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ access: vi.fn(), pageByKey: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.access,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { docs: { pageByKey: mocks.pageByKey } },
}))

const { GET } = await import('./route.js')
const context = {
  params: Promise.resolve({ projectId: 'prj_1', key: ['billing', 'overview'] }),
}
const request = () =>
  new NextRequest(
    'http://localhost/api/projects/prj_1/docs/markdown/billing/overview'
  )

function detail(page: Record<string, unknown>) {
  return {
    data: {
      object: 'projects.docs-page-detail',
      placement: null,
      page: {
        id: 'p1',
        projectId: 'prj_1',
        key: 'billing/overview',
        title: 'Billing overview',
        summary: 'How billing works.',
        lifecycle: 'active',
        publishedRevisionId: 'rev_1',
        updatedAt: 1,
        ...page,
      },
      sections: [
        {
          id: 's1',
          key: 'glossary',
          title: 'Glossary',
          bodyMarkdown: 'Terms used here.',
        },
      ],
      parents: [],
    },
    error: null,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({ response: null, orgId: 'org_1' })
})

describe('GET Docs page as Markdown', () => {
  it('requires reader access and returns text/markdown', async () => {
    mocks.pageByKey.mockResolvedValue(detail({}))
    const response = await GET(request(), context)
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'projects',
      permission: 'projects.view',
    })
    expect(mocks.pageByKey).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'billing/overview',
      { signal: expect.any(AbortSignal) }
    )
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe(
      'text/markdown; charset=utf-8'
    )
    const text = await response.text()
    expect(text).toContain('# Billing overview')
    expect(text).toContain('## Glossary')
  })

  it('answers 404 for a stub', async () => {
    mocks.pageByKey.mockResolvedValue(
      detail({ unitKind: 'overview', unitKey: 'k', unitStatus: 'stub' })
    )
    expect((await GET(request(), context)).status).toBe(404)
  })

  it('answers the access response when access is refused', async () => {
    mocks.access.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })
    expect((await GET(request(), context)).status).toBe(403)
    expect(mocks.pageByKey).not.toHaveBeenCalled()
  })
})
