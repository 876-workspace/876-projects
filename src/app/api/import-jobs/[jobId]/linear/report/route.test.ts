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
const call = (query = '') =>
  GET(new NextRequest(`http://localhost/api/import-jobs/impj_1/linear/report${query}`), {
    params: Promise.resolve({ jobId: 'impj_1' }),
  })

describe('GET /api/import-jobs/:jobId/linear/report', () => {
  it('returns the report as JSON', async () => {
    mocks.report.mockResolvedValue({ data: { generatedAt: 1 }, error: null })
    const response = await call()
    expect(response.status).toBe(200)
    expect(mocks.report).toHaveBeenCalledWith('org_1', 'impj_1')
  })

  it('downloads the report as CSV', async () => {
    mocks.csv.mockResolvedValue({ data: 'entity,row\n', error: null })
    const response = await call('?format=csv')
    expect(response.headers.get('content-type')).toContain('text/csv')
    expect(response.headers.get('content-disposition')).toContain('linear-import-impj_1.csv')
    expect(await response.text()).toBe('entity,row\n')
  })

  it('returns 409 before any commit has produced a report', async () => {
    mocks.report.mockResolvedValue({ data: null, error: { code: 'projects/import-job-not-ready', message: 'No.' } })
    expect((await call()).status).toBe(409)
  })
})
