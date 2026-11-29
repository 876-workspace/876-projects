import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  create: vi.fn(),
  list: vi.fn(),
}))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { planArtifacts: { create: mocks.create, list: mocks.list } },
}))
const { GET, POST } = await import('./route.js')
const context = { params: Promise.resolve({ projectId: 'prj_1' }) }
const request = (url: string, body?: unknown) =>
  new Request(url, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({
    orgId: 'org_1',
    userId: 'usr_1',
    response: null,
  })
  mocks.create.mockResolvedValue({ data: { id: 'art_1' }, error: null })
  mocks.list.mockResolvedValue({ data: { data: [] }, error: null })
})

describe('Plan artifact collection boundary', () => {
  it('creates with the session author and edit permission', async () => {
    const response = await POST(
      request('http://localhost/api', { title: 'Viz' }),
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
      expect.objectContaining({ title: 'Viz', authorUserId: 'usr_1' })
    )
  })

  it.each([
    { title: 'Viz', authorUserId: 'usr_other' },
    { title: 'Viz', authorExecutionId: 'agex_other' },
    { title: '' },
  ])('rejects forged authority %j', async (body) => {
    const response = await POST(request('http://localhost/api', body), context)
    expect(response.status).toBe(422)
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('lists with view permission and bounded cursors', async () => {
    const response = await GET(
      request('http://localhost/api?limit=5&starting_after=art_0'),
      context
    )
    expect(response.status).toBe(200)
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'delivery',
      permission: 'projects.view',
    })
    expect(mocks.list).toHaveBeenCalledWith('org_1', 'prj_1', {
      limit: 5,
      starting_after: 'art_0',
    })
  })

  it('rejects unbounded list queries', async () => {
    expect(
      (await GET(request('http://localhost/api?limit=500'), context)).status
    ).toBe(422)
    expect(mocks.list).not.toHaveBeenCalled()
  })

  it('maps service errors to HTTP statuses', async () => {
    mocks.create.mockResolvedValue({
      data: null,
      error: { code: 'projects/artifact-upload-failed', message: 'failed' },
    })
    const response = await POST(
      request('http://localhost/api', { title: 'Viz' }),
      context
    )
    expect(response.status).toBe(422)
  })
})
