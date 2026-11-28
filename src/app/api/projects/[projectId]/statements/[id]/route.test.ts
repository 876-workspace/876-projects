import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  update: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { knowledge: { statements: { update: mocks.update } } },
}))

const { PATCH } = await import('./route.js')

const ctx = (projectId = 'prj_a') => ({
  params: Promise.resolve({ projectId, id: 'swst_1' }),
})
const patch = (body: unknown) =>
  new Request('http://localhost/x', {
    method: 'PATCH',
    body: JSON.stringify(body),
  })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAccess.mockResolvedValue({
    response: null,
    orgId: 'org_a',
    userId: 'usr_1',
  })
})

describe('PATCH /api/projects/[projectId]/statements/[id]', () => {
  it('asks for the documentation permission and stops when it is refused', async () => {
    mocks.requireAccess.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })
    const response = await PATCH(
      patch({ expectedRevision: 1, intent: 'agreed' }),
      ctx()
    )
    expect(response.status).toBe(403)
    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'documentation',
      permission: 'docs.maintain',
    })
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('writes only in the caller organization, whatever the body says', async () => {
    mocks.update.mockResolvedValue({ data: { id: 'swst_1' }, error: null })
    const response = await PATCH(
      patch({ expectedRevision: 2, intent: 'agreed' }),
      ctx()
    )
    expect(response.status).toBe(200)
    expect(mocks.update).toHaveBeenCalledWith(
      'org_a',
      'prj_a',
      'swst_1',
      { expectedRevision: 2, intent: 'agreed' },
      expect.anything()
    )
    const other = await PATCH(
      patch({ expectedRevision: 2, intent: 'agreed', organizationId: 'org_b' }),
      ctx()
    )
    expect(other.status).toBe(422)
    expect(mocks.update).toHaveBeenCalledTimes(1)
  })

  it('answers not found for a private project the caller is not in', async () => {
    mocks.update.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/project-not-found',
        message: 'Project not found',
      },
    })
    const response = await PATCH(
      patch({ expectedRevision: 1, reviewed: true }),
      ctx('prj_private')
    )
    expect(response.status).toBe(404)
  })

  it('keeps a revision conflict distinguishable', async () => {
    mocks.update.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/knowledge-conflict',
        message: 'Changed since you read it',
      },
    })
    const response = await PATCH(
      patch({ expectedRevision: 1, intent: 'agreed' }),
      ctx()
    )
    expect(response.status).toBe(409)
  })
})
