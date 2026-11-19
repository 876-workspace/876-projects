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
const context = { params: Promise.resolve({ projectId: 'prj_1' }) }
const request = (query = '') =>
  new NextRequest(
    `http://localhost/api/projects/prj_1/docs/fragment${query}`
  )

function detail(key: string, page: Record<string, unknown> = {}) {
  return {
    data: {
      object: 'projects.docs-page-detail',
      placement: null,
      approval: {
        awaiting: false,
        since: null,
        approvedBy: null,
        approvedAt: null,
      },
      page: {
        id: `pg_${key}`,
        projectId: 'prj_1',
        key,
        title: `Title ${key}`,
        summary: null,
        visibility: 'internal',
        lifecycle: 'active',
        publishedRevisionId: 'rev_1',
        updatedAt: 1,
        ...page,
      },
      sections: [
        {
          id: `sec_${key}`,
          key: 'overview',
          title: 'Overview',
          bodyMarkdown: `Body for ${key}.`,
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

describe('GET Docs continuous fragment', () => {
  it('enforces projects.view and returns { items: [{ pageKey, detail, view, examples }] }', async () => {
    mocks.pageByKey.mockImplementation(async (_org, _project, key) =>
      detail(key)
    )
    const response = await GET(
      request('?keys=api/customers/retrieve,api/customers/list'),
      context
    )
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'projects',
      permission: 'projects.view',
    })
    expect(mocks.pageByKey).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'api/customers/retrieve',
      { signal: expect.any(AbortSignal) }
    )
    expect(response.status).toBe(200)
    const body = (await response.json()) as {
      data: {
        items: Array<{
          pageKey: string
          detail: { page: { key: string } }
          view: { blocks: unknown[] }
          examples: unknown[]
        }>
      }
      error: null
    }
    expect(body.error).toBeNull()
    expect(body.data.items.map((item) => item.pageKey)).toEqual([
      'api/customers/retrieve',
      'api/customers/list',
    ])
    expect(body.data.items[0]!.detail.page.key).toBe('api/customers/retrieve')
    expect(body.data.items[0]!.view).toBeDefined()
    expect(Array.isArray(body.data.items[0]!.examples)).toBe(true)
  })

  it('omits archived, hidden and missing pages without failing the batch', async () => {
    mocks.pageByKey.mockImplementation(async (_org, _project, key) => {
      if (key === 'api/missing')
        return {
          data: null,
          error: { code: 'projects/docs-page-not-found', message: 'Not found' },
        }
      if (key === 'api/archived') return detail(key, { lifecycle: 'archived' })
      if (key === 'api/stub')
        return detail(key, {
          unitKind: 'overview',
          unitKey: 'k',
          unitStatus: 'stub',
        })
      return detail(key)
    })
    const response = await GET(
      request('?keys=api/missing,api/archived,api/stub,api/live'),
      context
    )
    expect(response.status).toBe(200)
    const body = (await response.json()) as {
      data: { items: Array<{ pageKey: string }> }
      error: null
    }
    expect(body.data.items.map((item) => item.pageKey)).toEqual(['api/live'])
  })

  it('rejects missing keys or more than 6 keys with 400', async () => {
    expect((await GET(request(''), context)).status).toBe(400)
    expect(
      (await GET(request('?keys=a,b,c,d,e,f,g'), context)).status
    ).toBe(400)
    expect(mocks.pageByKey).not.toHaveBeenCalled()
  })

  it('returns the access response when access is refused', async () => {
    mocks.access.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })
    expect((await GET(request('?keys=api/live'), context)).status).toBe(403)
    expect(mocks.pageByKey).not.toHaveBeenCalled()
  })
})
