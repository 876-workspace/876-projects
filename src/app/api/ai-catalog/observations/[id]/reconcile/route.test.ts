import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ auth: vi.fn(), reconcile: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.auth }))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    delivery: { catalog: { reconcileObservation: mocks.reconcile } },
  },
}))
const { POST } = await import('./route.js')
const params = Promise.resolve({ id: 'observation-a' })
const request = (body: unknown) =>
  new Request(
    'http://localhost/api/ai-catalog/observations/observation-a/reconcile',
    { method: 'POST', body: JSON.stringify(body) }
  )
beforeEach(() => {
  vi.clearAllMocks()
  mocks.auth.mockResolvedValue({
    response: null,
    orgId: 'session-org',
    userId: 'session-user',
  })
})
describe('catalogue observation review authorization', () => {
  it('requires Delivery management permission before any mutation', async () => {
    mocks.auth.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })
    expect((await POST(request({ action: 'reject' }), { params })).status).toBe(
      403
    )
    expect(mocks.auth).toHaveBeenCalledWith({
      module: 'delivery',
      permission: 'delivery.manage',
    })
    expect(mocks.reconcile).not.toHaveBeenCalled()
  })
  it('rejects caller-selected tenant and organization identities', async () => {
    for (const body of [
      { action: 'resolve', modelKey: 'model', tenantId: 'other' },
      { action: 'reject', organizationId: 'other' },
    ]) {
      expect((await POST(request(body), { params })).status).toBe(422)
    }
    expect(mocks.reconcile).not.toHaveBeenCalled()
  })
  it('uses only the authenticated organization and preserves the application envelope', async () => {
    const result = {
      data: { id: 'observation-a', resolutionStatus: 'resolved' },
      error: null,
    }
    mocks.reconcile.mockResolvedValue(result)
    const response = await POST(
      request({ action: 'resolve', modelKey: 'model', note: 'Verified' }),
      { params }
    )
    expect(mocks.reconcile).toHaveBeenCalledWith(
      'session-org',
      'observation-a',
      { action: 'resolve', modelKey: 'model', note: 'Verified' }
    )
    expect(await response.json()).toEqual(result)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
  })
})
