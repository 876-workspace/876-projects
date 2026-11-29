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

const { PUT } = await import('./route.js')
const call = (body: unknown) =>
  PUT(
    new NextRequest('http://localhost/api/import-jobs/impj_1/linear/people/u1', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ jobId: 'impj_1', linearId: 'u1' }) }
  )

describe('PUT /api/import-jobs/:jobId/linear/people/:linearId', () => {
  it('maps a person with edit access', async () => {
    mocks.map.mockResolvedValue({ data: [], error: null })
    expect((await call({ userId: 'user_1' })).status).toBe(200)
    expect(mocks.requireAccess).toHaveBeenCalledWith({ module: 'projects', permission: 'projects.edit' })
    expect(mocks.map).toHaveBeenCalledWith('org_1', 'impj_1', 'u1', 'user_1')
  })

  it('accepts null to keep historical attribution only', async () => {
    mocks.map.mockResolvedValue({ data: [], error: null })
    expect((await call({ userId: null })).status).toBe(200)
    expect(mocks.map).toHaveBeenCalledWith('org_1', 'impj_1', 'u1', null)
  })

  it('rejects an invalid body', async () => {
    expect((await call({ userId: 5 })).status).toBe(422)
    expect(mocks.map).not.toHaveBeenCalled()
  })

  it('returns 409 when the job is not ready', async () => {
    mocks.map.mockResolvedValue({ data: null, error: { code: 'projects/import-job-not-ready', message: 'No.' } })
    expect((await call({ userId: 'user_1' })).status).toBe(409)
  })
})
