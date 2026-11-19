import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  listPages: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.access,
}))
vi.mock('@/features/docs/docs-bulk-server', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/features/docs/docs-bulk-server')>()
  return {
    ...actual,
    listMaintainerDocsPages: mocks.listPages,
  }
})

const { GET } = await import('./route.js')
const context = { params: Promise.resolve({ projectId: 'prj_1' }) }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({
    response: null,
    orgId: 'org_1',
    userId: 'usr_1',
  })
  mocks.listPages.mockResolvedValue({ data: [], error: null })
})

describe('GET /api/projects/[projectId]/docs/pages', () => {
  it('enforces docs.maintain and forwards includeArchived=true', async () => {
    const req = new NextRequest(
      'http://localhost/api/projects/prj_1/docs/pages?includeArchived=true'
    )
    const response = await GET(req, context)
    expect(response.status).toBe(200)
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'documentation',
      permission: 'docs.maintain',
    })
    expect(mocks.listPages).toHaveBeenCalledWith({
      orgId: 'org_1',
      projectId: 'prj_1',
      userId: 'usr_1',
      includeArchived: true,
      signal: expect.any(AbortSignal),
    })
  })

  it('returns 403 for readers without docs.maintain without calling upstream', async () => {
    mocks.access.mockResolvedValueOnce({
      response: new Response('Forbidden', { status: 403 }),
    })
    const req = new NextRequest(
      'http://localhost/api/projects/prj_1/docs/pages?includeArchived=true'
    )
    const response = await GET(req, context)
    expect(response.status).toBe(403)
    expect(mocks.listPages).not.toHaveBeenCalled()
  })

  it('rejects invalid includeArchived values with 422', async () => {
    const req = new NextRequest(
      'http://localhost/api/projects/prj_1/docs/pages?includeArchived=yes'
    )
    const response = await GET(req, context)
    expect(response.status).toBe(422)
    expect(mocks.listPages).not.toHaveBeenCalled()
  })

  it('maps API maintainer denial and identity outage to 403 and 503', async () => {
    mocks.listPages.mockResolvedValueOnce({
      data: null,
      error: { code: 'projects/docs-approval-forbidden', message: 'Forbidden' },
    })
    expect(
      (
        await GET(
          new NextRequest(
            'http://localhost/api/projects/prj_1/docs/pages?includeArchived=true'
          ),
          context
        )
      ).status
    ).toBe(403)

    mocks.listPages.mockResolvedValueOnce({
      data: null,
      error: { code: 'projects/identity-unavailable', message: 'Unavailable' },
    })
    expect(
      (
        await GET(
          new NextRequest(
            'http://localhost/api/projects/prj_1/docs/pages?includeArchived=true'
          ),
          context
        )
      ).status
    ).toBe(503)
  })
})
