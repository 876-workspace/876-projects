import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ access: vi.fn(), develop: vi.fn() }))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.access,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { captures: { developIntoPlan: mocks.develop } },
}))

const { POST } = await import('./route.js')

const context = { params: Promise.resolve({ captureId: 'cap_1' }) }

const request = (body: unknown) =>
  new Request('http://localhost/api/captures/cap_1/plan', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({
    orgId: 'org_1',
    userId: 'usr_1',
    response: null,
  })
  mocks.develop.mockResolvedValue({ data: { id: 'plan_1' }, error: null })
})

describe('Capture develop-into-plan boundary', () => {
  it('uses the authenticated tenant and human author', async () => {
    const response = await POST(request({ projectId: 'prj_1' }), context)
    expect(response.status).toBe(201)
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'projects',
      permission: 'projects.edit',
    })
    expect(mocks.develop).toHaveBeenCalledWith('org_1', 'cap_1', {
      projectId: 'prj_1',
      authorUserId: 'usr_1',
    })
  })

  it('rejects a forged author without writing', async () => {
    expect(
      (
        await POST(
          request({ projectId: 'prj_1', authorUserId: 'usr_other' }),
          context
        )
      ).status
    ).toBe(422)
    expect(mocks.develop).not.toHaveBeenCalled()
  })

  it('requires a project without writing', async () => {
    expect((await POST(request({}), context)).status).toBe(422)
    expect(mocks.develop).not.toHaveBeenCalled()
  })

  it('does not write when permission is denied', async () => {
    mocks.access.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })
    expect((await POST(request({ projectId: 'prj_1' }), context)).status).toBe(
      403
    )
    expect(mocks.develop).not.toHaveBeenCalled()
  })

  it('maps service failures to a client error', async () => {
    mocks.develop.mockResolvedValue({
      data: null,
      error: { code: 'projects/unavailable', message: 'Try again later.' },
    })
    expect((await POST(request({ projectId: 'prj_1' }), context)).status).toBe(
      400
    )
  })
})
