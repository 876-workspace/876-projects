import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  retrieve: vi.fn(),
  resolveEnabledFeatures: vi.fn(),
  resolvePlatformAppId: vi.fn(),
  modulesList: vi.fn(),
  tenantsEnsure: vi.fn(),
}))

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react')
  return { ...actual, cache: <T>(fn: T) => fn }
})
vi.mock('@/lib/clients/account', () => ({
  getAccount: async () => ({
    appMemberships: { me: { retrieve: mocks.retrieve } },
  }),
}))
vi.mock('@/lib/features', () => ({
  resolveEnabledFeatures: mocks.resolveEnabledFeatures,
}))
vi.mock('@/lib/clients/platform-app', () => ({
  resolvePlatformAppId: mocks.resolvePlatformAppId,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    get modules() {
      return { list: mocks.modulesList }
    },
    get tenants() {
      return { ensure: mocks.tenantsEnsure }
    },
  },
}))

const { canAccess, hasAccessFeature, resolveAccessContext } =
  await import('./access-context.js')

function membership(overrides: Record<string, unknown> = {}) {
  return {
    status: 'active',
    assigned: true,
    entitled: true,
    revoked_at: null,
    effective_permissions: ['requests.view', 'customers.view'],
    entitled_modules: ['projects', 'issues'],
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.resolvePlatformAppId.mockResolvedValue('rap_crm')
  mocks.resolveEnabledFeatures.mockResolvedValue([])
  mocks.modulesList.mockResolvedValue({ data: { data: [] }, error: null })
  mocks.tenantsEnsure.mockResolvedValue({
    data: { id: 'prjten_1' },
    error: null,
  })
})

