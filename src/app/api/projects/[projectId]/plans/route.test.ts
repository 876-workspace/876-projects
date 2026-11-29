import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ access: vi.fn(), create: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { plans: { create: mocks.create } },
}))
const { POST } = await import('./route.js')
const context = { params: Promise.resolve({ projectId: 'prj_1' }) }
const request = (body: unknown) =>
  new Request('http://localhost/api/projects/prj_1/plans', {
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
  mocks.create.mockResolvedValue({ data: { id: 'plan_1' }, error: null })
})
describe('Plan creation boundary', () => {
  it('uses the authenticated tenant and human author', async () => {
    const response = await POST(
      request({ title: 'Intent', body: 'Design' }),
      context
    )
    expect(response.status).toBe(201)
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'delivery',
      permission: 'projects.edit',
    })
    expect(mocks.create).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      expect.objectContaining({
        authorUserId: 'usr_1',
        status: 'draft',
        associations: [],
      })
    )
  })
  it.each([
    { authorUserId: 'usr_other' },
    { authorExecutionId: 'agex_other' },
    { organizationId: 'org_other' },
  ])('rejects forged authority %j', async (fields) => {
    expect(
      (
        await POST(
          request({ title: 'Intent', body: 'Design', ...fields }),
          context
        )
      ).status
    ).toBe(422)
    expect(mocks.create).not.toHaveBeenCalled()
  })
  it('does not write when permission is denied', async () => {
    mocks.access.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })
    expect(
      (await POST(request({ title: 'Intent', body: 'Design' }), context)).status
    ).toBe(403)
    expect(mocks.create).not.toHaveBeenCalled()
  })
  it('forwards rich content without a Markdown body', async () => {
    const content = { schema: '876.richdoc', version: 1, blocks: [] }
    const response = await POST(
      request({ title: 'Intent', contentFormat: 'richdoc', content }),
      context
    )
    expect(response.status).toBe(201)
    expect(mocks.create).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      expect.objectContaining({
        contentFormat: 'richdoc',
        content,
        authorUserId: 'usr_1',
      })
    )
  })
  it('maps revision conflicts to 409', async () => {
    mocks.create.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/plan-revision-conflict',
        message: 'Stale.',
        details: { expectedRevisionId: 'wrv_1', currentRevisionId: 'wrv_2' },
      },
    })
    const response = await POST(
      request({ title: 'Intent', body: 'Design' }),
      context
    )
    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({
      error: expect.objectContaining({
        code: 'projects/plan-revision-conflict',
      }),
    })
  })
})
