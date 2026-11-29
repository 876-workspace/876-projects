import { beforeEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ access: vi.fn(), get: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { plans: { documents: { get: mocks.get } } },
}))
import { GET } from './route.js'

const context = {
  params: Promise.resolve({ projectId: 'prj_1', planId: 'plan_1' }),
}
const request = () =>
  new Request(
    'http://localhost/api/projects/prj_1/plans/plan_1/documents/by-path?path=research%2Fa+%26+b.md'
  )

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({
    orgId: 'org_1',
    userId: 'usr_1',
    response: null,
  })
})

it('checks the view permission before requesting a document', async () => {
  mocks.access.mockResolvedValue({
    response: new Response(null, { status: 403 }),
  })
  expect((await GET(request(), context)).status).toBe(403)
  expect(mocks.access).toHaveBeenCalledExactlyOnceWith({
    module: 'delivery',
    permission: 'projects.view',
  })
  expect(mocks.get).not.toHaveBeenCalled()
})

it('forwards the session organization, exact document path and cancellation without caching', async () => {
  const result = {
    data: { path: 'research/a & b.md', body: 'Content' },
    error: null,
  }
  mocks.get.mockResolvedValue(result)
  const req = request()
  const response = await GET(req, context)
  expect(mocks.get).toHaveBeenCalledExactlyOnceWith(
    'org_1',
    'plan_1',
    'research/a & b.md',
    { signal: req.signal }
  )
  expect(response.status).toBe(200)
  expect(response.headers.get('Cache-Control')).toBe('private, no-store')
  expect(await response.json()).toEqual(result)
})

it('preserves the canonical missing-document error and status', async () => {
  const result = {
    data: null,
    error: {
      code: 'projects/plan-document-not-found',
      message: 'Unavailable.',
    },
  }
  mocks.get.mockResolvedValue(result)
  const response = await GET(request(), context)
  expect(response.status).toBe(404)
  expect(await response.json()).toEqual(result)
})

it('leaves validation of a missing path to the owning service', async () => {
  mocks.get.mockResolvedValue({
    data: null,
    error: { code: 'projects/invalid-request', message: 'Unavailable.' },
  })
  const response = await GET(
    new Request(
      'http://localhost/api/projects/prj_1/plans/plan_1/documents/by-path'
    ),
    context
  )
  expect(mocks.get).toHaveBeenCalledWith(
    'org_1',
    'plan_1',
    '',
    expect.anything()
  )
  expect(response.status).toBe(422)
})
