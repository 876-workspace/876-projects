import { beforeEach, describe, expect, it, vi } from 'vitest'
import { testCredential } from './test-credential.js'

vi.mock('./request.js', () => ({ request: vi.fn() }))

import {
  createContactProjectPortalClient,
  createProjectsPortalClient,
  portalDiscussionPostSchema,
} from './portal.js'
import { request } from './request.js'
import {
  portalActivityFeedSchema,
  portalCommentSchema,
  portalDiscussionDetailSchema,
  portalInvoiceArraySchema,
  portalIssueListSchema,
  portalGoalCommentSchema,
  portalGoalHoursArraySchema,
} from './types.js'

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

  it('retrieves discussion detail with posts', async () => {
    await client.retrieveDiscussion('org_1', 'prj_1', 'dsc_1')

    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        method: 'GET',
        path: '/portal/organizations/org_1/projects/prj_1/discussions/dsc_1',
      }),
      portalDiscussionDetailSchema
    )
  })

  it('reads activity, time and invoices', async () => {
    await client.listActivity('org_1', 'prj_1', { cursor: 'abc' })
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        path: '/portal/organizations/org_1/projects/prj_1/activity?cursor=abc',
      }),
      portalActivityFeedSchema
    )

    await client.getTimeByGoal('org_1', 'prj_1')
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        path: '/portal/organizations/org_1/projects/prj_1/time-by-goal',
      }),
      portalGoalHoursArraySchema
    )

    await client.listInvoices('org_1', 'prj_1')
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        path: '/portal/organizations/org_1/projects/prj_1/invoices',
      }),
      portalInvoiceArraySchema
    )
  })

  it('creates an issue comment with method, path, user header and schema', async () => {
    await client.createIssueComment('org_1', 'prj_1', 'ALPHA-7', {
      body: 'Hello',
    })

    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        method: 'POST',
        path: '/portal/organizations/org_1/projects/prj_1/issues/ALPHA-7/comments',
        body: { body: 'Hello' },
        headers: { 'x-user-id': 'usr_client' },
      }),
      portalCommentSchema
    )
  })

  it('creates a goal comment with method, path, user header and schema', async () => {
    await client.createGoalComment('org_1', 'prj_1', 'mls_1', {
      body: 'Goal note',
    })

    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        method: 'POST',
        path: '/portal/organizations/org_1/projects/prj_1/goals/mls_1/comments',
        body: { body: 'Goal note' },
        headers: { 'x-user-id': 'usr_client' },
      }),
      portalGoalCommentSchema
    )
  })

  it('creates a discussion post with method, path, user header and schema', async () => {
    await client.createDiscussionPost('org_1', 'prj_1', 'dsc_1', {
      body: 'Reply',
    })

    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        method: 'POST',
        path: '/portal/organizations/org_1/projects/prj_1/discussions/dsc_1/posts',
        body: { body: 'Reply' },
        headers: { 'x-user-id': 'usr_client' },
      }),
      portalDiscussionPostSchema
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
