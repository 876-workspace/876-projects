import { issueRetentionPolicySchema, issueRetentionPreviewSchema, type IssueRetentionUpdate } from '../types/issue-retention.js'
import { issueAutoClosePolicySchema, issueAutoClosePreviewSchema, issueAutoCloseSettingsSchema, type IssueAutoCloseInput, type IssueAutoCloseUpdate } from '../types/issue-auto-close.js'
import { z } from 'zod'
import { request } from '../request.js'
import { createListSchema } from '../list-schema.js'
import type { Runtime } from '../runtime.js'
import type { RequestOptions } from '../types.js'
import {
  serializedTeamSchema,
  serializedTeamMemberSchema,
  serializedTeamGroupBindingSchema,
  teamGroupSyncResultSchema,
  teamGroupUnbindPreviewSchema,
  teamGroupUnbindResultSchema,
  teamRoleSchema,
  type CreateTeamInput,
  type UpdateTeamInput,
  type TeamRole,
  teamHierarchyPreviewSchema,
  projectsPeopleProjectionSchema,
} from '../teams/contracts.js'

export type TeamRequestOptions = RequestOptions & {
  /** Service-only actor attestation. Verified sessions always use their own Core identity. */
  actorMembershipId?: string
}
function root(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/teams`
}
function context(options: TeamRequestOptions) {
  return {
    signal: options.signal,
    headers: options.actorMembershipId
      ? { 'x-actor-membership-id': options.actorMembershipId }
      : undefined,
  }
}
const membershipChangeSchema = z.object({
  membershipId: z.string(),
  role: teamRoleSchema,
})
const removalSchema = z.object({
  membershipId: z.string(),
  membershipRetained: z.boolean(),
})
const metadataSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.string(),
  accessMode: z.string(),
})

export function createTeamsResource(runtime: Runtime) {
  const teamPath = (org: string, teamId: string) =>
    `${root(org)}/${encodeURIComponent(teamId)}`
  return {
    getIssueRetention(organizationId: string, teamId: string, options: TeamRequestOptions = {}) {
      return request(runtime, { method: 'GET', path: `${teamPath(organizationId, teamId)}/issue-retention`, ...context(options) }, issueRetentionPolicySchema)
    },
    previewIssueRetention(organizationId: string, teamId: string, days: number, options: TeamRequestOptions = {}) {
      return request(runtime, { method: 'POST', path: `${teamPath(organizationId, teamId)}/issue-retention/preview`, body: { days }, ...context(options) }, issueRetentionPreviewSchema)
    },
    updateIssueRetention(organizationId: string, teamId: string, input: IssueRetentionUpdate, options: TeamRequestOptions = {}) {
      return request(runtime, { method: 'PUT', path: `${teamPath(organizationId, teamId)}/issue-retention`, body: input, ...context(options) }, issueRetentionPolicySchema)
    },
    getIssueAutoClose(organizationId: string, teamId: string, options: TeamRequestOptions = {}) {
      return request(runtime, { method: 'GET', path: `${teamPath(organizationId, teamId)}/issue-auto-close`, ...context(options) }, issueAutoCloseSettingsSchema)
    },
    previewIssueAutoClose(organizationId: string, teamId: string, input: IssueAutoCloseInput, options: TeamRequestOptions = {}) {
      return request(runtime, { method: 'POST', path: `${teamPath(organizationId, teamId)}/issue-auto-close/preview`, body: input, ...context(options) }, issueAutoClosePreviewSchema)
    },
    updateIssueAutoClose(organizationId: string, teamId: string, input: IssueAutoCloseUpdate, options: TeamRequestOptions = {}) {
      return request(runtime, { method: 'PUT', path: `${teamPath(organizationId, teamId)}/issue-auto-close`, body: input, ...context(options) }, issueAutoClosePolicySchema)
    },
    manageable(organizationId: string, options: TeamRequestOptions = {}) {
      return request(
        runtime,
        { method: 'GET', path: `${root(organizationId)}/manageable`, ...context(options) },
        createListSchema(serializedTeamSchema)
      )
    },
    people(organizationId: string, options: TeamRequestOptions = {}) {
      return request(
        runtime,
        { method: 'GET', path: `${root(organizationId)}/people`, ...context(options) },
        createListSchema(projectsPeopleProjectionSchema)
      )
    },
    list(
      organizationId: string,
      query: {
        limit?: number
        startingAfter?: string
        includeRetired?: boolean
      } = {},
      options: TeamRequestOptions = {}
    ) {
      const search = new URLSearchParams()
      if (query.limit !== undefined) search.set('limit', String(query.limit))
      if (query.startingAfter) search.set('starting_after', query.startingAfter)
      if (query.includeRetired !== undefined)
        search.set('include_retired', String(query.includeRetired))
      return request(
        runtime,
        {
          method: 'GET',
          path: root(organizationId) + (search.size ? `?${search}` : ''),
          ...context(options),
        },
        createListSchema(serializedTeamSchema)
      )
    },
    create(
      organizationId: string,
      input: CreateTeamInput,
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
        serializedTeamSchema
      )
    },
    retrieve(
      organizationId: string,
      teamId: string,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: teamPath(organizationId, teamId),
          ...context(options),
        },
        serializedTeamSchema
      )
    },
    update(
      organizationId: string,
      teamId: string,
      input: UpdateTeamInput,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: teamPath(organizationId, teamId),
          body: input,
          ...context(options),
        },
        serializedTeamSchema
      )
    },
    retire(
      organizationId: string,
      teamId: string,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: teamPath(organizationId, teamId) + '/retire',
          ...context(options),
        },
        serializedTeamSchema
      )
    },
    restore(
      organizationId: string,
      teamId: string,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: teamPath(organizationId, teamId) + '/restore',
          ...context(options),
        },
        serializedTeamSchema
      )
    },
    members: {
      list(
        organizationId: string,
        teamId: string,
        options: TeamRequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: teamPath(organizationId, teamId) + '/members',
            ...context(options),
          },
          createListSchema(serializedTeamMemberSchema)
        )
      },
      add(
        organizationId: string,
        teamId: string,
        input: { membershipId: string; role?: TeamRole },
        options: TeamRequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: teamPath(organizationId, teamId) + '/members',
            body: input,
            ...context(options),
          },
          membershipChangeSchema
        )
      },
      updateRole(
        organizationId: string,
        teamId: string,
        membershipId: string,
        role: TeamRole,
        options: TeamRequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'PATCH',
            path: `${teamPath(organizationId, teamId)}/members/${encodeURIComponent(membershipId)}`,
            body: { role },
            ...context(options),
          },
          membershipChangeSchema
        )
      },
      remove(
        organizationId: string,
        teamId: string,
        membershipId: string,
        options: TeamRequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'DELETE',
            path: `${teamPath(organizationId, teamId)}/members/${encodeURIComponent(membershipId)}`,
            ...context(options),
          },
          removalSchema
        )
      },
    },
    join(
      organizationId: string,
      teamId: string,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: teamPath(organizationId, teamId) + '/join',
          ...context(options),
        },
        membershipChangeSchema
      )
    },
    leave(
      organizationId: string,
      teamId: string,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: teamPath(organizationId, teamId) + '/leave',
          ...context(options),
        },
        removalSchema
      )
    },
    ownerless(organizationId: string, options: TeamRequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: root(organizationId) + '/ownerless',
          ...context(options),
        },
        createListSchema(metadataSchema)
      )
    },
    claimOwnership(
      organizationId: string,
      teamId: string,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: teamPath(organizationId, teamId) + '/claim-ownership',
          ...context(options),
        },
        serializedTeamSchema
      )
    },
    hierarchy: {
      previewParentChange(
        organizationId: string,
        teamId: string,
        parentTeamId: string | null,
        options: TeamRequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${teamPath(organizationId, teamId)}/parent-preview`,
            body: { parentTeamId },
            ...context(options),
          },
          teamHierarchyPreviewSchema
        )
      },
      changeParent(
        organizationId: string,
        teamId: string,
        parentTeamId: string | null,
        expectedUpdatedAt: number,
        options: TeamRequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'PUT',
            path: `${teamPath(organizationId, teamId)}/parent`,
            body: { parentTeamId, expectedUpdatedAt },
            ...context(options),
          },
          serializedTeamSchema
        )
      },
    },
    groupBindings: {
      list(
        organizationId: string,
        teamId: string,
        options: TeamRequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${teamPath(organizationId, teamId)}/group-bindings`,
            ...context(options),
          },
          createListSchema(serializedTeamGroupBindingSchema)
        )
      },
      create(
        organizationId: string,
        teamId: string,
        input: {
          groupId: string
          onUnbind: 'remove_group_sourced' | 'convert_to_direct'
        },
        options: TeamRequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${teamPath(organizationId, teamId)}/group-bindings`,
            body: input,
            ...context(options),
          },
          z.object({
            binding: serializedTeamGroupBindingSchema,
            sync: teamGroupSyncResultSchema,
          })
        )
      },
      sync(
        organizationId: string,
        teamId: string,
        bindingId: string,
        options: TeamRequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${teamPath(organizationId, teamId)}/group-bindings/${encodeURIComponent(bindingId)}/sync`,
            ...context(options),
          },
          z.object({
            binding: serializedTeamGroupBindingSchema,
            sync: teamGroupSyncResultSchema,
          })
        )
      },
      previewUnbind(
        organizationId: string,
        teamId: string,
        bindingId: string,
        options: TeamRequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${teamPath(organizationId, teamId)}/group-bindings/${encodeURIComponent(bindingId)}/unbind-preview`,
            ...context(options),
          },
          teamGroupUnbindPreviewSchema
        )
      },
      unbind(
        organizationId: string,
        teamId: string,
        bindingId: string,
        choice: 'remove_group_sourced' | 'convert_to_direct',
        options: TeamRequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'DELETE',
            path: `${teamPath(organizationId, teamId)}/group-bindings/${encodeURIComponent(bindingId)}`,
            body: { choice },
            ...context(options),
          },
          teamGroupUnbindResultSchema
        )
      },
    },
  }
}
