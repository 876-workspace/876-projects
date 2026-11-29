import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  update: vi.fn(),
  retrieve: vi.fn(),
}))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { plans: { update: mocks.update, retrieve: mocks.retrieve } },
}))
const { GET, PATCH } = await import('./route.js')
const context = {
  params: Promise.resolve({ projectId: 'prj_1', planId: 'plan_1' }),
}
const request = (body: unknown) =>
  new Request('http://localhost/api/projects/prj_1/plans/plan_1', {
    method: 'PATCH',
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
  mocks.update.mockResolvedValue({ data: { id: 'plan_1' }, error: null })
})
describe('Plan update boundary', () => {
  it('forwards rich content with the concurrency token', async () => {
    const content = { schema: '876.richdoc', version: 1, blocks: [] }
    const response = await PATCH(
      request({
        contentFormat: 'richdoc',
        content,
        expectedRevisionId: 'wrv_9',
      }),
      context
    )
    expect(response.status).toBe(200)
    expect(mocks.update).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'plan_1',
      expect.objectContaining({
        contentFormat: 'richdoc',
        content,
        expectedRevisionId: 'wrv_9',
        authorUserId: 'usr_1',
      })
    )
  })
  it('maps revision conflicts to 409 with the error envelope', async () => {
    mocks.update.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/plan-revision-conflict',
        message: 'Stale.',
        details: { expectedRevisionId: 'wrv_1', currentRevisionId: 'wrv_2' },
      },
    })
    const response = await PATCH(
      request({ body: 'Stale', expectedRevisionId: 'wrv_1' }),
      context
    )
    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({
      error: expect.objectContaining({
        code: 'projects/plan-revision-conflict',
        details: { expectedRevisionId: 'wrv_1', currentRevisionId: 'wrv_2' },
      }),
    })
  })
  it.each([{ authorUserId: 'usr_other' }, { authorExecutionId: 'agex_other' }])(
    'rejects forged authority %j',
    async (fields) => {
      expect(
        (await PATCH(request({ title: 'Intent', ...fields }), context)).status
      ).toBe(422)
      expect(mocks.update).not.toHaveBeenCalled()
    }
  )
})
describe('Plan retrieve boundary', () => {
  it('returns the plan without caching it', async () => {
    mocks.retrieve.mockResolvedValue({ data: { id: 'plan_1' }, error: null })
    const response = await GET(
      new Request('http://localhost/api/projects/prj_1/plans/plan_1'),
      context
    )
    expect(response.status).toBe(200)
    expect(mocks.retrieve).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'plan_1',
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
  })
  it('requires the view permission', async () => {
    mocks.access.mockResolvedValue({
      orgId: 'org_1',
      userId: 'usr_1',
      response: new Response('forbidden', { status: 403 }),
    })
    const response = await GET(
      new Request('http://localhost/api/projects/prj_1/plans/plan_1'),
      context
    )
    expect(response.status).toBe(403)
    expect(mocks.retrieve).not.toHaveBeenCalled()
  })
})
