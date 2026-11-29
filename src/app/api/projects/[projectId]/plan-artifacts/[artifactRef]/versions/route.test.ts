import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ access: vi.fn(), publishVersion: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { planArtifacts: { publishVersion: mocks.publishVersion } },
}))
const { POST } = await import('./route.js')
const context = {
  params: Promise.resolve({ projectId: 'prj_1', artifactRef: 'art_1' }),
}
const request = (body: unknown) =>
  new Request('http://localhost/api', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
const version = {
  uploadSessionId: 'upl_1',
  fallbackText: 'fallback',
  searchableSummary: 'summary',
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({
    orgId: 'org_1',
    userId: 'usr_1',
    response: null,
  })
  mocks.publishVersion.mockResolvedValue({
    data: { version: 1 },
    error: null,
  })
})

describe('Plan artifact publish boundary', () => {
  it('publishes with the session author and the concurrency token', async () => {
    const response = await POST(
      request({ ...version, expectedVersion: 2 }),
      context
    )
    expect(response.status).toBe(201)
    expect(mocks.publishVersion).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'art_1',
      expect.objectContaining({
        ...version,
        expectedVersion: 2,
        authorUserId: 'usr_1',
      })
    )
  })

  it.each([
    { ...version, authorUserId: 'usr_other' },
    { ...version, authorExecutionId: 'agex_other' },
    { ...version, fallbackText: '' },
  ])('rejects forged authority %j', async (body) => {
    const response = await POST(request(body), context)
    expect(response.status).toBe(422)
    expect(mocks.publishVersion).not.toHaveBeenCalled()
  })

  it('maps stale versions to 409', async () => {
    mocks.publishVersion.mockResolvedValue({
      data: null,
      error: { code: 'projects/artifact-stale-version', message: 'stale' },
    })
    const response = await POST(request(version), context)
    expect(response.status).toBe(409)
  })
})
