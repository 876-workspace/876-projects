import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ requireAccess: vi.fn(), start: vi.fn() }))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))
vi.mock('@/lib/clients/integration', () => ({
  integration: { startLinearImport: mocks.start },
}))

const { POST } = await import('./route.js')

const call = (body: unknown) =>
  POST(
    new NextRequest('http://localhost/api/import-jobs/linear', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  )

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAccess.mockResolvedValue({ response: null, orgId: 'org_1' })
})

describe('POST /api/import-jobs/linear', () => {
  it('starts the import and never echoes the token', async () => {
    mocks.start.mockResolvedValue({ data: { id: 'impj_1' }, error: null })
    const response = await call({ token: 'SECRET', tokenType: 'api-key' })
    expect(response.status).toBe(201)
    expect(mocks.start).toHaveBeenCalledWith('org_1', {
      token: 'SECRET',
      tokenType: 'api-key',
    })
    expect(await response.text()).not.toContain('SECRET')
  })

  it('rejects a missing token or unknown fields without echoing input', async () => {
    const response = await call({ token: '', extra: 'SECRET' })
    expect(response.status).toBe(400)
    expect(await response.text()).not.toContain('SECRET')
    expect(mocks.start).not.toHaveBeenCalled()
  })

  it('maps service errors', async () => {
    mocks.start.mockResolvedValue({
      data: null,
      error: { code: 'projects/tenant-not-found', message: 'No tenant.' },
    })
    expect((await call({ token: 'x' })).status).toBe(404)
  })

  it('returns the access response when denied', async () => {
    mocks.requireAccess.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })
    expect((await call({ token: 'x' })).status).toBe(403)
  })
})
