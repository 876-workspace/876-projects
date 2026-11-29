import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  notificationListSchema,
  notificationPreferencesSchema,
  notificationSchema,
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
    list(organizationId: string, userId: string, options: RequestOptions = {}) {
      const search = new URLSearchParams()
      search.set('userId', userId)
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
