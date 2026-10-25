import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ access: vi.fn(), revoke: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { planArtifacts: { revoke: mocks.revoke } },
}))
const { POST } = await import('./route.js')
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
  mocks.revoke.mockResolvedValue({ data: { id: 'art_1' }, error: null })
})

describe('Plan artifact revoke boundary', () => {
  it('revokes with edit permission', async () => {
    const response = await POST(new Request('http://localhost/api'), context)
    expect(response.status).toBe(200)
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'delivery',
      permission: 'projects.edit',
    })
    expect(mocks.revoke).toHaveBeenCalledWith('org_1', 'prj_1', 'art_1')
  })
})
