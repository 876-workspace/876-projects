import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import {
  followerListSchema,
  followerSchema,
  subscriptionSchema,
  unfollowResultSchema,
} from '../types.js'
import { createFollowersResource } from './followers.js'

import { testCredential } from '../test-credential.js'

describe('followers resource', () => {
  const resource = createFollowersResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  const requestMock = vi.mocked(request)

  beforeEach(() => requestMock.mockReset())

  it('lists followers for a subject', async () => {
    await resource.list('org 1', {
      subjectType: 'project',
      subjectId: 'prj_1',
      limit: 10,
      startingAfter: 'flw_1',
    })

    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%201/followers?subjectType=project&subjectId=prj_1&limit=10&starting_after=flw_1',
        signal: undefined,
      },
      followerListSchema
    )
  })

  it('filters followers by user', async () => {
    await resource.list('org 1', { subjectType: 'work-item', subjectId: 'iss_1', userId: 'usr_1', limit: 1 })

    expect(request).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ path: '/v1/organizations/org%201/followers?subjectType=work-item&subjectId=iss_1&userId=usr_1&limit=1' }),
      followerListSchema
    )
  })

  it('follows a subject', async () => {
    await resource.follow('org 1', {
      subjectType: 'work-item',
      subjectId: 'iss_1',
      userId: 'usr_1',
    })

    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: '/v1/organizations/org%201/followers',
        body: { subjectType: 'work-item', subjectId: 'iss_1', userId: 'usr_1' },
        signal: undefined,
      },
      followerSchema
    )
  })

  it('unfollows via query string', async () => {
    await resource.unfollow('org 1', {
      subjectType: 'project',
      subjectId: 'prj_1',
      userId: 'usr_1',
    })

    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'DELETE',
        path: '/v1/organizations/org%201/followers?subjectType=project&subjectId=prj_1&userId=usr_1',
        signal: undefined,
      },
      unfollowResultSchema
    )
  })

  it('reads, sets and clears the acting user subscription', async () => {
    const subject = { subjectType: 'work-item', subjectId: 'iss_1' } as const
    await resource.subscription('org 1', subject)
    await resource.subscribe('org 1', subject)
    await resource.unsubscribe('org 1', subject)

    const base = '/v1/organizations/org%201/followers/subscription'
    const query = '?subjectType=work-item&subjectId=iss_1'
    expect(requestMock).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      { method: 'GET', path: `${base}${query}`, signal: undefined },
      subscriptionSchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      { method: 'PUT', path: base, body: subject, signal: undefined },
      subscriptionSchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      3,
      expect.anything(),
      { method: 'DELETE', path: `${base}${query}`, signal: undefined },
      subscriptionSchema
    )
  })
})
