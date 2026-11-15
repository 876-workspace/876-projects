import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  prepare: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    releases: {
      prepare: mocks.prepare,
      update: mocks.update,
      remove: mocks.remove,
    },
  },
}))

const { POST } = await import('./route.js')

const context = {
  params: Promise.resolve({ projectId: 'prj_1', unitId: 'unit_1' }),
}

function makeRequest(body: unknown) {
  return new Request(
    'http://localhost/api/projects/prj_1/release-units/unit_1/releases/prepare',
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
  mocks.prepare.mockResolvedValue({
    data: { id: 'rel_1', version: '0.2.0', revision: 1 },
    error: null,
  })
  mocks.update.mockResolvedValue({
    data: { id: 'rel_1', version: '0.3.0', revision: 2 },
    error: null,
  })
  mocks.remove.mockResolvedValue({ data: { deleted: true }, error: null })
})

describe('POST /api/projects/[projectId]/release-units/[unitId]/releases/prepare', () => {
  it('enforces releases.manage and prepares a candidate release', async () => {
    const response = await POST(makeRequest({}), context)
    expect(response.status).toBe(201)
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'projects',
      permission: 'releases.manage',
    })
    expect(mocks.prepare).toHaveBeenCalledWith('org_1', 'prj_1', 'unit_1', {})
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('updates version when user overrides the proposed version', async () => {
    const response = await POST(makeRequest({ version: '0.3.0' }), context)
    expect(response.status).toBe(201)
    expect(mocks.update).toHaveBeenCalledWith('org_1', 'prj_1', 'rel_1', {
      expectedRevision: 1,
      version: '0.3.0',
    })
  })

  it('cleans up the prepared draft when version update fails', async () => {
    mocks.update.mockResolvedValue({
      data: null,
      error: {
        type: 'invalid_request_error',
        code: 'projects/release-version-invalid',
        message: 'Version must match 0.x.y',
      },
    })
    const response = await POST(makeRequest({ version: '1.0.0' }), context)
    expect(response.status).toBe(422)
    expect(mocks.remove).toHaveBeenCalledWith('org_1', 'prj_1', 'rel_1', 1)
  })

  it('does not prepare when releases.manage is denied', async () => {
    mocks.access.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })
    const response = await POST(makeRequest({}), context)
    expect(response.status).toBe(403)
    expect(mocks.prepare).not.toHaveBeenCalled()
  })
})
