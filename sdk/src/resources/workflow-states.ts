import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  archivedTeamWorkflowStateSchema,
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

export function createWorkflowStatesResource(runtime: Runtime) {
  return {
    list(organizationId: string, options: RequestOptions & { teamId?: string } = {}) {
      return request(
        runtime,
        { method: 'GET', path: options.teamId ? `${root(organizationId)}?teamId=${encodeURIComponent(options.teamId)}` : root(organizationId), signal: options.signal },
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
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: teamRoot(organizationId, teamId),
          signal: options.signal,
        },
        workflowStateListSchema
      )
    },
    /** Idempotently copies the tenant default states into Team-owned states. */
    customizeTeam(
      organizationId: string,
      teamId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${teamRoot(organizationId, teamId)}/customize`,
          signal: options.signal,
        },
        workflowStateListSchema
      )
    },
    createTeamState(
      organizationId: string,
      teamId: string,
      input: CreateTeamWorkflowStateInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: teamRoot(organizationId, teamId),
          body: input,
          signal: options.signal,
        },
        workflowStateSchema
      )
    },
    updateTeamState(
      organizationId: string,
      teamId: string,
      stateId: string,
      input: UpdateTeamWorkflowStateInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${teamRoot(organizationId, teamId)}/${encodeURIComponent(stateId)}`,
          body: input,
          signal: options.signal,
        },
        workflowStateSchema
      )
    },
    reorderTeamStates(
      organizationId: string,
      teamId: string,
      stateIds: string[],
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${teamRoot(organizationId, teamId)}/reorder`,
          body: { stateIds },
          signal: options.signal,
        },
        workflowStateListSchema
      )
    },
    archiveTeamState(
      organizationId: string,
      teamId: string,
      stateId: string,
      input: ArchiveTeamWorkflowStateInput = {},
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${teamRoot(organizationId, teamId)}/${encodeURIComponent(stateId)}/archive`,
          body: input,
          signal: options.signal,
        },
        archivedTeamWorkflowStateSchema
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
        workflowStateSchema
      )
    },
  }
}
