import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  call: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { code: { applySuggestedRules: mocks.call } },
}))

const { POST } = await import('./route.js')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAccess.mockResolvedValue({ response: null, orgId: 'org_1' })
  mocks.call.mockResolvedValue({
    data: { object: 'list', data: [] },
    error: null,
  })
})

describe('POST /api/code/automation/suggested-rules', () => {
  it('requires projects.edit on the automation module', async () => {
    await POST()
    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'automation',
      permission: 'projects.edit',
    })
    expect(mocks.call).toHaveBeenCalledWith('org_1')
  })
})
