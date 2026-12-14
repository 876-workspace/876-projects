import { describe, expect, it, vi } from 'vitest'
import { createProjectsClient } from '../client.js'
import { testCredential } from '../test-credential.js'

describe('Workspace announcements SDK', () => {
  it('parses a visible schedule and uses separate authoring and reader endpoints', async () => {
    const row = {
      object: 'projects.workspace-announcement',
      id: 'wsann_1',
      title: null,
      message: 'Notice',
      tone: 'info',
      dismissible: true,
      startsAt: 1787700000,
      endsAt: null,
      withdrawnAt: null,
      createdAt: 1787700000,
    }
    const response = (data: unknown) => Response.json({ data, error: null })
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(response([row]))
      .mockResolvedValueOnce(response(row))
      .mockResolvedValueOnce(response({ ...row, withdrawnAt: 1787700100 }))
    const client = createProjectsClient({
      baseUrl: 'http://projects.test',
      credential: testCredential().credential,
      fetch,
    })
    expect(
      (await client.workspaceAnnouncements.listVisible('org 1')).data
    ).toEqual([row])
    await client.workspaceAnnouncements.create(
      'org 1',
      { message: row.message },
      { actorUserId: 'usr_1' }
    )
    expect(
      (await client.workspaceAnnouncements.withdraw('org 1', row.id)).data
        ?.withdrawnAt
    ).toBe(1787700100)
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      'http://projects.test/v1/organizations/org%201/announcements/visible',
      'http://projects.test/v1/organizations/org%201/announcements',
      'http://projects.test/v1/organizations/org%201/announcements/wsann_1/withdraw',
    ])
    expect(
      new Headers(fetch.mock.calls[1]?.[1]?.headers).get('x-actor-user-id')
    ).toBe('usr_1')
  })
})
