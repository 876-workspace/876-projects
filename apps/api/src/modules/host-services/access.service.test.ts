import { beforeEach, describe, expect, it, vi } from 'vitest'
import { providers, setProvidersForTest } from '../../providers/index.js'

const mocks = vi.hoisted(() => ({ start: vi.fn(), modules: vi.fn() }))
vi.mock('../module-state/index.js', () => ({ listModuleStates: mocks.modules }))

const { accessStart } = await import('./access.service.js')

const answer = (organizationId: string | null) => ({
  user: { id: 'usr_1', status: 'active' },
  memberships: [],
  organization_id: organizationId,
  subscription: null,
  membership: null,
  features: [],
})
const read = (preferredOrganizationId: string | null = null, token = 'tok') =>
  accessStart([{ appSlug: '876-projects', preferredOrganizationId }], {
    accessToken: token,
    organizationId: '',
  })

beforeEach(() => {
  setProvidersForTest({
    identity: {
      ...providers.identity,
      createHostAccountClient: () => ({
        appMemberships: { me: { retrieve: vi.fn() } },
        appAccess: { start: mocks.start },
      }),
    },
  })
  mocks.start.mockResolvedValue({ data: answer('org_1'), error: null })
  mocks.modules.mockResolvedValue({ data: [], error: null })
})

describe('access start', () => {
  it('reads modules for the organization the provider chose, every time', async () => {
    await read('org_2')
    const second = await read('org_2')

    expect(mocks.start).toHaveBeenCalledWith('876-projects', {
      organizationId: 'org_2',
    })
    expect(second.data).toMatchObject({
      organizationId: 'org_1',
      modules: [],
      modulesErrorCode: null,
    })
    expect(mocks.modules).toHaveBeenLastCalledWith('org_1')
    // An answer about access is never kept for another request.
    expect(mocks.start).toHaveBeenCalledTimes(2)
  })

  it('keeps the person’s answer when the modules fail, with the reason', async () => {
    mocks.modules.mockResolvedValue({
      data: null,
      error: { code: 'projects/tenant-not-found' },
    })
    expect((await read()).data).toMatchObject({
      user: { id: 'usr_1' },
      modules: null,
      modulesErrorCode: 'projects/tenant-not-found',
    })

    mocks.modules.mockRejectedValue(new Error('database is down'))
    expect((await read()).data?.modulesErrorCode).toBe(
      'projects/internal-error'
    )
  })

  it('reads no modules for a person with no organization', async () => {
    mocks.start.mockResolvedValue({ data: answer(null), error: null })

    expect((await read()).data).toMatchObject({
      organizationId: null,
      modules: null,
      modulesErrorCode: null,
    })
    expect(mocks.modules).not.toHaveBeenCalled()
  })

  it('passes a refusal through and asks nothing without a person’s token', async () => {
    mocks.start.mockResolvedValue({
      data: null,
      error: { code: 'auth/invalid-token', message: 'Ended.' },
    })
    expect((await read()).error?.code).toBe('auth/invalid-token')

    mocks.start.mockClear()
    expect((await read(null, '')).error?.code).toBe('auth/no-session')
    expect(mocks.start).not.toHaveBeenCalled()
  })
})
