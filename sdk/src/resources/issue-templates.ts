import { z } from 'zod'
import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import type { TeamRequestOptions } from './teams.js'
import {
  deletedSchema,
  issueSchema,
  issueTemplateListSchema,
  issueTemplateSchema,
  issueTemplateScheduleSchema,
  issueTemplateScheduleListSchema,
  type IssueTemplateScheduleInput,
  projectTemplateVersionListSchema,
  teamIssueTemplateDefaultsSchema,
  type CreateIssueFromTemplateInput,
  type CreateIssueTemplateInput,
  type UpdateIssueTemplateInput,
  type UpdateTeamIssueTemplateDefaultsInput,
} from '../types.js'

function toQueryString(query: { teamId?: string }): string {
  return query.teamId ? `?teamId=${encodeURIComponent(query.teamId)}` : ''
}

function context(options: TeamRequestOptions) {
  return {
    signal: options.signal,
    headers: options.actorMembershipId
      ? { 'x-actor-membership-id': options.actorMembershipId }
      : undefined,
  }
}

function root(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}`
}

export function createIssueTemplatesResource(runtime: Runtime) {
  const templates = (organizationId: string) =>
    `${root(organizationId)}/issue-templates`
  const one = (organizationId: string, templateId: string) =>
    `${templates(organizationId)}/${encodeURIComponent(templateId)}`
  const schedulePath = (organizationId: string, projectId: string, templateId: string) =>
    `${root(organizationId)}/projects/${encodeURIComponent(projectId)}/issue-templates/${encodeURIComponent(templateId)}/schedules`
  return {
    /** Lists up to 50 schedules owned by the signed-in person in this Project. */
    listSchedules(organizationId: string, projectId: string, templateId: string, options: TeamRequestOptions = {}) {
      return request(runtime, {
        method: 'GET', path: schedulePath(organizationId, projectId, templateId), ...context(options),
      }, issueTemplateScheduleListSchema)
    },
    /** Pins the current workspace Issue template version. firstRunAt is Unix seconds (UTC). */
    createSchedule(organizationId: string, projectId: string, templateId: string, input: IssueTemplateScheduleInput, options: TeamRequestOptions = {}) {
      return request(runtime, {
        method: 'POST', path: schedulePath(organizationId, projectId, templateId), body: input, ...context(options),
      }, issueTemplateScheduleSchema)
    },
    /** Stops future occurrences; past Issues are not changed. */
    pauseSchedule(organizationId: string, projectId: string, templateId: string, scheduleId: string, options: TeamRequestOptions = {}) {
      return request(runtime, {
        method: 'POST',
        path: `${schedulePath(organizationId, projectId, templateId)}/${encodeURIComponent(scheduleId)}/pause`,
        ...context(options),
      }, z.object({ paused: z.literal(true) }))
    },
    /** With `teamId`, returns tenant templates plus that Team's templates. */
    list(
      organizationId: string,
      query: { teamId?: string } = {},
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${templates(organizationId)}${toQueryString(query)}`,
          ...context(options),
        },
        issueTemplateListSchema
      )
    },
    create(
      organizationId: string,
      input: CreateIssueTemplateInput,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: templates(organizationId),
          body: input,
          ...context(options),
        },
        issueTemplateSchema
      )
    },
    retrieve(
      organizationId: string,
      templateId: string,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: one(organizationId, templateId),
          ...context(options),
        },
        issueTemplateSchema
      )
    },
    update(
      organizationId: string,
      templateId: string,
      input: UpdateIssueTemplateInput,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: one(organizationId, templateId),
          body: input,
          ...context(options),
        },
        issueTemplateSchema
      )
    },
    delete(
      organizationId: string,
      templateId: string,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: one(organizationId, templateId),
          ...context(options),
        },
        deletedSchema
      )
    },
    listVersions(
      organizationId: string,
      templateId: string,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${one(organizationId, templateId)}/versions`,
          ...context(options),
        },
        projectTemplateVersionListSchema
      )
    },
    /** Creates the Issue and its sub-issue blueprints in one transaction. */
    createIssue(
      organizationId: string,
      templateId: string,
      input: CreateIssueFromTemplateInput,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${one(organizationId, templateId)}/issues`,
          body: input,
          ...context(options),
        },
        issueSchema
      )
    },
    getTeamDefaults(
      organizationId: string,
      teamId: string,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/teams/${encodeURIComponent(teamId)}/issue-template-defaults`,
          ...context(options),
        },
        teamIssueTemplateDefaultsSchema
      )
    },
    putTeamDefaults(
      organizationId: string,
      teamId: string,
      input: UpdateTeamIssueTemplateDefaultsInput,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PUT',
          path: `${root(organizationId)}/teams/${encodeURIComponent(teamId)}/issue-template-defaults`,
          body: input,
          ...context(options),
        },
        teamIssueTemplateDefaultsSchema
      )
    },
  }
}

export type IssueTemplatesResource = ReturnType<
  typeof createIssueTemplatesResource
>
