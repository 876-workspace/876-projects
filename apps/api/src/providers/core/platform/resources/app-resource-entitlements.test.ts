import { describe, expect, it, vi } from 'vitest'
import {
  create876PlatformClient,
  appResourceEntitlementsSchema,
} from '../index.js'
import { testCredential } from '../test-credential.js'
vi.mock('server-only', () => ({}))

describe('Core resource entitlement read contract', () => {
  it('keeps unresolved audit values inside the User lookup path segment', async () => {
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json({ data: { id: 'agent/example?scope=all' }, error: null })
      )
    const core = create876PlatformClient({
      baseUrl: 'https://core.example',
      fetch: transport,
      credential: testCredential().credential,
    })
    await core.users.retrieve({ id: 'agent/example?scope=all' })
    expect(transport.mock.calls[0][0]).toBe(
      'https://core.example/users/agent%2Fexample%3Fscope%3Dall'
    )
  })
  it('uses scoped Core credentials and an organization/app resource URL', async () => {
    const payload = {
      object: 'app_resource_entitlements',
      organization_id: 'org 1',
      app_slug: '876-projects',
      entitlements: { 'teams.max': 10, 'teams.private': false },
    }
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ data: payload, error: null }))
    const { credential, headersFor } = testCredential()
    const core = create876PlatformClient({
      baseUrl: 'https://core.example',
      fetch: transport,
      credential,
    })
    expect(
      await core.appResourceEntitlements.retrieve({
        organizationId: 'org 1',
        appSlug: '876-projects',
      })
    ).toEqual({ data: payload, error: null })
    expect(transport.mock.calls[0][0]).toBe(
      'https://core.example/organizations/org%201/apps/by-slug/876-projects/resource-entitlements'
    )
    expect(headersFor).toHaveBeenCalledWith('core')
    expect(Object.keys(core.appResourceEntitlements)).toEqual(['retrieve'])
  })
  it('distinguishes explicit unlimited/false/zero from missing or malformed grants', () => {
    const base = {
      object: 'app_resource_entitlements',
      organization_id: 'org1',
      app_slug: '876-projects',
    }
    expect(
      appResourceEntitlementsSchema.parse({
        ...base,
        entitlements: {
          'teams.max': null,
          'teams.private': false,
          'teams.hierarchyDepth': 0,
        },
      }).entitlements
    ).toEqual({
      'teams.max': null,
      'teams.private': false,
      'teams.hierarchyDepth': 0,
    })
    expect(
      appResourceEntitlementsSchema.safeParse({
        ...base,
        entitlements: { 'teams.max': -1 },
      }).success
    ).toBe(false)
    expect(
      appResourceEntitlementsSchema.safeParse({
        ...base,
        entitlements: { 'teams.max': 'unlimited' },
      }).success
    ).toBe(false)
  })
})
