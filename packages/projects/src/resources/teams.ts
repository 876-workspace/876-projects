import { z } from 'zod'
import { request } from '../request'
import { createListSchema } from '../list-schema'
import type { Runtime } from '../runtime'
import type { RequestOptions } from '../types'
import {
  serializedTeamSchema,
  serializedTeamMemberSchema,
  teamRoleSchema,
  type CreateTeamInput,
  type UpdateTeamInput,
  type TeamRole,
} from '../teams/contracts'

export type TeamRequestOptions = RequestOptions & {
  /** Service-only actor attestation. Verified sessions always use their own Core identity. */
  actorMembershipId?: string
}
function root(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/teams`
}
function context(options: TeamRequestOptions) {
  return {
    agentSessionId: options.agentSessionId,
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
  }
}
