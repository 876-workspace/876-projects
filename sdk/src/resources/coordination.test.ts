import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../request.js', () => ({ request: vi.fn() }))

import {
  savedViewListSchema,
  statusUpdateListSchema,
  statusUpdateSchema,
  updateDraftContextSchema,
} from '../coordination.js'
import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { testCredential } from '../test-credential.js'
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

  it('lists saved views with the scope query', async () => {
    await createSavedViewsResource(runtime).list('org_1', {
      subjectType: 'report',
      scopeType: 'project',
      scopeId: 'prj_1',
    })
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: `${base}/views?subjectType=report&scopeType=project&scopeId=prj_1`,
        signal: undefined,
      },
      savedViewListSchema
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
