import type { ClientRequestInit } from './shared/core/client/index.js'
import type { z } from 'zod'

import { request } from './request.js'
import { buildRuntime, type Runtime } from './runtime.js'
import {
  portalActivityFeedSchema,
  portalCommentArraySchema,
  portalAttachmentListSchema,
  portalCommentSchema,
  portalDiscussionDetailSchema,
  portalDiscussionListSchema,
  portalInvoiceArraySchema,
  portalIssueListSchema,
  portalIssueSchema,
  portalGoalCommentArraySchema,
  portalGoalCommentSchema,
  portalGoalListSchema,
  portalGoalSchema,
  portalGoalHoursArraySchema,
  type PortalActivityQuery,
  type PortalClientOptions,
  type PortalListQuery,
  type RequestOptions,
} from './types.js'

function root(organizationId: string, projectId: string) {
  return `/portal/organizations/${encodeURIComponent(organizationId)}/projects/${encodeURIComponent(projectId)}`
}

function toListQueryString(params: PortalListQuery): string {
  const search = new URLSearchParams()
  if (typeof params.limit === 'number')
    search.set('limit', String(params.limit))
  if (params.startingAfter) search.set('starting_after', params.startingAfter)
  const query = search.toString()
  return query ? `?${query}` : ''
}

function toActivityQueryString(params: PortalActivityQuery): string {
  const search = new URLSearchParams()
  if (typeof params.limit === 'number')
    search.set('limit', String(params.limit))
  if (params.cursor) search.set('cursor', params.cursor)
  const query = search.toString()
  return query ? `?${query}` : ''
}

type PortalRuntime = {
  runtime: Runtime
  actingUserId: string
}

function portalRequest<T>(
  portal: PortalRuntime,
  init: ClientRequestInit,
  dataSchema: z.ZodType<T>
) {
  return request(
    portal.runtime,
    { ...init, headers: { 'x-user-id': portal.actingUserId } },
    dataSchema
  )
}

export const portalDiscussionPostSchema =
  portalDiscussionDetailSchema.shape.posts.element

