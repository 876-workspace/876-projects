import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveAccess: vi.fn(),
  createGoalComment: vi.fn(),
}))

vi.mock('@/lib/portal-access', () => ({
  resolvePortalApiAccess: mocks.resolveAccess,
}))
vi.mock('@/lib/clients/portal', () => ({
  getPortalClient: () => ({
    createGoalComment: mocks.createGoalComment,
  }),
}))

const { POST } = await import('./route.js')

function request(body: unknown) {
  return new Request(
    'http://localhost/api/portal/prj_1/goals/mls_1/comments',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }
  )
}

const context = {
  params: Promise.resolve({ projectId: 'prj_1', goalId: 'mls_1' }),
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.resolveAccess.mockResolvedValue({
    access: { orgId: 'org_1', userId: 'usr_client' },
  })
  mocks.createGoalComment.mockResolvedValue({
    data: {
      object: 'portal.goal-comment',
      id: 'mcm_1',
      goalId: 'mls_1',
      authorUserId: 'usr_client',
      body: 'Goal note',
      createdAt: 1787767400,
      updatedAt: 1787767400,
    },
    error: null,
  })
})

describe('POST /api/portal/[projectId]/goals/[goalId]/comments', () => {
  it('denies without a live grant instead of leaking existence', async () => {
    mocks.resolveAccess.mockResolvedValue({
      access: undefined,
      response: new Response(JSON.stringify({ error: 'Not found.' }), {
        status: 404,
      }),
    })

    const response = await POST(request({ body: 'Goal note' }), context)

    expect(response.status).toBe(404)
    expect(mocks.createGoalComment).not.toHaveBeenCalled()
  })

  it('rejects empty comments', async () => {
    const response = await POST(request({ body: '' }), context)

    expect(response.status).toBe(422)
    expect(mocks.createGoalComment).not.toHaveBeenCalled()
  })

  it('delegates the verified write to the portal client', async () => {
    const response = await POST(request({ body: 'Goal note' }), context)

    expect(response.status).toBe(201)
    expect(mocks.createGoalComment).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'mls_1',
      { body: 'Goal note' }
    )
    const payload = await response.json()
    expect(payload.data.object).toBe('portal.goal-comment')
    expect(payload.data).not.toHaveProperty('tenantId')
  })

  it('hides goals outside the client grant', async () => {
    mocks.createGoalComment.mockResolvedValue({
      data: null,
      error: { code: 'projects/goal-not-found', message: 'Not found.' },
    })

    const response = await POST(request({ body: 'Goal note' }), context)

    expect(response.status).toBe(404)
  })
})
