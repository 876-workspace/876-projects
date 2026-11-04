import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ subscription: vi.fn(), modules: vi.fn() }))
vi.mock('../workspace/service.js', () => ({
  create876WorkspaceServiceClient: () => ({
    apps: { entitlements: { retrieve: mocks.subscription } },
    modules: { entitlements: { list: mocks.modules } },
  }),
}))
import { resolveHostedModules } from './876.js'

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
  it('translates the persisted milestone grant without adding commercial capabilities', async () => {
    mocks.modules.mockResolvedValueOnce({
      data: { data: [{ key: 'milestones' }, { key: 'issues' }] },
      error: null,
    })
    expect(await resolveHostedModules('org_1')).toEqual(['goals', 'issues'])
  })
  it('translates a fresh verified identity snapshot without mutating it or repeating Core reads', async () => {
    const verified = Object.freeze(['milestones', 'goals', 'issues'])
    expect(await resolveHostedModules('org_1', verified)).toEqual([
      'goals',
      'issues',
    ])
    expect(verified).toEqual(['milestones', 'goals', 'issues'])
    expect(mocks.subscription).not.toHaveBeenCalled()
    expect(mocks.modules).not.toHaveBeenCalled()
  })
  it('resolves the owning app grant through bounded Core resources', async () => {
    expect(await resolveHostedModules('org_1')).toEqual(['cycles'])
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
    expect(await resolveHostedModules('org_1')).toEqual([])
    mocks.subscription.mockResolvedValueOnce({
      data: null,
      error: { code: 'network/offline' },
    })
    expect(await resolveHostedModules('org_1')).toBeNull()
    expect(mocks.modules).not.toHaveBeenCalled()
  })
  it('fails closed on module lookup failure', async () => {
    mocks.modules.mockResolvedValueOnce({
      data: null,
      error: { code: 'network/offline' },
    })
    expect(await resolveHostedModules('org_1')).toBeNull()
  })
})
