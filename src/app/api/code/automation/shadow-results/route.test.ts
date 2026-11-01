import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  call: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { code: { listShadowResults: mocks.call } },
}))

const { GET } = await import('./route.js')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAccess.mockResolvedValue({ response: null, orgId: 'org_1' })
  mocks.call.mockResolvedValue({
    data: { object: 'list', data: [] },
    error: null,
  })
})

describe('GET /api/code/automation/shadow-results', () => {
  it('requires projects.view on the automation module', async () => {
    await GET()
    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'automation',
      permission: 'projects.view',
    })
    expect(mocks.call).toHaveBeenCalledWith('org_1')
  })
})
