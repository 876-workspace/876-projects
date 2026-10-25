import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))

const { POST } = await import('./route.js')

const context = { params: Promise.resolve({ projectId: 'prj_1' }) }

function post(body: unknown) {
  return new Request('http://localhost/api/projects/prj_1/invoice-drafts', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAccess.mockResolvedValue({
    response: null,
    orgId: 'org_1',
    userId: 'usr_1',
  })
})

describe('POST /api/projects/[projectId]/invoice-drafts', () => {
  it('requires the projects edit permission', async () => {
    await POST(post({ from: 1, to: 2 }), context)

    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'project-finance',
      permission: 'projects.edit',
    })
  })

  it('answers 410 and points at Billing instead of drafting in Projects', async () => {
    const response = await POST(post({ from: 1, to: 2 }), context)

    expect(response.status).toBe(410)
    const body = await response.json()
    expect(body.error.message).toMatch(/moved to billing/i)
  })

  it('answers the authorization failure first', async () => {
    mocks.requireAccess.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })

    const response = await POST(post({ from: 1, to: 2 }), context)

    expect(response.status).toBe(403)
  })
})
