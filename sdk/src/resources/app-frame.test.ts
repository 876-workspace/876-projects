import { describe, expect, it, vi } from 'vitest'

import { createProjectsClient } from '../client.js'
import { testCredential } from '../test-credential.js'

const frame = {
  customModules: [],
  workspace: null,
  unreadNotificationCount: 2,
  triageTeams: [],
  preferences: { interaction: null, theme: null },
  unavailable: ['workspace'],
}

describe('appFrame.retrieve', () => {
  it('reads one organization’s frame for the person and their membership', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      Response.json({ data: frame, error: null })
    )
    const client = createProjectsClient({
      baseUrl: 'http://projects.test',
      credential: testCredential().credential,
      fetch: fetchImpl,
    })

    const result = await client.appFrame.retrieve('org 1', {
      userId: 'usr_1',
      actorMembershipId: 'mem_1',
    })

    expect(result).toEqual({ data: frame, error: null })
    const [url, init] = fetchImpl.mock.calls[0]!
    expect(String(url)).toBe(
      'http://projects.test/v1/organizations/org%201/app-frame?userId=usr_1'
    )
    expect(new Headers(init?.headers).get('x-actor-membership-id')).toBe(
      'mem_1'
    )
  })
})
