import 'server-only'

import { z } from 'zod'
import { request } from '../request'
import { createListSchema } from '../list-schema'
import type { Runtime } from '../runtime'
import type { TeamRequestOptions } from './teams'
import { serializedProjectTeamSchema } from '../teams/contracts'

export function createProjectTeamsResource(runtime: Runtime) {
  const root = (organizationId: string, projectId: string) =>
    `/v1/organizations/${encodeURIComponent(organizationId)}/projects/${encodeURIComponent(projectId)}/teams`
  const teamPath = (
    organizationId: string,
    projectId: string,
    teamId: string
  ) => `${root(organizationId, projectId)}/${encodeURIComponent(teamId)}`

  return {
    list(
      organizationId: string,
      projectId: string,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: root(organizationId, projectId),
          signal: options.signal,
          headers: options.actorMembershipId
            ? { 'x-actor-membership-id': options.actorMembershipId }
            : undefined,
        },
        createListSchema(serializedProjectTeamSchema)
      )
    },
    add(
      organizationId: string,
      projectId: string,
      input: { teamId: string; role?: 'lead' | 'contributor' },
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: root(organizationId, projectId),
          body: input,
          signal: options.signal,
          headers: options.actorMembershipId
            ? { 'x-actor-membership-id': options.actorMembershipId }
            : undefined,
        },
        serializedProjectTeamSchema
      )
    },
    updateRole(
      organizationId: string,
      projectId: string,
      teamId: string,
      role: 'lead' | 'contributor',
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: teamPath(organizationId, projectId, teamId),
          body: { role },
          signal: options.signal,
          headers: options.actorMembershipId
            ? { 'x-actor-membership-id': options.actorMembershipId }
            : undefined,
        },
        serializedProjectTeamSchema
      )
    },
    remove(
      organizationId: string,
      projectId: string,
      teamId: string,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: teamPath(organizationId, projectId, teamId),
          signal: options.signal,
          headers: options.actorMembershipId
            ? { 'x-actor-membership-id': options.actorMembershipId }
            : undefined,
        },
        z.object({ id: z.string(), projectId: z.string(), teamId: z.string(), removed: z.literal(true) })
      )
    },
  }
}
