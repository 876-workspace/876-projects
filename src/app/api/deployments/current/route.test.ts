import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  current: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { deployments: { current: mocks.current } },
}))

const { GET } = await import('./route.js')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({
    orgId: 'org_1',
    userId: 'usr_1',
    response: null,
  })
  mocks.current.mockResolvedValue({ data: { items: [] }, error: null })
})

describe('GET /api/deployments/current', () => {
  it('forwards valid environment and edition filters', async () => {
    const response = await GET(
      new Request(
        'http://localhost/api/deployments/current?environment=production&edition=cloud'
      )
    )
    expect(response.status).toBe(200)
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'projects',
      permission: 'projects.view',
    })
    expect(mocks.current).toHaveBeenCalledWith('org_1', {
      environment: 'production',
      edition: 'cloud',
    })
  })
})
