import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ access: vi.fn(), resolve: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { planArtifacts: { resolve: mocks.resolve } },
}))
const { GET } = await import('./route.js')
const context = (version: string) => ({
  params: Promise.resolve({
    projectId: 'prj_1',
    artifactRef: 'art_1',
    version,
  }),
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({
    orgId: 'org_1',
    userId: 'usr_1',
    response: null,
  })
  mocks.resolve.mockResolvedValue({ data: { version: 2 }, error: null })
})

describe('Plan artifact resolve boundary', () => {
  it('resolves exact pins with view permission', async () => {
    const response = await GET(
      new Request('http://localhost/api'),
      context('2')
    )
    expect(response.status).toBe(200)
    expect(mocks.resolve).toHaveBeenCalledWith('org_1', 'prj_1', 'art_1', 2)
  })

  it('rejects non-numeric versions', async () => {
    const response = await GET(
      new Request('http://localhost/api'),
      context('latest')
    )
    expect(response.status).toBe(422)
    expect(mocks.resolve).not.toHaveBeenCalled()
  })

  it('maps unknown versions to 404', async () => {
    mocks.resolve.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/artifact-version-not-found',
        message: 'missing',
      },
    })
    const response = await GET(
      new Request('http://localhost/api'),
      context('9')
    )
    expect(response.status).toBe(404)
  })
})
