import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ subscription: vi.fn(), modules: vi.fn() }))
vi.mock('../providers/workspace/service.js', () => ({
  create876WorkspaceServiceClient: () => ({
    apps: { entitlements: { retrieve: mocks.subscription } },
    modules: { entitlements: { list: mocks.modules } },
  }),
}))
vi.mock('./service-credential.js', () => ({ serviceCredential: vi.fn() }))
const { resolveCommercialModules } = await vi.importActual<
  typeof import('./module-entitlements.js')
>('./module-entitlements.js')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.subscription.mockResolvedValue({
    data: { app_id: 'rap_projects' },
    error: null,
  })
  mocks.modules.mockResolvedValue({
    data: { data: [{ key: 'cycles' }] },
    error: null,
  })
})

describe('commercial module resolution', () => {
  it('resolves the owning app grant through bounded Core resources', async () => {
    expect(await resolveCommercialModules('org_1')).toEqual(['cycles'])
    expect(mocks.subscription).toHaveBeenCalledWith({
      organizationId: 'org_1',
      appSlug: '876-projects',
    })
    expect(mocks.modules).toHaveBeenCalledWith('org_1', 'rap_projects')
  })
  it('distinguishes missing entitlement from unavailable identity', async () => {
    mocks.subscription.mockResolvedValueOnce({
      data: null,
      error: { code: 'subscription/not-found' },
    })
    expect(await resolveCommercialModules('org_1')).toEqual([])
    mocks.subscription.mockResolvedValueOnce({
      data: null,
      error: { code: 'network/offline' },
    })
    expect(await resolveCommercialModules('org_1')).toBeNull()
    expect(mocks.modules).not.toHaveBeenCalled()
  })
  it('fails closed on module lookup failure', async () => {
    mocks.modules.mockResolvedValueOnce({
      data: null,
      error: { code: 'network/offline' },
    })
    expect(await resolveCommercialModules('org_1')).toBeNull()
  })
})
