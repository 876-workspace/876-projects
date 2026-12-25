import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  notificationBulkResultSchema,
  notificationCountsSchema,
  notificationListSchema,
  notificationPreferencesSchema,
  notificationSchema,
  type ListNotificationsQuery,
  type MarkNotificationsDoneInput,
  type UpdateNotificationPreferencesInput,
  type RequestOptions,
} from '../types.js'

function root(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/notifications`
}

function preferencesPath(organizationId: string, userId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/notification-preferences?userId=${encodeURIComponent(userId)}`
}

export function createNotificationsResource(runtime: Runtime) {
  return {
    /** Inbox rows, grouped: the latest item of each group with its count. */
    list(
      organizationId: string,
      userId: string,
      options: RequestOptions & ListNotificationsQuery = {}
    ) {
      const search = new URLSearchParams()
      search.set('userId', userId)
      if (options.state) search.set('state', options.state)
      if (options.reason) search.set('reason', options.reason)
      if (options.cursor) search.set('cursor', options.cursor)
      if (options.limit !== undefined) search.set('limit', String(options.limit))
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}?${search.toString()}`,
          signal: options.signal,
        },
        notificationListSchema
      )
    },
    /** The user's per-kind Inbox preferences (all enabled by default). */
    getPreferences(
      organizationId: string,
      userId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${preferencesPath(organizationId, userId)}`,
          signal: options.signal,
        },
        notificationPreferencesSchema
      )
    },
    updatePreferences(
      organizationId: string,
      userId: string,
      input: UpdateNotificationPreferencesInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PUT',
          path: preferencesPath(organizationId, userId),
          body: input,
          signal: options.signal,
        },
        notificationPreferencesSchema
      )
    },
    counts(organizationId: string, userId: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/counts?userId=${encodeURIComponent(userId)}`,
          signal: options.signal,
        },
        notificationCountsSchema
      )
    },
    done(
      organizationId: string,
      userId: string,
      id: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/${encodeURIComponent(id)}/done?userId=${encodeURIComponent(userId)}`,
          signal: options.signal,
        },
        notificationSchema
      )
    },
    undone(
      organizationId: string,
      userId: string,
      id: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/${encodeURIComponent(id)}/undone?userId=${encodeURIComponent(userId)}`,
          signal: options.signal,
        },
        notificationSchema
      )
    },
    snooze(
      organizationId: string,
      userId: string,
      id: string,
      input: { until: number },
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/${encodeURIComponent(id)}/snooze?userId=${encodeURIComponent(userId)}`,
          body: input,
          signal: options.signal,
        },
        notificationSchema
      )
    },
    /** Marks every Inbox item that matches the filter done. */
    markAllDone(
      organizationId: string,
      userId: string,
      filter: MarkNotificationsDoneInput = {},
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/done?userId=${encodeURIComponent(userId)}`,
          body: filter,
          signal: options.signal,
        },
        notificationBulkResultSchema
      )
    },
    markRead(organizationId: string, id: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/${encodeURIComponent(id)}/read`,
          signal: options.signal,
        },
        notificationSchema
      )
    },
  }
}
