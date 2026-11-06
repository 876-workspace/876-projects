import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import type { TeamRequestOptions } from './teams.js'
import {
  deletedSchema,
  issueSchema,
  issueTemplateListSchema,
  issueTemplateSchema,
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
  return {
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
