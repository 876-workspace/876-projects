import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  updateNotes: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    releases: {
      updateNotes: mocks.updateNotes,
    },
  },
}))

const { PATCH } = await import('./route.js')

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
  mocks.updateNotes.mockResolvedValue({
    data: { id: 'rel_1', revision: 2, warnings: [] },
    error: null,
  })
})

describe('PATCH /api/projects/[projectId]/releases/[releaseId]/notes', () => {
  it('enforces auth response and rejects invalid payload without calling SDK', async () => {
    mocks.access.mockResolvedValueOnce({
      response: new Response(null, { status: 403 }),
    })
    const forbidden = await PATCH(
      new Request('http://localhost/api/projects/prj_1/releases/rel_1/notes', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ expectedRevision: 1, notes: {} }),
      }),
      context
    )
    expect(forbidden.status).toBe(403)
    expect(mocks.updateNotes).not.toHaveBeenCalled()

    const invalid = await PATCH(
      new Request('http://localhost/api/projects/prj_1/releases/rel_1/notes', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ notes: {} }),
      }),
      context
    )
    expect(invalid.status).toBe(422)
    expect(mocks.updateNotes).not.toHaveBeenCalled()
  })

  it('requires releases.manage and forwards updateNotes', async () => {
    const response = await PATCH(
      new Request('http://localhost/api/projects/prj_1/releases/rel_1/notes', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          expectedRevision: 1,
          genericStoreText: true,
          notes: { public: { body: 'Release overview' } },
        }),
      }),
      context
    )
    expect(response.status).toBe(200)
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'projects',
      permission: 'releases.manage',
    })
    expect(mocks.updateNotes).toHaveBeenCalledWith('org_1', 'prj_1', 'rel_1', {
      expectedRevision: 1,
      genericStoreText: true,
      notes: { public: { body: 'Release overview' } },
    })
  })
})
