import { afterEach, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('./credential.js', () => ({ getServiceCredential: () => ({}) }))
vi.mock('./projects.js', () => ({ fetchAsVerifiedProjectsActor: vi.fn() }))
vi.mock('@/lib/auth/api-context', () => ({
  getProjectsApiContext: async () => ({ orgId: 'org_current' }),
}))

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetModules()
})

it('sends the configured webhook token with the active organization', async () => {
  vi.stubEnv('PROJECTS_INTEGRATION_TOKEN', ' intc_test.secret ')
  const transport = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response(null, { status: 403 }))
  vi.stubGlobal('fetch', transport)
  const { integration } = await import('./integration.js')
  await integration.listWebhookEndpoints()
  expect(transport).toHaveBeenCalledOnce()
  const headers = new Headers(transport.mock.calls[0]?.[1]?.headers)
  expect(headers.get('authorization')).toBe('Bearer intc_test.secret')
  expect(headers.get('x-projects-organization-id')).toBe('org_current')
})
