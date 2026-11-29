import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  seed: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { software: { seed: mocks.seed } },
}))

const { POST } = await import('./route.js')

const context = { params: Promise.resolve({ projectId: 'project_1' }) }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAccess.mockResolvedValue({
    response: null,
    orgId: 'org_1',
    userId: 'user_1',
  })
  mocks.seed.mockResolvedValue({
    data: { object: 'projects.software-seed', created: [] },
    error: null,
  })
})

describe('POST software seed', () => {
  it('requires Docs Maintain and passes the validated seed request', async () => {
    const body = {
      repositoryId: 'repo_1',
      application: { key: 'app', name: 'Application' },
      roots: [{ path: 'apps/web', rootKind: 'app', name: 'Web' }],
    }
    const response = await POST(
      new NextRequest('http://localhost/api/projects/project_1/software/seed', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
      context
    )
    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'documentation',
      permission: 'docs.maintain',
    })
    expect(mocks.seed).toHaveBeenCalledWith('org_1', 'project_1', body, {
      signal: expect.any(AbortSignal),
    })
    expect(response.status).toBe(200)
  })

  it('rejects malformed requests without calling the seed capability', async () => {
    const response = await POST(
      new NextRequest('http://localhost/api/projects/project_1/software/seed', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ repositoryId: 'repo_1', roots: [] }),
      }),
      context
    )
    expect(response.status).toBe(422)
    expect(mocks.seed).not.toHaveBeenCalled()
  })

  it('returns an access denial without reaching the seed service', async () => {
    const denial = new Response('Forbidden', { status: 403 })
    mocks.requireAccess.mockResolvedValue({ response: denial })
    const response = await POST(
      new NextRequest('http://localhost/api/projects/project_1/software/seed', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          repositoryId: 'repo_1',
          application: { key: 'app', name: 'Application' },
          roots: [{ path: 'apps/web', rootKind: 'app', name: 'Web' }],
        }),
      }),
      context
    )
    expect(response).toBe(denial)
    expect(mocks.seed).not.toHaveBeenCalled()
  })
})
