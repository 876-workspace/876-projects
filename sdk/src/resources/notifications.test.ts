import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import {
  notificationBulkResultSchema,
  notificationCountsSchema,
  notificationListSchema,
  notificationPreferencesSchema,
  notificationSchema,
} from '../types.js'
import { createNotificationsResource } from './notifications.js'

import { testCredential } from '../test-credential.js'

describe('notifications resource', () => {
  const resource = createNotificationsResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  const requestMock = vi.mocked(request)

  beforeEach(() => requestMock.mockReset())

  it('lists notifications scoped by user', async () => {
    await resource.list('org 1', 'user_1')

    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%201/notifications?userId=user_1',
        signal: undefined,
      },
      notificationListSchema
    )
  })

  it('marks notifications read', async () => {
    await resource.markRead('org 1', 'ntf/1')

    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: '/v1/organizations/org%201/notifications/ntf%2F1/read',
        signal: undefined,
      },
      notificationSchema
    )
  })

  it('lists with a state, reason, cursor and limit', async () => {
    await resource.list('org 1', 'user_1', {
      state: 'snoozed',
      reason: 'agent-needs-you',
      cursor: 'ntf_9',
      limit: 20,
    })

    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%201/notifications?userId=user_1&state=snoozed&reason=agent-needs-you&cursor=ntf_9&limit=20',
        signal: undefined,
      },
      notificationListSchema
    )
  })

  it('marks done, undone, snoozed and all done', async () => {
    await resource.done('org 1', 'user_1', 'ntf/1')
    await resource.undone('org 1', 'user_1', 'ntf/1')
    await resource.snooze('org 1', 'user_1', 'ntf/1', { until: 1800000000 })
    await resource.markAllDone('org 1', 'user_1', { reason: 'mention' })
    await resource.counts('org 1', 'user_1')

    const paths = requestMock.mock.calls.map((call) => [
      (call[1] as { method: string }).method,
      (call[1] as { path: string }).path,
    ])
    expect(paths).toEqual([
      ['POST', '/v1/organizations/org%201/notifications/ntf%2F1/done?userId=user_1'],
      ['POST', '/v1/organizations/org%201/notifications/ntf%2F1/undone?userId=user_1'],
      ['POST', '/v1/organizations/org%201/notifications/ntf%2F1/snooze?userId=user_1'],
      ['POST', '/v1/organizations/org%201/notifications/done?userId=user_1'],
      ['GET', '/v1/organizations/org%201/notifications/counts?userId=user_1'],
    ])
    expect(requestMock.mock.calls[2]![1]).toMatchObject({
      body: { until: 1800000000 },
    })
    expect(requestMock.mock.calls[3]![1]).toMatchObject({
      body: { reason: 'mention' },
    })
    expect(requestMock.mock.calls[3]![2]).toBe(notificationBulkResultSchema)
    expect(requestMock.mock.calls[4]![2]).toBe(notificationCountsSchema)
  })

  it('parses a grouped Inbox row with its state, reason and actor', () => {
    const row = {
      object: 'projects.notification',
      id: 'ntf_1',
      userId: 'user_1',
      kind: 'agent.failed',
      reason: 'agent-failed',
      actorType: 'agent',
      actorId: 'agex_1',
      groupKey: 'run:run_1',
      title: 'An agent run failed',
      subjectType: 'run',
      subjectId: 'run_1',
      readAt: null,
      archivedAt: null,
      snoozedUntil: null,
      createdAt: 1788000000,
      count: 3,
      unreadCount: 2,
    }
    expect(notificationSchema.safeParse(row).success).toBe(true)
    expect(notificationListSchema.shape.data.element.parse(row)).toEqual(row)
    expect(
      notificationSchema.safeParse({ ...row, reason: 'because' }).success
    ).toBe(false)
  })

  it('reads and updates notification preferences', async () => {
    await resource.getPreferences('org 1', 'user_1')
    await resource.updatePreferences('org 1', 'user_1', {
      kinds: { mention: false },
    })

    expect(requestMock).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%201/notification-preferences?userId=user_1',
        signal: undefined,
      },
      notificationPreferencesSchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      {
        method: 'PUT',
        path: '/v1/organizations/org%201/notification-preferences?userId=user_1',
        body: { kinds: { mention: false } },
        signal: undefined,
      },
      notificationPreferencesSchema
    )
  })
})
