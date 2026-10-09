import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ auth: vi.fn(), summaries: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.auth }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { wiki: { summaries: mocks.summaries } },
}))
const { GET } = await import('./route')
const context = { params: Promise.resolve({ projectId: 'project' }) }
beforeEach(() => {
  vi.clearAllMocks()
  mocks.auth.mockResolvedValue({ response: null, orgId: 'authenticated-org' })
})
describe('document summary BFF', () => {
  it('checks permission before reading documents', async () => {
    mocks.auth.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })
    expect(
      (await GET(new Request('http://localhost/api/documents'), context)).status
    ).toBe(403)
    expect(mocks.summaries).not.toHaveBeenCalled()
    expect(mocks.auth).toHaveBeenCalledWith({
      module: 'projects',
      permission: 'projects.view',
    })
  })
  it('preserves authenticated organization, filters, pagination and cancellation', async () => {
    const result = {
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: null,
        url: '/wiki/summaries',
      },
      error: null,
    }
    mocks.summaries.mockResolvedValue(result)
    const request = new Request(
      'http://localhost/api/documents?issueId=issue&implementationRunId=run&startingAfter=cursor&limit=25'
    )
    const response = await GET(request, context)
    expect(mocks.summaries).toHaveBeenCalledWith(
      'authenticated-org',
      'project',
      {
        issueId: 'issue',
        implementationRunId: 'run',
        startingAfter: 'cursor',
        limit: 25,
        signal: request.signal,
      }
    )
    expect(await response.json()).toEqual(result)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
  })
  it('rejects invalid limits and browser-supplied organization IDs', async () => {
    for (const query of ['limit=101', 'organizationId=foreign']) {
      expect(
        (
          await GET(
            new Request(`http://localhost/api/documents?${query}`),
            context
          )
        ).status
      ).toBe(422)
    }
    expect(mocks.summaries).not.toHaveBeenCalled()
  })
})
