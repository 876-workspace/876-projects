import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import type { RequestOptions } from '../types.js'
import {
  workspaceAnnouncementSchema,
  workspaceAnnouncementsSchema,
  type CreateWorkspaceAnnouncementInput,
} from '../types/workspace-announcements.js'

function root(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/announcements`
}

export function createWorkspaceAnnouncementsResource(runtime: Runtime) {
  return {
    listVisible(organizationId: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: root(organizationId) + '/visible',
          signal: options.signal,
        },
        workspaceAnnouncementsSchema
      )
    },
    list(organizationId: string, options: RequestOptions = {}) {
      return request(
        runtime,
        { method: 'GET', path: root(organizationId), signal: options.signal },
        workspaceAnnouncementsSchema
      )
    },
    create(
      organizationId: string,
      input: CreateWorkspaceAnnouncementInput,
      options: RequestOptions & { actorUserId?: string } = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: root(organizationId),
          body: input,
          signal: options.signal,
          headers: options.actorUserId
            ? { 'x-actor-user-id': options.actorUserId }
            : undefined,
        },
        workspaceAnnouncementSchema
      )
    },
    withdraw(
      organizationId: string,
      announcementId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path:
            root(organizationId) +
            '/' +
            encodeURIComponent(announcementId) +
            '/withdraw',
          signal: options.signal,
        },
        workspaceAnnouncementSchema
      )
    },
  }
}