describe('Projects access context', () => {
  it('uses effective permissions unchanged', async () => {
    mocks.retrieve.mockResolvedValue({ data: membership(), error: null })
    await expect(
      resolveAccessContext('user_1', 'org_1')
    ).resolves.toMatchObject({
      status: 'ok',
      context: { permissions: ['requests.view', 'customers.view'] },
    })
  })
  it('uses the self-scoped membership endpoint with exact arguments', async () => {
    mocks.retrieve.mockResolvedValue({ data: membership(), error: null })
    await resolveAccessContext('user_2', 'org_2')
    expect(mocks.retrieve).toHaveBeenCalledWith({
      organizationId: 'org_2',
      appId: 'rap_crm',
    })
  })
  it('reports an unresolved platform app id as unavailable without asking for a membership', async () => {
    // Regression: the app id was hard-coded as `app_876-<slug>` while real ids
    // are generated per environment, so every request 404'd and every member
    // was told access could not be verified.
    mocks.resolvePlatformAppId.mockResolvedValue(null)

    await expect(resolveAccessContext('user_x', 'org_x')).resolves.toEqual({
      status: 'unavailable',
      code: 'platform/app-unresolved',
    })
    expect(mocks.retrieve).not.toHaveBeenCalled()
  })

  it('resolves the platform app id from the organization entitlement', async () => {
    mocks.retrieve.mockResolvedValue({ data: membership(), error: null })

    await resolveAccessContext('user_y', 'org_y')

    expect(mocks.resolvePlatformAppId).toHaveBeenCalledTimes(1)
    expect(mocks.resolvePlatformAppId).toHaveBeenCalledWith('org_y')
  })

  it('reports an endpoint error as unavailable', async () => {
    mocks.retrieve.mockResolvedValue({
      data: null,
      error: { code: 'platform/down' },
    })
    await expect(resolveAccessContext('user_3', 'org_3')).resolves.toEqual({
      status: 'unavailable',
      code: 'platform/down',
    })
  })
  it('reports an empty endpoint result as unavailable', async () => {
    mocks.retrieve.mockResolvedValue({ data: null, error: null })
    await expect(resolveAccessContext('user_4', 'org_4')).resolves.toEqual({
      status: 'unavailable',
      code: 'platform/unavailable',
    })
  })
  it('fails closed for an inactive membership', async () => {
    mocks.retrieve.mockResolvedValue({
      data: membership({ status: 'inactive' }),
      error: null,
    })
    await expect(
      resolveAccessContext('user_5', 'org_5')
    ).resolves.toMatchObject({ status: 'ok', context: { permissions: [] } })
  })
  it('fails closed for a revoked membership', async () => {
    mocks.retrieve.mockResolvedValue({
      data: membership({ revoked_at: 1 }),
      error: null,
    })
    await expect(
      resolveAccessContext('user_6', 'org_6')
    ).resolves.toMatchObject({ status: 'ok', context: { permissions: [] } })
  })
  it('keeps permissions when rollout evaluation reports no available features', async () => {
    mocks.retrieve.mockResolvedValue({ data: membership(), error: null })
    mocks.modulesList.mockResolvedValue({ data: { data: [] }, error: null })
    mocks.resolveEnabledFeatures.mockResolvedValue([])
    await expect(
      resolveAccessContext('user_7', 'org_7')
    ).resolves.toMatchObject({
      status: 'ok',
      context: {
        permissions: ['requests.view', 'customers.view'],
        features: [],
      },
    })
  })
  it('maps entitled modules into the context and keeps features empty', async () => {
    mocks.retrieve.mockResolvedValue({ data: membership(), error: null })
    mocks.resolveEnabledFeatures.mockResolvedValue([])
    await expect(
      resolveAccessContext('user_8', 'org_8')
    ).resolves.toMatchObject({
      status: 'ok',
      context: { modules: ['projects', 'issues'], features: [] },
    })
  })
  it('keeps experiments empty', async () => {
    mocks.retrieve.mockResolvedValue({ data: membership(), error: null })
    await expect(
      resolveAccessContext('user_9', 'org_9')
    ).resolves.toMatchObject({ status: 'ok', context: { experiments: {} } })
  })
  it('subtracts organization disables while preserving independent permissions and rollout', async () => {
    mocks.retrieve.mockResolvedValue({
      data: membership({
        entitled_modules: ['cycles', 'delivery'],
        effective_permissions: ['projects.view', 'delivery.view'],
      }),
      error: null,
    })
    mocks.modulesList.mockResolvedValue({
      data: { data: [{ module: 'cycles', isEnabled: false }] },
      error: null,
    })
    mocks.resolveEnabledFeatures.mockResolvedValue(['projects-agents'])
    expect(await resolveAccessContext('usr_1', 'org_1')).toEqual({
      status: 'ok',
      context: {
        subject: { userId: 'usr_1' },
        modules: ['delivery'],
        permissions: ['projects.view', 'delivery.view'],
        features: ['projects-agents'],
        experiments: {},
      },
    })
  })
  it('reports organization-state outage rather than inventing default availability', async () => {
    mocks.retrieve.mockResolvedValue({ data: membership(), error: null })
    mocks.modulesList.mockResolvedValue({
      data: null,
      error: { code: 'projects/identity-unavailable' },
    })
    expect(await resolveAccessContext('usr_1', 'org_1')).toEqual({
      status: 'unavailable',
      code: 'projects/identity-unavailable',
    })
    expect(mocks.tenantsEnsure).not.toHaveBeenCalled()
  })
  it('provisions a missing Projects tenant on first entry for an actively entitled Cloud org', async () => {
    mocks.retrieve.mockResolvedValue({ data: membership(), error: null })
    mocks.modulesList
      .mockResolvedValueOnce({
        data: null,
        error: { code: 'projects/tenant-not-found' },
      })
      .mockResolvedValueOnce({ data: { data: [] }, error: null })
    expect(await resolveAccessContext('usr_new', 'org_new')).toEqual({
      status: 'ok',
      context: {
        subject: { userId: 'usr_new' },
        modules: ['projects', 'issues'],
        permissions: ['requests.view', 'customers.view'],
        features: [],
        experiments: {},
      },
    })
    expect(mocks.tenantsEnsure).toHaveBeenCalledWith('org_new', {
      onboarding: true,
    })
    expect(mocks.modulesList).toHaveBeenCalledTimes(2)
  })
  it('surfaces tenant provisioning failure as unavailable rather than silently succeeding', async () => {
    mocks.retrieve.mockResolvedValue({ data: membership(), error: null })
    mocks.modulesList.mockResolvedValue({
      data: null,
      error: { code: 'projects/tenant-not-found' },
    })
    mocks.tenantsEnsure.mockResolvedValue({
      data: null,
      error: { code: 'projects/internal-error' },
    })
    expect(await resolveAccessContext('usr_fail', 'org_fail')).toEqual({
      status: 'unavailable',
      code: 'projects/internal-error',
    })
  })
  it('answers permission and feature helpers without fetching', async () => {
    mocks.retrieve.mockResolvedValue({ data: membership(), error: null })
    const result = await resolveAccessContext('user_10', 'org_10')
    if (result.status !== 'ok') throw new Error('Expected access context')
    expect(canAccess(result.context, 'requests.view')).toBe(true)
    expect(hasAccessFeature(result.context, 'crm-search-bar')).toBe(false)
  })
})
