import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  retrieve: vi.fn(),
  destroy: vi.fn(),
}))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    planArtifacts: { retrieve: mocks.retrieve, destroy: mocks.destroy },
  },
}))
const { GET, DELETE } = await import('./route.js')
const context = {
  params: Promise.resolve({ projectId: 'prj_1', artifactRef: 'art_1' }),
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({
    orgId: 'org_1',
    userId: 'usr_1',
    response: null,
  })
  mocks.retrieve.mockResolvedValue({ data: { id: 'art_1' }, error: null })
  mocks.destroy.mockResolvedValue({ data: { id: 'art_1' }, error: null })
})

describe('Plan artifact item boundary', () => {
  it('retrieves with view permission', async () => {
    const response = await GET(new Request('http://localhost/api'), context)
    expect(response.status).toBe(200)
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'delivery',
      permission: 'projects.view',
    })
    expect(mocks.retrieve).toHaveBeenCalledWith('org_1', 'prj_1', 'art_1')
  })

  it('maps unknown artifacts to 404', async () => {
    mocks.retrieve.mockResolvedValue({
      data: null,
      error: { code: 'projects/artifact-not-found', message: 'missing' },
    })
    const response = await GET(new Request('http://localhost/api'), context)
    expect(response.status).toBe(404)
  })

  it('deletes with edit permission', async () => {
    const response = await DELETE(new Request('http://localhost/api'), context)
    expect(response.status).toBe(200)
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'delivery',
      permission: 'projects.edit',
    })
    expect(mocks.destroy).toHaveBeenCalledWith('org_1', 'prj_1', 'art_1')
  })
})
