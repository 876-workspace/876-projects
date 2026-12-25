import { beforeEach, describe, expect, it, vi } from 'vitest'
import { testCredential } from './test-credential.js'

vi.mock('./request.js', () => ({ request: vi.fn() }))

import {
  createContactProjectPortalClient,
  createProjectsPortalClient,
} from './portal.js'
import { request } from './request.js'
import { portalCommentSchema, portalIssueListSchema } from './types.js'

describe('portal client', () => {
  const client = createProjectsPortalClient({
    baseUrl: 'http://localhost:4030',
    credential: testCredential().credential,
    actingUserId: 'usr_client',
  })
  const requestMock = vi.mocked(request)

  beforeEach(() => requestMock.mockReset())

  it('sends the acting user id header on portal reads', async () => {
    await client.listIssues('org_1', 'prj_1', { limit: 10 })

    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/portal/organizations/org_1/projects/prj_1/issues?limit=10',
        signal: undefined,
        headers: { 'x-user-id': 'usr_client' },
      },
      portalIssueListSchema
    )
  })

  it('sends only the contact session on the contact project routes', async () => {
    const contact = createContactProjectPortalClient({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
      sessionToken: 'contact-token',
    })
    await contact.createIssueComment('org_1', 'prj_1', 'ALPHA-7', {
      body: 'Hello',
    })
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        method: 'POST',
        path: '/portal/organizations/org_1/x/client-portal/projects/prj_1/issues/ALPHA-7/comments',
        headers: { 'x-contact-session': 'contact-token' },
      }),
      portalCommentSchema
    )
  })

  it('encodes portal write refs in request paths', async () => {
    await client.createIssueComment('org_1', 'prj_1', 'ALPHA 7', {
      body: 'Hello',
    })

    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        path: '/portal/organizations/org_1/projects/prj_1/issues/ALPHA%207/comments',
      }),
      portalCommentSchema
    )
  })
})
