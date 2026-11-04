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

describe('resources — modules', () => {
  const fetch = vi.fn<typeof globalThis.fetch>()
  const client = createProjectsClient({
    baseUrl: 'http://projects.test',
    credential: testCredential().credential,
    fetch,
  })

  beforeEach(() => {
    fetch.mockReset()
  })

  it('list resolves the canonical snake_case list envelope', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({
        object: 'list',
        data: [
          {
            object: 'project-module-state',
            module: 'cycles',
            isEnabled: false,
            entitled: true,
            effective: false,
            optional: true,
            updatedBy: 'usr_1',
            updatedAt: 1700000000,
          },
        ],
        has_more: false,
        total_count: 1,
        url: '/v1/organizations/org_1/modules',
      })
    )

    const result = await client.modules.list('org_1')
    expect(result.error).toBeNull()
    expect(result.data).toEqual({
      object: 'list',
      data: [
        {
          object: 'project-module-state',
          module: 'cycles',
          isEnabled: false,
          entitled: true,
          effective: false,
          optional: true,
          updatedBy: 'usr_1',
          updatedAt: 1700000000,
        },
      ],
      has_more: false,
      total_count: 1,
      url: '/v1/organizations/org_1/modules',
    })
    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/modules',
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('update PATCHes one module and forwards the actor header', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({
        object: 'project-module-state',
        module: 'cycles',
        isEnabled: false,
        entitled: true,
        effective: false,
        optional: true,
        updatedBy: 'usr_9',
        updatedAt: 1700000001,
      })
    )

    const result = await client.modules.update(
      'org_1',
      'cycles',
      { isEnabled: false },
      { actorUserId: 'usr_9' }
    )
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({ module: 'cycles', isEnabled: false })
    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/modules/cycles',
      expect.objectContaining({
        method: 'PATCH',
        headers: expect.objectContaining({ 'x-actor-user-id': 'usr_9' }),
      })
    )
  })
})
