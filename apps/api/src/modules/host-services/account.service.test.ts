import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { providers, setProvidersForTest } from '../../providers/index.js'
import { appMembershipsMeRetrieve } from './account.service.js'

const retrieve = vi.fn()
const resolveModules = vi.fn()
const args = [{ organizationId: 'org_current', appId: 'app_current' }] as const
const context = {
  organizationId: 'org_current',
  accessToken: 'session_token',
  requestId: 'req_current',
}

function membership() {
  return {
    app_slug: '876-projects',
    organization_id: 'org_current',
    entitled: true,
    entitled_modules: ['milestones'],
    effective_permissions: ['projects.view'],
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  retrieve.mockResolvedValue({ data: membership(), error: null })
  resolveModules.mockResolvedValue(['goals'])
  setProvidersForTest({
    identity: {
      ...providers.identity,
      appSlug: '876-projects',
      createHostAccountClient: () => ({
        appMemberships: { me: { retrieve } },
        appAccess: { start: vi.fn() },
      }),
    },
    entitlements: { ...providers.entitlements, resolveModules },
  })
})
afterEach(() => {
  setProvidersForTest()
  vi.unstubAllEnvs()
})

describe('browser membership entitlement projection', () => {
  it('projects canonical modules through the selected provider while preserving authorization', async () => {
    const input = membership()
    retrieve.mockResolvedValueOnce({ data: input, error: null })
    const result = await appMembershipsMeRetrieve([...args], context)
    expect(result).toEqual({
      data: { ...input, entitled_modules: ['goals'] },
      error: null,
    })
    expect(resolveModules).toHaveBeenCalledExactlyOnceWith('org_current', [
      'milestones',
    ])
    expect(input.entitled_modules).toEqual(['milestones'])
  })
  it('does not reuse identity module grants for an independently selected entitlement provider', async () => {
    vi.stubEnv('ENTITLEMENTS_PROVIDER', '876')
    await appMembershipsMeRetrieve([...args], context)
    expect(resolveModules).toHaveBeenCalledExactlyOnceWith(
      'org_current',
      undefined
    )
  })
  it('does not replace another application membership with Projects entitlements', async () => {
    const data = { ...membership(), app_slug: '876-invoice' }
    retrieve.mockResolvedValueOnce({ data, error: null })
    expect(await appMembershipsMeRetrieve([...args], context)).toEqual({
      data,
      error: null,
    })
    expect(resolveModules).not.toHaveBeenCalled()
  })
  it('preserves an inactive membership as denied without looking up or inventing module grants', async () => {
    const data = { ...membership(), entitled: false }
    retrieve.mockResolvedValueOnce({ data, error: null })
    expect(await appMembershipsMeRetrieve([...args], context)).toEqual({
      data: { ...data, entitled_modules: [] },
      error: null,
    })
    expect(resolveModules).not.toHaveBeenCalled()
  })
  it('reports cross-organization identity responses and entitlement outages as unavailable', async () => {
    retrieve.mockResolvedValueOnce({
      data: { ...membership(), organization_id: 'org_other' },
      error: null,
    })
    expect(
      (await appMembershipsMeRetrieve([...args], context)).error?.code
    ).toBe('projects/identity-unavailable')
    expect(resolveModules).not.toHaveBeenCalled()
    resolveModules.mockResolvedValueOnce(null)
    expect(
      (await appMembershipsMeRetrieve([...args], context)).error?.code
    ).toBe('projects/identity-unavailable')
  })
})
