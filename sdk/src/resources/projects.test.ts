import { beforeEach, describe, expect, it, vi } from 'vitest'
import { testCredential } from '../test-credential.js'

vi.mock('server-only', () => ({}))

import { createProjectsClient } from '../client.js'
import { clientIdentityHeaders } from '../client-compat.js'
import { SDK_VERSION } from '../sdk-version.js'

const defaultClientHeaders = clientIdentityHeaders({
  name: 'projects-sdk',
  version: SDK_VERSION,
})

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify({ data, error: null }), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

describe('resources — projects', () => {
  const fetch = vi.fn<typeof globalThis.fetch>()
  const client = createProjectsClient({
    baseUrl: 'http://projects.test',
    credential: testCredential().credential,
    fetch,
  })

  beforeEach(() => {
    fetch.mockReset()
  })

  it('rejects a progress payload with an unknown schemaVersion', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({ object: 'projects.project-progress', schemaVersion: 2 })
    )
    const result = await client.projects.progress.get('org_1', 'prj_1')
    expect(result.data).toBeNull()
    expect(result.error).not.toBeNull()
  })

  it('members.delete targets /projects/:id/members/:userId with the user id encoded', async () => {
    const tombstone = {
      object: 'projects.project-member',
      id: 'pm_1',
      deleted: true as const,
    }
    fetch.mockResolvedValueOnce(jsonResponse(tombstone))

    const result = await client.projects.members.delete(
      'org_1',
      'prj_1',
      'user special/1'
    )
    expect(result.data).toEqual(tombstone)
    expect(result.error).toBeNull()

    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/projects/prj_1/members/user%20special%2F1',
      {
        method: 'DELETE',
        signal: expect.any(AbortSignal),
        headers: {
          'Content-Type': 'application/json',
          'x-876-service-token': 'tok_test_projects',
          ...defaultClientHeaders,
        },
      }
    )
  })
})
