import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  setEnabled: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    code: {
      setRepositoryEnabled: mocks.setEnabled,
    },
  },
}))

const { POST } = await import('./route.js')

function request(body?: unknown) {
  return new NextRequest(
    'http://localhost/api/code/repositories/repo_1/enabled',
    {
      method: 'POST',
      headers:
        body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAccess.mockResolvedValue({
    response: null,
    orgId: 'org_1',
    userId: 'user_1',
  })
  mocks.setEnabled.mockResolvedValue({
    data: { repositoryId: 'repo_1', enabled: true },
    error: null,
  })
})

describe('POST /api/code/repositories/[repositoryId]/enabled', () => {
  it('requires projects.edit permission on integrations module', async () => {
    await POST(request({ enabled: true }), {
      params: Promise.resolve({ repositoryId: 'repo_1' }),
    })

    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'integrations',
      permission: 'projects.edit',
    })
    expect(mocks.setEnabled).toHaveBeenCalledWith('org_1', 'repo_1', true)
  })

  it('rejects invalid body without enabled boolean', async () => {
    const res = await POST(request({}), {
      params: Promise.resolve({ repositoryId: 'repo_1' }),
    })
    expect(res.status).toBe(400)
    expect(mocks.setEnabled).not.toHaveBeenCalled()
  })
})
