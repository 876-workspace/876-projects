import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ auth: vi.fn(), promote: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.auth }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { delivery: { reports: { promote: mocks.promote } } },
}))
const { POST } = await import('./route.js')
const context = { params: Promise.resolve({ reportId: 'report' }) }
beforeEach(() => vi.clearAllMocks())

describe('report promotion adapter', () => {
  it('requires Docs maintenance authority before invoking the server service', async () => {
    mocks.auth.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })
    expect(
      (
        await POST(
          new Request('http://localhost/api', { method: 'POST' }),
          context
        )
      ).status
    ).toBe(403)
    expect(mocks.promote).not.toHaveBeenCalled()
    expect(mocks.auth).toHaveBeenCalledWith({
      module: ['delivery', 'documentation'],
      anyPermission: ['docs.maintain', 'projects.edit'],
    })
  })
})
