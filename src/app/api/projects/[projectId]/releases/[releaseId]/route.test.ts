import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  page: vi.fn(),
  retrieve: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    releases: {
      page: mocks.page,
      retrieve: mocks.retrieve,
      update: mocks.update,
      remove: mocks.remove,
    },
  },
}))

const { GET, PATCH, DELETE } = await import('./route.js')

const context = {
  params: Promise.resolve({ projectId: 'prj_1', releaseId: 'rel_1' }),
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({
    orgId: 'org_1',
    userId: 'usr_1',
    response: null,
  })
  mocks.page.mockResolvedValue({ data: { release: { id: 'rel_1' } }, error: null })
  mocks.retrieve.mockResolvedValue({ data: { id: 'rel_1' }, error: null })
  mocks.update.mockResolvedValue({
    data: { id: 'rel_1', status: 'candidate', revision: 2 },
    error: null,
  })
  mocks.remove.mockResolvedValue({ data: { deleted: true }, error: null })
})

describe('/api/projects/[projectId]/releases/[releaseId]', () => {
  it('loads retrieve when detail=1 and page otherwise', async () => {
    await GET(
      new Request('http://localhost/api/projects/prj_1/releases/rel_1?detail=1'),
      context
    )
    expect(mocks.retrieve).toHaveBeenCalledWith('org_1', 'prj_1', 'rel_1')

    await GET(
      new Request('http://localhost/api/projects/prj_1/releases/rel_1'),
      context
    )
    expect(mocks.page).toHaveBeenCalledWith('org_1', 'prj_1', 'rel_1')
  })

  it('requires expectedRevision on PATCH', async () => {
    const response = await PATCH(
      new Request('http://localhost/api/projects/prj_1/releases/rel_1', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'candidate' }),
      }),
      context
    )
    expect(response.status).toBe(422)
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('forwards valid PATCH with releases.manage', async () => {
    const response = await PATCH(
      new Request('http://localhost/api/projects/prj_1/releases/rel_1', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ expectedRevision: 1, status: 'candidate' }),
      }),
      context
    )
    expect(response.status).toBe(200)
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'projects',
      permission: 'releases.manage',
    })
    expect(mocks.update).toHaveBeenCalledWith('org_1', 'prj_1', 'rel_1', {
      expectedRevision: 1,
      status: 'candidate',
    })
  })

  it('deletes with expectedRevision', async () => {
    const response = await DELETE(
      new Request(
        'http://localhost/api/projects/prj_1/releases/rel_1?expectedRevision=3',
        { method: 'DELETE' }
      ),
      context
    )
    expect(response.status).toBe(200)
    expect(mocks.remove).toHaveBeenCalledWith('org_1', 'prj_1', 'rel_1', 3)
  })
})
