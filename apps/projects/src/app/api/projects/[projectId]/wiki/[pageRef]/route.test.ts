import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  retrieve: vi.fn(),
  update: vi.fn(),
}))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.auth }))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    wiki: { retrieve: mocks.retrieve, update: mocks.update },
  },
}))
const { GET, PATCH } = await import('./route')
const context = {
  params: Promise.resolve({ projectId: 'prj_1', pageRef: 'plan' }),
}
beforeEach(() => {
  vi.clearAllMocks()
  mocks.auth.mockResolvedValue({ response: null, orgId: 'org_session' })
})
describe('lazy artifact read', () => {
  it('checks read permission before loading content', async () => {
    mocks.auth.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })
    expect(
      (await GET(new Request('http://localhost/api/artifact'), context)).status
    ).toBe(403)
    expect(mocks.retrieve).not.toHaveBeenCalled()
    expect(mocks.auth).toHaveBeenCalledWith({
      module: 'documentation',
      permission: 'projects.view',
    })
  })
  it('uses the authenticated organization and propagates cancellation', async () => {
    mocks.retrieve.mockResolvedValue({
      data: { id: 'artifact_1' },
      error: null,
    })
    const request = new Request('http://localhost/api/artifact?orgId=foreign')
    const response = await GET(request, context)
    expect(response.status).toBe(200)
    expect(mocks.retrieve).toHaveBeenCalledWith(
      'org_session',
      'prj_1',
      'plan',
      { signal: request.signal }
    )
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(await response.json()).toMatchObject({ data: { id: 'artifact_1' } })
  })
})
describe('wiki page update', () => {
  function patch(body: unknown) {
    return new Request('http://localhost/api/projects/prj_1/wiki/plan', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  }
  beforeEach(() => {
    mocks.auth.mockResolvedValue({
      response: null,
      orgId: 'org_session',
      userId: 'usr_1',
    })
    mocks.update.mockResolvedValue({
      data: { id: 'wpg_1', currentRevisionId: 'wrv_10' },
      error: null,
    })
  })
  it('forwards rich content with the concurrency token', async () => {
    const content = { schema: '876.richdoc', version: 1, blocks: [] }
    const response = await PATCH(
      patch({
        contentFormat: 'richdoc',
        content,
        expectedRevisionId: 'wrv_9',
      }),
      context
    )
    expect(response.status).toBe(200)
    expect(mocks.update).toHaveBeenCalledWith('org_session', 'prj_1', 'plan', {
      contentFormat: 'richdoc',
      content,
      expectedRevisionId: 'wrv_9',
      authorUserId: 'usr_1',
    })
  })
  it('rejects a body alongside rich content', async () => {
    const response = await PATCH(
      patch({
        body: 'Welcome',
        content: { schema: '876.richdoc', version: 1, blocks: [] },
      }),
      context
    )
    expect(response.status).toBe(422)
    expect(mocks.update).not.toHaveBeenCalled()
  })
  it('maps revision conflicts to 409 with revision details', async () => {
    mocks.update.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/wiki-revision-conflict',
        message: 'Stale.',
        details: { expectedRevisionId: 'wrv_1', currentRevisionId: 'wrv_2' },
      },
    })
    const response = await PATCH(
      patch({ body: 'Stale', expectedRevisionId: 'wrv_1' }),
      context
    )
    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({
      data: null,
      error: {
        code: 'projects/wiki-revision-conflict',
        details: { expectedRevisionId: 'wrv_1', currentRevisionId: 'wrv_2' },
      },
    })
  })
})
