import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../request.js', () => ({ request: vi.fn() }))

import {
  resourcePinListSchema,
  resourcePinSchema,
  savedViewListSchema,
  savedViewSchema,
  statusUpdateListSchema,
  statusUpdateSchema,
  updateDraftContextSchema,
} from '../coordination.js'
import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { testCredential } from '../test-credential.js'
import { deletedSchema } from '../types.js'
import { createResourcePinsResource } from './resource-pins.js'
import { createSavedViewsResource } from './saved-views.js'
import { createStatusUpdatesResource } from './status-updates.js'

const runtime = buildRuntime({
  baseUrl: 'http://localhost:4030',
  credential: testCredential().credential,
})
const requestMock = vi.mocked(request)
const base = '/v1/organizations/org_1'

describe('coordination resources', () => {
  beforeEach(() => requestMock.mockReset())

  it('lists and posts project status updates', async () => {
    const updates = createStatusUpdatesResource(runtime)
    await updates.list('org_1', 'prj_1', { limit: 5, startingAfter: 'stu_1' })
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: `${base}/projects/prj_1/updates?limit=5&starting_after=stu_1`,
        signal: undefined,
      },
      statusUpdateListSchema
    )
    await updates.create('org_1', 'prj_1', {
      health: 'at-risk',
      body: 'Slipping',
      requestId: '7d6f5f0e-3b4c-4e56-9d57-3f1a8e1f3a11',
    })
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: `${base}/projects/prj_1/updates`,
        body: {
          health: 'at-risk',
          body: 'Slipping',
          requestId: '7d6f5f0e-3b4c-4e56-9d57-3f1a8e1f3a11',
        },
        signal: undefined,
      },
      statusUpdateSchema
    )
  })

  it('publishes a draft and lists drafts', async () => {
    const updates = createStatusUpdatesResource(runtime)
    await updates.publish('org_1', 'prj_1', 'stu_1')
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: `${base}/projects/prj_1/updates/stu_1/publish`,
        signal: undefined,
      },
      statusUpdateSchema
    )
    await updates.list('org_1', 'prj_1', { drafts: true })
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: `${base}/projects/prj_1/updates?drafts=true`,
        signal: undefined,
      },
      statusUpdateListSchema
    )
  })

  it('deletes a status update', async () => {
    await createStatusUpdatesResource(runtime).delete('org_1', 'prj_1', 'stu_1')
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'DELETE',
        path: `${base}/projects/prj_1/updates/stu_1`,
        signal: undefined,
      },
      deletedSchema
    )
  })

  it('fetches update draft context with an optional since filter', async () => {
    const updates = createStatusUpdatesResource(runtime)
    await updates.draftContext('org_1', 'prj_1', { since: 1700000000 })
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: `${base}/projects/prj_1/updates/draft-context?since=1700000000`,
        signal: undefined,
      },
      updateDraftContextSchema
    )
  })

  it('lists and creates project resources', async () => {
    const pins = createResourcePinsResource(runtime)
    await pins.list('org_1', 'prj_1')
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: `${base}/projects/prj_1/resources`,
        signal: undefined,
      },
      resourcePinListSchema
    )
    await pins.create('org_1', 'prj_1', {
      kind: 'external-link',
      url: 'https://example.com/spec',
    })
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: `${base}/projects/prj_1/resources`,
        body: { kind: 'external-link', url: 'https://example.com/spec' },
        signal: undefined,
      },
      resourcePinSchema
    )
  })

  it('lists saved views with the scope query', async () => {
    await createSavedViewsResource(runtime).list('org_1', {
      subjectType: 'issue',
      scopeType: 'project',
      scopeId: 'prj_1',
    })
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: `${base}/views?subjectType=issue&scopeType=project&scopeId=prj_1`,
        signal: undefined,
      },
      savedViewListSchema
    )
  })

  it('creates and updates a saved view', async () => {
    const views = createSavedViewsResource(runtime)
    await views.update('org_1', 'view_1', { visibility: 'shared' })
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'PATCH',
        path: `${base}/views/view_1`,
        body: { visibility: 'shared' },
        signal: undefined,
      },
      savedViewSchema
    )
  })
})

describe('saved views actor', () => {
  beforeEach(() => requestMock.mockReset())

  it('names the acting user and permissions only when given', async () => {
    const views = createSavedViewsResource(runtime)
    await views.list('org_1', {
      subjectType: 'report',
      actorUserId: 'usr_1',
      actorPermissions: ['issues.view', 'projects.edit'],
    })

    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: `${base}/views?subjectType=report`,
        signal: undefined,
        headers: {
          'x-actor-user-id': 'usr_1',
          'x-actor-permissions': 'issues.view,projects.edit',
        },
      },
      savedViewListSchema
    )
  })
})
