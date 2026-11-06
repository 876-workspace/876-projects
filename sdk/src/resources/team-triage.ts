import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  triageCountSchema,
  triageDuplicateResultSchema,
  triageIssueSchema,
  triageListSchema,
  triageSnoozeResultSchema,
  type AcceptTriageInput,
  type DeclineTriageInput,
  type DuplicateTriageInput,
  type SnoozeTriageInput,
} from '../teams/triage.js'
import type { TeamRequestOptions } from './teams.js'

function context(options: TeamRequestOptions) {
  return {
    signal: options.signal,
    headers: options.actorMembershipId
      ? { 'x-actor-membership-id': options.actorMembershipId }
      : undefined,
  }
}

export function createTeamTriageResource(runtime: Runtime) {
  const root = (organizationId: string, teamId: string) =>
    `/v1/organizations/${encodeURIComponent(organizationId)}/teams/${encodeURIComponent(teamId)}/triage`
  const item = (organizationId: string, teamId: string, issueRef: string) =>
    `${root(organizationId, teamId)}/${encodeURIComponent(issueRef)}`
  return {
    list(
      organizationId: string,
      teamId: string,
      query: { limit?: number } = {},
      options: TeamRequestOptions = {}
    ) {
      const search = new URLSearchParams()
      if (query.limit !== undefined) search.set('limit', String(query.limit))
      return request(
        runtime,
        {
          method: 'GET',
          path:
            root(organizationId, teamId) + (search.size ? `?${search}` : ''),
          ...context(options),
        },
        triageListSchema
      )
    },
    count(
      organizationId: string,
      teamId: string,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, teamId)}/count`,
          ...context(options),
        },
        triageCountSchema
      )
    },
    accept(
      organizationId: string,
      teamId: string,
      issueRef: string,
      input: AcceptTriageInput = {},
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${item(organizationId, teamId, issueRef)}/accept`,
          body: input,
          ...context(options),
        },
        triageIssueSchema
      )
    },
    decline(
      organizationId: string,
      teamId: string,
      issueRef: string,
      input: DeclineTriageInput,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${item(organizationId, teamId, issueRef)}/decline`,
          body: input,
          ...context(options),
        },
        triageIssueSchema
      )
    },
    duplicate(
      organizationId: string,
      teamId: string,
      issueRef: string,
      input: DuplicateTriageInput,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${item(organizationId, teamId, issueRef)}/duplicate`,
          body: input,
          ...context(options),
        },
        triageDuplicateResultSchema
      )
    },
    snooze(
      organizationId: string,
      teamId: string,
      issueRef: string,
      input: SnoozeTriageInput,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${item(organizationId, teamId, issueRef)}/snooze`,
          body: input,
          ...context(options),
        },
        triageSnoozeResultSchema
      )
    },
  }
}
