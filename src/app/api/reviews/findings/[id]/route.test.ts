import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireApiAccess: vi.fn(),
  update: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireApiAccess,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { reviews: { findings: { update: mocks.update } } },
}))

const { PATCH } = await import('./route')

const context = { params: Promise.resolve({ id: 'fnd_1' }) }

describe('PATCH /api/reviews/findings/[id]', () => {
  beforeEach(() => {
    mocks.requireApiAccess.mockResolvedValue({ orgId: 'org_1' })
  })

  it('returns 400 for a body that is not valid JSON', async () => {
    const response = await PATCH(
      new Request('http://localhost/api/reviews/findings/fnd_1', {
        method: 'PATCH',
        body: '{not json',
      }),
      context
    )
    expect(response.status).toBe(400)
    expect(mocks.update).not.toHaveBeenCalled()
  })
})
