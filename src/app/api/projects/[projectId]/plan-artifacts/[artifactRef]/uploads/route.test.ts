import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ access: vi.fn(), openUpload: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { planArtifacts: { openUpload: mocks.openUpload } },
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

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({
    orgId: 'org_1',
    userId: 'usr_1',
    response: null,
  })
  mocks.openUpload.mockResolvedValue({
    data: { sessionId: 'upl_1' },
    error: null,
  })
})

describe('Plan artifact upload boundary', () => {
  it('opens HTML-only sessions with the session actor', async () => {
    const response = await POST(
      request({ contentType: 'text/html', sizeBytes: 100, fileName: 'v.html' }),
      context
    )
    expect(response.status).toBe(201)
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'delivery',
      permission: 'projects.edit',
    })
    expect(mocks.openUpload).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'art_1',
      { contentType: 'text/html', sizeBytes: 100, fileName: 'v.html' },
      'usr_1'
    )
  })

  it.each([
    { contentType: 'application/javascript', sizeBytes: 10, fileName: 'x.js' },
    { contentType: 'text/html', sizeBytes: 0, fileName: 'e.html' },
    {
      contentType: 'text/html',
      sizeBytes: 2 * 1024 * 1024,
      fileName: 'b.html',
    },
  ])('rejects non-HTML or unbounded uploads %j', async (body) => {
    const response = await POST(request(body), context)
    expect(response.status).toBe(422)
    expect(mocks.openUpload).not.toHaveBeenCalled()
  })
})
