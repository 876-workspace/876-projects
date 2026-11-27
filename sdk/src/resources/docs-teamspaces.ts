import { z } from 'zod'
import { request } from '../request.js'
import { createListSchema } from '../list-schema.js'
import type { Runtime } from '../runtime.js'
import type { TeamRequestOptions } from './teams.js'
import { bindingSyncStatusSchema } from '../teams/contracts.js'
import {
  docsTeamspaceSchema,
  type CreateDocsTeamspaceInput,
  type UpdateDocsTeamspaceInput,
} from '../teamspaces/contracts.js'

export function createDocsTeamspacesResource(runtime: Runtime) {
  const root = (organizationId: string) =>
    `/v1/organizations/${encodeURIComponent(organizationId)}/docs/teamspaces`
  const path = (organizationId: string, id: string) =>
    `${root(organizationId)}/${encodeURIComponent(id)}`
  const context = (options: TeamRequestOptions) => ({
    signal: options.signal,
    headers: options.actorMembershipId
      ? { 'x-actor-membership-id': options.actorMembershipId }
      : undefined,
  })
  return {
    list(organizationId: string, options: TeamRequestOptions = {}) {
      return request(
        runtime,
        { method: 'GET', path: root(organizationId), ...context(options) },
        createListSchema(docsTeamspaceSchema)
      )
    },
    create(
      organizationId: string,
      input: CreateDocsTeamspaceInput,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: root(organizationId),
          body: input,
          ...context(options),
        },
        docsTeamspaceSchema
      )
    },
    retrieve(
      organizationId: string,
      teamspaceId: string,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: path(organizationId, teamspaceId),
          ...context(options),
        },
        docsTeamspaceSchema
      )
    },
    update(
      organizationId: string,
      teamspaceId: string,
      input: UpdateDocsTeamspaceInput,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: path(organizationId, teamspaceId),
          body: input,
          ...context(options),
        },
        docsTeamspaceSchema
      )
    },
    archive(
      organizationId: string,
      teamspaceId: string,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${path(organizationId, teamspaceId)}/archive`,
          ...context(options),
        },
        z.object({ id: z.string(), status: z.literal('archived') })
      )
    },
    teamBindings: {
      list(
        organizationId: string,
        teamspaceId: string,
        options: TeamRequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${path(organizationId, teamspaceId)}/team-bindings`,
            ...context(options),
          },
          z.array(
            z.object({
              id: z.string(),
              teamId: z.string(),
              status: z.string(),
              lastSyncedAt: z.number().nullable(),
              lastSyncStatus: bindingSyncStatusSchema.nullable(),
              lastSyncError: z.string().nullable(),
              createdAt: z.number(),
            })
          )
        )
      },
      create(
        organizationId: string,
        teamspaceId: string,
        teamId: string,
        options: TeamRequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${path(organizationId, teamspaceId)}/team-bindings`,
            body: { teamId },
            ...context(options),
          },
          z.object({
            id: z.string(),
            teamId: z.string(),
            status: z.string(),
            lastSyncedAt: z.number(),
            lastSyncStatus: z.literal('success'),
            lastSyncError: z.null(),
            sync: z.object({ added: z.number(), removed: z.number() }),
          })
        )
      },
      sync(
        organizationId: string,
        teamspaceId: string,
        bindingId: string,
        options: TeamRequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${path(organizationId, teamspaceId)}/team-bindings/${encodeURIComponent(bindingId)}/sync`,
            ...context(options),
          },
          z.object({
            id: z.string(),
            teamId: z.string(),
            lastSyncedAt: z.number(),
            lastSyncStatus: z.literal('success'),
            lastSyncError: z.null(),
            sync: z.object({ added: z.number(), removed: z.number() }),
          })
        )
      },
      remove(
        organizationId: string,
        teamspaceId: string,
        bindingId: string,
        options: TeamRequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'DELETE',
            path: `${path(organizationId, teamspaceId)}/team-bindings/${encodeURIComponent(bindingId)}`,
            ...context(options),
          },
          z.object({
            id: z.string(),
            removed: z.literal(true),
            sync: z.object({ added: z.number(), removed: z.number() }),
          })
        )
      },
    },
    groupBindings: {
      list(
        organizationId: string,
        teamspaceId: string,
        options: TeamRequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${path(organizationId, teamspaceId)}/group-bindings`,
            ...context(options),
          },
          z.array(
            z.object({
              id: z.string(),
              groupId: z.string(),
              status: z.string(),
              lastSyncedAt: z.number().nullable(),
              lastSyncStatus: bindingSyncStatusSchema.nullable(),
              lastSyncError: z.string().nullable(),
            })
          )
        )
      },
      create(
        organizationId: string,
        teamspaceId: string,
        groupId: string,
        options: TeamRequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${path(organizationId, teamspaceId)}/group-bindings`,
            body: { groupId },
            ...context(options),
          },
          z.object({
            id: z.string(),
            groupId: z.string(),
            status: z.string(),
            sync: z.object({ added: z.number(), removed: z.number() }),
          })
        )
      },
      sync(
        organizationId: string,
        teamspaceId: string,
        bindingId: string,
        options: TeamRequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${path(organizationId, teamspaceId)}/group-bindings/${encodeURIComponent(bindingId)}/sync`,
            ...context(options),
          },
          z.object({
            id: z.string(),
            groupId: z.string(),
            sync: z.object({ added: z.number(), removed: z.number() }),
          })
        )
      },
      remove(
        organizationId: string,
        teamspaceId: string,
        bindingId: string,
        options: TeamRequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'DELETE',
            path: `${path(organizationId, teamspaceId)}/group-bindings/${encodeURIComponent(bindingId)}`,
            ...context(options),
          },
          z.object({
            id: z.string(),
            removed: z.literal(true),
            sync: z.object({ added: z.number(), removed: z.number() }),
          })
        )
      },
    },
    pages: {
      list(
        organizationId: string,
        teamspaceId: string,
        options: TeamRequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${path(organizationId, teamspaceId)}/pages`,
            ...context(options),
          },
          z.array(z.object({ pageId: z.string() }))
        )
      },
      link(
        organizationId: string,
        teamspaceId: string,
        pageId: string,
        options: TeamRequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${path(organizationId, teamspaceId)}/pages`,
            body: { pageId },
            ...context(options),
          },
          z.object({ pageId: z.string() })
        )
      },
      unlink(
        organizationId: string,
        teamspaceId: string,
        pageId: string,
        options: TeamRequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'DELETE',
            path: `${path(organizationId, teamspaceId)}/pages/${encodeURIComponent(pageId)}`,
            ...context(options),
          },
          z.object({ pageId: z.string(), removed: z.literal(true) })
        )
      },
    },
    members: {
      list(
        organizationId: string,
        teamspaceId: string,
        options: TeamRequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${path(organizationId, teamspaceId)}/members`,
            ...context(options),
          },
          z.array(
            z.object({
              membershipId: z.string(),
              status: z.enum(['active', 'inactive']),
              sources: z.array(
                z.object({ sourceType: z.string(), sourceId: z.string() })
              ),
            })
          )
        )
      },
      add(
        organizationId: string,
        teamspaceId: string,
        membershipId: string,
        options: TeamRequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${path(organizationId, teamspaceId)}/members`,
            body: { membershipId },
            ...context(options),
          },
          z.object({ membershipId: z.string(), status: z.literal('active') })
        )
      },
      remove(
        organizationId: string,
        teamspaceId: string,
        membershipId: string,
        options: TeamRequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'DELETE',
            path: `${path(organizationId, teamspaceId)}/members/${encodeURIComponent(membershipId)}`,
            ...context(options),
          },
          z.object({ membershipId: z.string(), status: z.literal('inactive') })
        )
      },
    },
  }
}
