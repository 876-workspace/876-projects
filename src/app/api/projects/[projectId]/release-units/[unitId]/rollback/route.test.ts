import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  rollback: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { releaseUnits: { rollback: mocks.rollback } },
}))

const { POST } = await import('./route.js')

const context = {
  params: Promise.resolve({ projectId: 'prj_1', unitId: 'unit_1' }),
}

function makeRequest(body: unknown) {
  return new Request(
    'http://localhost/api/projects/prj_1/release-units/unit_1/rollback',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({
    orgId: 'org_1',
    userId: 'usr_1',
    response: null,
  })
  mocks.rollback.mockResolvedValue({
    data: {
      deployment: { id: 'dep_new' },
      targetRelease: { id: 'rel_prev', version: '0.1.0' },
      rolledBackDeploymentId: 'dep_old',
    },
    error: null,
  })
})

describe('POST /api/projects/[projectId]/release-units/[unitId]/rollback', () => {
  it('enforces deployments.promote and forwards rollback payload', async () => {
    const response = await POST(
      makeRequest({
        environment: 'production',
        toVersion: '0.1.0',
        reason: 'Smoke check failed',
        withdraw: true,
      }),
      context
    )
    expect(response.status).toBe(201)
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'projects',
      permission: 'deployments.promote',
    })
    expect(mocks.rollback).toHaveBeenCalledWith('org_1', 'prj_1', 'unit_1', {
      environment: 'production',
      toVersion: '0.1.0',
      reason: 'Smoke check failed',
      withdraw: true,
    })
  })

  it('rejects empty reason with 422', async () => {
    const response = await POST(
      makeRequest({ environment: 'production', reason: '   ' }),
      context
    )
    expect(response.status).toBe(422)
    expect(mocks.rollback).not.toHaveBeenCalled()
  })

  it('maps rollback-target-missing to 409', async () => {
    mocks.rollback.mockResolvedValue({
      data: null,
      error: {
        type: 'invalid_request_error',
        code: 'projects/rollback-target-missing',
        message: 'No previous release found',
      },
    })
    const response = await POST(
      makeRequest({ environment: 'production', reason: 'Revert' }),
      context
    )
    expect(response.status).toBe(409)
  })
})
