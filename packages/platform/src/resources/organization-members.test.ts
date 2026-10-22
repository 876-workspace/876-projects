import { describe, expect, it, vi } from 'vitest'

import { create876AdminClient } from '../client'

import { testCredential } from '../test-credential'

function jsonResponse(payload: unknown) {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}

function emptyMemberList() {
  return {
    object: 'list',
    data: [],
    has_more: false,
    url: '/organizations/org_1/members',
    total_count: 0,
  }
}

describe('admin organization members resource', () => {
  it('lists members with only a limit by default', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(emptyMemberList()))
    const $876 = create876AdminClient({
      baseUrl: 'https://api.test',
      credential: testCredential().credential,
      fetch: fetchMock,
    })

    const result = await $876.organizationMembers.list('org_1', { limit: 20 })

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.test/organizations/org_1/members?limit=20',
      expect.objectContaining({ method: 'GET' })
    )
    expect(result.data?.data).toEqual([])
  })

  it('threads search and cursor pagination into the member directory', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(emptyMemberList()))
    const $876 = create876AdminClient({
      baseUrl: 'https://api.test',
      credential: testCredential().credential,
      fetch: fetchMock,
    })

    await $876.organizationMembers.list('org_1', {
      limit: 20,
      q: 'alejandra',
      startingAfter: 'mem_10',
    })

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.test/organizations/org_1/members?limit=20&starting_after=mem_10&q=alejandra',
      expect.objectContaining({ method: 'GET' })
    )
  })
})
