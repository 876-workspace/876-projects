import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ requireAccess: vi.fn(), resume: vi.fn() }))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))
vi.mock('@/lib/clients/integration', () => ({
  integration: { resumeLinearImport: mocks.resume },
}))

const { POST } = await import('./route.js')

const call = () =>
  POST(
    new NextRequest('http://localhost/api/import-jobs/impj_1/linear/resume', {
      method: 'POST',
    }),
    { params: Promise.resolve({ jobId: 'impj_1' }) }
  )

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAccess.mockResolvedValue({ response: null, orgId: 'org_1' })
})

describe('POST /api/import-jobs/:jobId/linear/resume', () => {

  it('returns 404 for an unknown job', async () => {
    mocks.resume.mockResolvedValue({
      data: null,
      error: { code: 'projects/import-job-not-found', message: 'Missing.' },
    })
    expect((await call()).status).toBe(404)
  })
})
