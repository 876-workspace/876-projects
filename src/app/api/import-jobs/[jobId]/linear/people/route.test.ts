import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  list: vi.fn(),
  map: vi.fn(),
  report: vi.fn(),
  csv: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))
vi.mock('@/lib/clients/integration', () => ({
  integration: {
    listLinearPeople: mocks.list,
    mapLinearPerson: mocks.map,
    retrieveLinearReport: mocks.report,
    downloadLinearReportCsv: mocks.csv,
  },
}))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAccess.mockResolvedValue({ response: null, orgId: 'org_1' })
})

const { GET } = await import('./route.js')
const call = () =>
  GET(new NextRequest('http://localhost/api/import-jobs/impj_1/linear/people'), {
    params: Promise.resolve({ jobId: 'impj_1' }),
  })

describe('GET /api/import-jobs/:jobId/linear/people', () => {
  it('lists the people with view access', async () => {
    mocks.list.mockResolvedValue({ data: [{ linearId: 'u1' }], error: null })
    const response = await call()
    expect(response.status).toBe(200)
    expect(mocks.requireAccess).toHaveBeenCalledWith({ module: 'projects', permission: 'projects.view' })
    expect(mocks.list).toHaveBeenCalledWith('org_1', 'impj_1')
  })

  it('returns the access response when denied', async () => {
    mocks.requireAccess.mockResolvedValue({ response: new Response(null, { status: 403 }) })
    expect((await call()).status).toBe(403)
    expect(mocks.list).not.toHaveBeenCalled()
  })

  it('returns 404 for an unknown job', async () => {
    mocks.list.mockResolvedValue({ data: null, error: { code: 'projects/import-job-not-found', message: 'Missing.' } })
    expect((await call()).status).toBe(404)
  })
})
