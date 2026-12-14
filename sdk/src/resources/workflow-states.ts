import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import type { TeamRequestOptions } from './teams.js'
import {
  archivedTeamWorkflowStateSchema,
  deletedSchema,
  workflowStateListSchema,
  workflowStateSchema,
  type ArchiveTeamWorkflowStateInput,
  type CreateTeamWorkflowStateInput,
  type CreateWorkflowStateInput,
  type RequestOptions,
  type UpdateTeamWorkflowStateInput,
  type UpdateWorkflowStateInput,
} from '../types.js'

function root(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/workflow-states`
}

function teamRoot(organizationId: string, teamId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/teams/${encodeURIComponent(teamId)}/workflow-states`
}

function teamContext(options: TeamRequestOptions) {
  return {
    signal: options.signal,
    headers: options.actorMembershipId
      ? { 'x-actor-membership-id': options.actorMembershipId }
      : undefined,
  }
}

export function createWorkflowStatesResource(runtime: Runtime) {
  return {
    list(organizationId: string, options: RequestOptions & { teamId?: string; scope?: 'visible' } = {}) {
      const query = new URLSearchParams()
      if (options.teamId) query.set('teamId', options.teamId)
      if (options.scope) query.set('scope', options.scope)
      const qs = query.toString()
      return request(
        runtime,
        { method: 'GET', path: qs ? `${root(organizationId)}?${qs}` : root(organizationId), signal: options.signal },
        workflowStateListSchema
      )
    },
    create(
      organizationId: string,
      input: CreateWorkflowStateInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: root(organizationId),
          body: input,
          signal: options.signal,
        },
        workflowStateSchema
      )
    },
    retrieve(organizationId: string, id: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/${encodeURIComponent(id)}`,
          signal: options.signal,
        },
        workflowStateSchema
      )
    },
    update(
      organizationId: string,
      id: string,
      input: UpdateWorkflowStateInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${root(organizationId)}/${encodeURIComponent(id)}`,
          body: input,
          signal: options.signal,
        },
        workflowStateSchema
      )
    },
    /** Team-owned states only; empty while the Team uses the tenant defaults. */
    listTeamStates(
      organizationId: string,
      teamId: string,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: teamRoot(organizationId, teamId),
          ...teamContext(options),
        },
        workflowStateListSchema
      )
    },
    /** Idempotently copies the tenant default states into Team-owned states. */
    customizeTeam(
      organizationId: string,
      teamId: string,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${teamRoot(organizationId, teamId)}/customize`,
          ...teamContext(options),
        },
        workflowStateListSchema
      )
    },
    createTeamState(
      organizationId: string,
      teamId: string,
      input: CreateTeamWorkflowStateInput,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: teamRoot(organizationId, teamId),
          body: input,
          ...teamContext(options),
        },
        workflowStateSchema
      )
    },
    updateTeamState(
      organizationId: string,
      teamId: string,
      stateId: string,
      input: UpdateTeamWorkflowStateInput,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${teamRoot(organizationId, teamId)}/${encodeURIComponent(stateId)}`,
          body: input,
          ...teamContext(options),
        },
        workflowStateSchema
      )
    },
    reorderTeamStates(
      organizationId: string,
      teamId: string,
      stateIds: string[],
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${teamRoot(organizationId, teamId)}/reorder`,
          body: { stateIds },
          ...teamContext(options),
        },
        workflowStateListSchema
      )
    },
    archiveTeamState(
      organizationId: string,
      teamId: string,
      stateId: string,
      input: ArchiveTeamWorkflowStateInput = {},
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${teamRoot(organizationId, teamId)}/${encodeURIComponent(stateId)}/archive`,
          body: input,
          ...teamContext(options),
        },
        archivedTeamWorkflowStateSchema
      )
    },
    reorder(
      organizationId: string,
      stateIds: string[],
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/reorder`,
          body: { stateIds },
          signal: options.signal,
        },
        workflowStateListSchema
      )
    },
    delete(organizationId: string, id: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: `${root(organizationId)}/${encodeURIComponent(id)}`,
          signal: options.signal,
        },
        deletedSchema
      )
    },
  }
}
