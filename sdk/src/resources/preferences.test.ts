import { beforeEach, describe, expect, it, vi } from 'vitest'
import { testCredential } from '../test-credential.js'

vi.mock('server-only', () => ({}))

import { createProjectsClient } from '../client.js'

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify({ data, error: null }), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

describe('resources — preferences', () => {
  const fetch = vi.fn<typeof globalThis.fetch>()
  const client = createProjectsClient({
    baseUrl: 'http://projects.test',
    credential: testCredential().credential,
    fetch,
  })

  beforeEach(() => {
    fetch.mockReset()
  })

  it('set PUTs preference value and sends actor headers', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({
        id: 'pref_1',
        organizationId: 'org_1',
        key: 'planning.repoStorage',
        scopeType: 'organization',
        scopeId: 'org_1',
        value: 'permanent',
        locked: false,
        revision: 1,
        updatedBy: 'usr_1',
        createdAt: 1700000000,
        updatedAt: 1700000000,
      })
    )

    const result = await client.preferences.set(
      'org_1',
      'planning.repoStorage',
      {
        scopeType: 'organization',
        scopeId: 'org_1',
        value: 'permanent',
      },
      {
        actorUserId: 'usr_1',
        actorPermissions: ['settings.edit', 'projects.view'],
      }
    )

    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      id: 'pref_1',
      key: 'planning.repoStorage',
      value: 'permanent',
    })
    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/preferences/planning.repoStorage',
      expect.objectContaining({
        method: 'PUT',
        headers: expect.objectContaining({
          'x-actor-user-id': 'usr_1',
          'x-actor-permissions': 'settings.edit,projects.view',
        }),
      })
    )
  })

  it('clear DELETEs preference override and sends actor headers', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({
        cleared: true,
      })
    )

    const result = await client.preferences.clear(
      'org_1',
      'planning.repoStorage',
      {
        scopeType: 'organization',
        scopeId: 'org_1',
      },
      {
        actorUserId: 'usr_2',
        actorPermissions: ['settings.edit'],
      }
    )

    expect(result.error).toBeNull()
    expect(result.data).toEqual({ cleared: true })
    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/preferences/planning.repoStorage?scopeType=organization&scopeId=org_1',
      expect.objectContaining({
        method: 'DELETE',
        headers: expect.objectContaining({
          'x-actor-user-id': 'usr_2',
          'x-actor-permissions': 'settings.edit',
        }),
      })
    )
  })

  it('set without actor headers does not include x-actor headers', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({
        id: 'pref_2',
        organizationId: 'org_1',
        key: 'planning.repoStorage',
        scopeType: 'user',
        scopeId: 'usr_1',
        value: 'never',
        locked: false,
        revision: 2,
        updatedBy: 'usr_1',
        createdAt: 1700000000,
        updatedAt: 1700000001,
      })
    )

    const result = await client.preferences.set(
      'org_1',
      'planning.repoStorage',
      {
        scopeType: 'user',
        scopeId: 'usr_1',
        value: 'never',
      }
    )

    expect(result.error).toBeNull()
    const callHeaders = (fetch.mock.calls[0][1] as RequestInit)
      .headers as Record<string, string>
    expect(callHeaders['x-actor-user-id']).toBeUndefined()
    expect(callHeaders['x-actor-permissions']).toBeUndefined()
  })
})
