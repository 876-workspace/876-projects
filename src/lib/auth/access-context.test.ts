import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  start: vi.fn(),
  modulesList: vi.fn(),
  tenantsEnsure: vi.fn(),
}))

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react')
  return { ...actual, cache: <T>(fn: T) => fn }
})
vi.mock('./access-start.js', () => ({ getAccessStart: mocks.start }))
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

/** The request's one access answer, for the person and organization asked. */
function answers(
  userId: string,
  organizationId: string,
  overrides: Record<string, unknown> = {}
) {
  mocks.start.mockResolvedValue({
    data: {
      user: { id: userId, status: 'active' },
      organizationId,
      subscription: { app_id: 'rap_crm', status: 'active' },
      membership: membership(),
      features: [],
      modules: [],
      modulesErrorCode: null,
      ...overrides,
    },
    error: null,
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.tenantsEnsure.mockResolvedValue({
    data: { id: 'prjten_1' },
    error: null,
  })
  mocks.modulesList.mockResolvedValue({ data: { data: [] }, error: null })
})

describe('Projects access context', () => {
  it('uses effective permissions unchanged, with no other read', async () => {
    answers('user_1', 'org_1')
    await expect(
      resolveAccessContext('user_1', 'org_1')
    ).resolves.toMatchObject({
      status: 'ok',
      context: { permissions: ['requests.view', 'customers.view'] },
    })
    expect(mocks.modulesList).not.toHaveBeenCalled()
  })
  it('never uses an answer about another organization or person', async () => {
    answers('user_1', 'org_1')
    const refused = { status: 'unavailable', code: 'platform/unavailable' }
    await expect(resolveAccessContext('user_1', 'org_2')).resolves.toEqual(
      refused
    )
    await expect(resolveAccessContext('user_2', 'org_1')).resolves.toEqual(
      refused
    )
  })
  it.each([
    ['there is no entitlement', { subscription: null }, 'app-unresolved'],
    ['there is no membership', { membership: null }, 'unavailable'],
  ])('is unavailable when %s', async (_case, overrides, code) => {
    answers('user_x', 'org_x', overrides)
    await expect(resolveAccessContext('user_x', 'org_x')).resolves.toEqual({
      status: 'unavailable',
      code: `platform/${code}`,
    })
  })
  it('reports a failed access read with its code', async () => {
    mocks.start.mockResolvedValue({
      data: null,
      error: { code: 'platform/down' },
    })
    await expect(resolveAccessContext('user_3', 'org_3')).resolves.toEqual({
      status: 'unavailable',
      code: 'platform/down',
    })
  })
  it.each([
    ['an inactive', { status: 'inactive' }],
    ['a revoked', { revoked_at: 1 }],
    ['an unassigned', { assigned: false }],
  ])('fails closed for %s membership', async (_case, overrides) => {
    answers('user_5', 'org_5', {
      membership: membership(overrides),
      features: [{ slug: 'projects-agents' }],
    })
    await expect(
      resolveAccessContext('user_5', 'org_5')
    ).resolves.toMatchObject({
      status: 'ok',
      context: { permissions: [], modules: [], features: [] },
    })
  })
  it('subtracts organization disables while preserving independent permissions and rollout', async () => {
    answers('usr_1', 'org_1', {
      membership: membership({
        entitled_modules: ['cycles', 'delivery'],
        effective_permissions: ['projects.view', 'delivery.view'],
      }),
      modules: [{ module: 'cycles', isEnabled: false }],
      features: [{ slug: 'projects-agents' }],
    })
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
    answers('usr_1', 'org_1', {
      modules: null,
      modulesErrorCode: 'projects/identity-unavailable',
    })
    expect(await resolveAccessContext('usr_1', 'org_1')).toEqual({
      status: 'unavailable',
      code: 'projects/identity-unavailable',
    })
    expect(mocks.tenantsEnsure).not.toHaveBeenCalled()
  })
  it('provisions a missing Projects tenant on first entry for an actively entitled Cloud org', async () => {
    answers('usr_new', 'org_new', {
      modules: null,
      modulesErrorCode: 'projects/tenant-not-found',
    })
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
    expect(mocks.modulesList).toHaveBeenCalledTimes(1)
  })
  it('surfaces tenant provisioning failure as unavailable rather than silently succeeding', async () => {
    answers('usr_fail', 'org_fail', {
      modules: null,
      modulesErrorCode: 'projects/tenant-not-found',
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
    answers('user_10', 'org_10')
    const result = await resolveAccessContext('user_10', 'org_10')
    if (result.status !== 'ok') throw new Error('Expected access context')
    expect(canAccess(result.context, 'requests.view')).toBe(true)
    expect(hasAccessFeature(result.context, 'crm-search-bar')).toBe(false)
  })
})
