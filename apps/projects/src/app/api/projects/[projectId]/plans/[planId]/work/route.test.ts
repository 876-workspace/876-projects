import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ access: vi.fn(), createWork: vi.fn() }))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.access,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { plans: { createWork: mocks.createWork } },
}))

const { POST } = await import('./route')

const context = {
  params: Promise.resolve({ projectId: 'prj_1', planId: 'plan_1' }),
}

const request = (body: unknown) =>
  new Request('http://localhost/api/projects/prj_1/plans/plan_1/work', {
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
  mocks.createWork.mockResolvedValue({ data: { id: 'plan_1' }, error: null })
})

describe('Plan work boundary', () => {
  it('creates issues with the authenticated tenant and human author', async () => {
    const response = await POST(
      request({
        action: 'create-issues',
        items: [{ title: 'First', typeKey: 'feature' }],
      }),
      context
    )
    expect(response.status).toBe(201)
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'delivery',
      permission: 'projects.edit',
    })
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'issues',
      permission: 'issues.create',
    })
    expect(mocks.createWork).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'plan_1',
      {
        action: 'create-issues',
        items: [{ title: 'First', typeKey: 'feature' }],
      },
      'usr_1'
    )
  })

  it('gates milestone creation on project creation permission', async () => {
    const response = await POST(
      request({
        action: 'create-milestone',
        key: 'rich-planning-v1',
        name: 'Win',
      }),
      context
    )
    expect(response.status).toBe(201)
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'delivery',
      permission: 'projects.create',
    })
    expect(mocks.createWork).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'plan_1',
      {
        action: 'create-milestone',
        key: 'rich-planning-v1',
        name: 'Win',
      },
      'usr_1'
    )
  })

  it('gates the canonical revision action on delivery permission', async () => {
    const response = await POST(
      request({ action: 'plan', issueId: 'iss_1' }),
      context
    )
    expect(response.status).toBe(201)
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'delivery',
      permission: 'delivery.manage',
    })
    expect(mocks.createWork).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'plan_1',
      { action: 'plan', issueId: 'iss_1' },
      'usr_1'
    )
  })

  it.each([
    {
      action: 'create-issues',
      items: [{ title: 'First', typeKey: 'feature' }],
      authorUserId: 'usr_other',
    },
    {
      action: 'plan',
      issueId: 'iss_1',
      authorExecutionId: 'agex_other',
    },
    {
      action: 'create-milestone',
      key: 'rich-planning-v1',
      name: 'Win',
      organizationId: 'org_other',
    },
  ])('rejects forged authority %j', async (body) => {
    expect((await POST(request(body), context)).status).toBe(422)
    expect(mocks.createWork).not.toHaveBeenCalled()
  })

  it('rejects invalid work details without writing', async () => {
    expect(
      (await POST(request({ action: 'create-issues', items: [] }), context))
        .status
    ).toBe(422)
    expect(mocks.createWork).not.toHaveBeenCalled()
  })

  it('does not write when the first permission check is denied', async () => {
    mocks.access.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })
    expect(
      (
        await POST(
          request({
            action: 'create-issues',
            items: [{ title: 'First', typeKey: 'feature' }],
          }),
          context
        )
      ).status
    ).toBe(403)
    expect(mocks.createWork).not.toHaveBeenCalled()
  })

  it('does not write when the action permission check is denied', async () => {
    mocks.access.mockImplementation(
      (args: { module: string; permission: string }) => {
        if (args.module === 'issues')
          return Promise.resolve({
            response: new Response(null, { status: 403 }),
          })
        return Promise.resolve({
          orgId: 'org_1',
          userId: 'usr_1',
          response: null,
        })
      }
    )
    expect(
      (
        await POST(
          request({
            action: 'create-issues',
            items: [{ title: 'First', typeKey: 'feature' }],
          }),
          context
        )
      ).status
    ).toBe(403)
    expect(mocks.createWork).not.toHaveBeenCalled()
  })

  it('maps service failures to a client error without leaking internals', async () => {
    mocks.createWork.mockResolvedValue({
      data: null,
      error: { code: 'projects/unavailable', message: 'Try again later.' },
    })
    const response = await POST(
      request({
        action: 'create-issues',
        items: [{ title: 'First', typeKey: 'feature' }],
      }),
      context
    )
    expect(response.status).toBe(400)
  })
})
