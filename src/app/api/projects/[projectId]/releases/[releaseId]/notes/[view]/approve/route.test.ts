import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  approveNotes: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    releases: {
      approveNotes: mocks.approveNotes,
    },
  },
}))

const { POST } = await import('./route.js')

const context = (view: string) => ({
  params: Promise.resolve({ projectId: 'prj_1', releaseId: 'rel_1', view }),
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({
    orgId: 'org_1',
    userId: 'usr_1',
    response: null,
  })
  mocks.approveNotes.mockResolvedValue({
    data: { id: 'rel_1', revision: 3 },
    error: null,
  })
})

describe('POST /api/projects/[projectId]/releases/[releaseId]/notes/[view]/approve', () => {
  it('requires releases.publish and rejects unknown view', async () => {
    mocks.access.mockResolvedValueOnce({
      response: new Response(null, { status: 403 }),
    })
    const forbidden = await POST(
      new Request(
        'http://localhost/api/projects/prj_1/releases/rel_1/notes/public/approve',
        { method: 'POST' }
      ),
      context('public')
    )
    expect(forbidden.status).toBe(403)
    expect(mocks.approveNotes).not.toHaveBeenCalled()

    const invalid = await POST(
      new Request(
        'http://localhost/api/projects/prj_1/releases/rel_1/notes/invalid/approve',
        { method: 'POST' }
      ),
      context('invalid')
    )
    expect(invalid.status).toBe(422)
    expect(mocks.approveNotes).not.toHaveBeenCalled()
  })

  it('forwards approveNotes with optional expectedRevision', async () => {
    const response = await POST(
      new Request(
        'http://localhost/api/projects/prj_1/releases/rel_1/notes/public/approve',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ expectedRevision: 2 }),
        }
      ),
      context('public')
    )
    expect(response.status).toBe(200)
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'projects',
      permission: 'releases.publish',
    })
    expect(mocks.approveNotes).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'rel_1',
      'public',
      { expectedRevision: 2 }
    )
  })
})