export function create876ProjectsPortalClient(options: PortalClientOptions) {
  const portal: PortalRuntime = {
    runtime: buildRuntime(options),
    actingUserId: options.actingUserId,
  }
  const base = (organizationId: string, projectId: string) =>
    root(organizationId, projectId)
  return {
    listIssues(
      organizationId: string,
      projectId: string,
      query: PortalListQuery & RequestOptions = {}
    ) {
      const { signal, ...params } = query
      return portalRequest(
        portal,
        {
          method: 'GET',
          path: `${base(organizationId, projectId)}/issues${toListQueryString(params)}`,
          signal,
        },
        portalIssueListSchema
      )
    },
    retrieveIssue(
      organizationId: string,
      projectId: string,
      issueRef: string,
      options: RequestOptions = {}
    ) {
      return portalRequest(
        portal,
        {
          method: 'GET',
          path: `${base(organizationId, projectId)}/issues/${encodeURIComponent(issueRef)}`,
          signal: options.signal,
        },
        portalIssueSchema
      )
    },
    listIssueComments(
      organizationId: string,
      projectId: string,
      issueRef: string,
      options: RequestOptions = {}
    ) {
      return portalRequest(
        portal,
        {
          method: 'GET',
          path: `${base(organizationId, projectId)}/issues/${encodeURIComponent(issueRef)}/comments`,
          signal: options.signal,
        },
        portalCommentArraySchema
      )
    },
    createIssueComment(
      organizationId: string,
      projectId: string,
      issueRef: string,
      input: { body: string },
      options: RequestOptions = {}
    ) {
      return portalRequest(
        portal,
        {
          method: 'POST',
          path: `${base(organizationId, projectId)}/issues/${encodeURIComponent(issueRef)}/comments`,
          body: input,
          signal: options.signal,
        },
        portalCommentSchema
      )
    },
    listGoals(
      organizationId: string,
      projectId: string,
      query: PortalListQuery & RequestOptions = {}
    ) {
      const { signal, ...params } = query
      return portalRequest(
        portal,
        {
          method: 'GET',
          path: `${base(organizationId, projectId)}/goals${toListQueryString(params)}`,
          signal,
        },
        portalGoalListSchema
      )
    },
    retrieveGoal(
      organizationId: string,
      projectId: string,
      goalId: string,
      options: RequestOptions = {}
    ) {
      return portalRequest(
        portal,
        {
          method: 'GET',
          path: `${base(organizationId, projectId)}/goals/${encodeURIComponent(goalId)}`,
          signal: options.signal,
        },
        portalGoalSchema
      )
    },
    listGoalComments(
      organizationId: string,
      projectId: string,
      goalId: string,
      options: RequestOptions = {}
    ) {
      return portalRequest(
        portal,
        {
          method: 'GET',
          path: `${base(organizationId, projectId)}/goals/${encodeURIComponent(goalId)}/comments`,
          signal: options.signal,
        },
        portalGoalCommentArraySchema
      )
    },
    createGoalComment(
      organizationId: string,
      projectId: string,
      goalId: string,
      input: { body: string },
      options: RequestOptions = {}
    ) {
      return portalRequest(
        portal,
        {
          method: 'POST',
          path: `${base(organizationId, projectId)}/goals/${encodeURIComponent(goalId)}/comments`,
          body: input,
          signal: options.signal,
        },
        portalGoalCommentSchema
      )
    },
    listDiscussions(
      organizationId: string,
      projectId: string,
      query: PortalListQuery & RequestOptions = {}
    ) {
      const { signal, ...params } = query
      return portalRequest(
        portal,
        {
          method: 'GET',
          path: `${base(organizationId, projectId)}/discussions${toListQueryString(params)}`,
          signal,
        },
        portalDiscussionListSchema
      )
    },
    retrieveDiscussion(
      organizationId: string,
      projectId: string,
      discussionId: string,
      options: RequestOptions & { startingAfter?: string } = {}
    ) {
      return portalRequest(
        portal,
        {
          method: 'GET',
          path: `${base(organizationId, projectId)}/discussions/${encodeURIComponent(discussionId)}${toListQueryString({ startingAfter: options.startingAfter })}`,
          signal: options.signal,
        },
        portalDiscussionDetailSchema
      )
    },
    createDiscussionPost(
      organizationId: string,
      projectId: string,
      discussionId: string,
      input: { body: string; requestId?: string },
      options: RequestOptions = {}
    ) {
      return portalRequest(
        portal,
        {
          method: 'POST',
          path: `${base(organizationId, projectId)}/discussions/${encodeURIComponent(discussionId)}/posts`,
          body: input,
          signal: options.signal,
        },
        portalDiscussionPostSchema
      )
    },
    listAttachments(
      organizationId: string,
      projectId: string,
      query: PortalListQuery & RequestOptions = {}
    ) {
      const { signal, ...params } = query
      return portalRequest(
        portal,
        {
          method: 'GET',
          path: `${base(organizationId, projectId)}/attachments${toListQueryString(params)}`,
          signal,
        },
        portalAttachmentListSchema
      )
    },
    listActivity(
      organizationId: string,
      projectId: string,
      query: PortalActivityQuery & RequestOptions = {}
    ) {
      const { signal, ...params } = query
      return portalRequest(
        portal,
        {
          method: 'GET',
          path: `${base(organizationId, projectId)}/activity${toActivityQueryString(params)}`,
          signal,
        },
        portalActivityFeedSchema
      )
    },
    getTimeByGoal(
      organizationId: string,
      projectId: string,
      options: RequestOptions = {}
    ) {
      return portalRequest(
        portal,
        {
          method: 'GET',
          path: `${base(organizationId, projectId)}/time-by-goal`,
          signal: options.signal,
        },
        portalGoalHoursArraySchema
      )
    },
    listInvoices(
      organizationId: string,
      projectId: string,
      options: RequestOptions = {}
    ) {
      return portalRequest(
        portal,
        {
          method: 'GET',
          path: `${base(organizationId, projectId)}/invoices`,
          signal: options.signal,
        },
        portalInvoiceArraySchema
      )
    },
  }
}

export type ProjectsPortalClient = ReturnType<
  typeof create876ProjectsPortalClient
>

export type { PortalDiscussionList, PortalDiscussionDetail } from './types.js'
