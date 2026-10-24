import { request } from '../request'
import type { Runtime } from '../runtime'
import {
  deletedSchema,
  issueEventListSchema,
  issueListSchema,
  issueSchema,
  type CreateIssueInput,
  type ListIssuesQuery,
  type RequestOptions,
  type UpdateIssueInput,
} from '../types'

function root(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/issues`
}

function toQueryString(params?: ListIssuesQuery): string {
  if (!params) return ''
  const search = new URLSearchParams()
  if (params.github) search.set('github', params.github)
  if (params.project) search.set('project', params.project)
  if (params.milestoneId) search.set('milestoneId', params.milestoneId)
  if (params.workKind) {
    const val = Array.isArray(params.workKind)
      ? params.workKind.join(',')
      : params.workKind
    search.set('workKind', val)
  }
  if (params.statusIds?.length)
    search.set('status_ids', params.statusIds.join(','))
  if (params.status) {
    const val = Array.isArray(params.status)
      ? params.status.join(',')
      : params.status
    search.set('status', val)
  }
  if (params.priority) {
    const val = Array.isArray(params.priority)
      ? params.priority.join(',')
      : params.priority
    search.set('priority', val)
  }
  if (params.assignee) search.set('assignee', params.assignee)
  if (params.creator) search.set('creator', params.creator)
  if (params.includeArchived !== undefined)
    search.set('include_archived', String(params.includeArchived))
  if (params.label) {
    const val = Array.isArray(params.label)
      ? params.label.join(',')
      : params.label
    search.set('label', val)
  }
  if (params.parent) search.set('parent', params.parent)
  if (params.q) search.set('q', params.q)
  if (typeof params.updatedSince === 'number') {
    search.set('updated_since', String(params.updatedSince))
  }
  if (typeof params.includeDeleted === 'boolean') {
    search.set('include_deleted', String(params.includeDeleted))
  }
  if (params.order) search.set('order', params.order)
  if (typeof params.limit === 'number') {
    search.set('limit', String(params.limit))
  }
  if (params.startingAfter) search.set('starting_after', params.startingAfter)
  if (params.endingBefore) search.set('ending_before', params.endingBefore)

  const qs = search.toString().replace(/%2C/g, ',')
  return qs ? `?${qs}` : ''
}

export function createIssuesResource(runtime: Runtime) {
  return {
    list(organizationId: string, query: ListIssuesQuery & RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}${toQueryString(query)}`,
          agentSessionId: query.agentSessionId,
          signal: query.signal,
        },
        issueListSchema
      )
    },
    create(
      organizationId: string,
      input: CreateIssueInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: root(organizationId),
          body: input,
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        issueSchema
      )
    },
    retrieve(
      organizationId: string,
      issueRef: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/${encodeURIComponent(issueRef)}`,
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        issueSchema
      )
    },
    update(
      organizationId: string,
      issueRef: string,
      input: UpdateIssueInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${root(organizationId)}/${encodeURIComponent(issueRef)}`,
          body: input,
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        issueSchema
      )
    },
    archive(
      organizationId: string,
      issueRef: string,
      input: { actor?: import('../types').IssueActor } = {},
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/${encodeURIComponent(issueRef)}/archive`,
          body: input,
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        issueSchema
      )
    },
    restore(
      organizationId: string,
      issueRef: string,
      input: { actor?: import('../types').IssueActor } = {},
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/${encodeURIComponent(issueRef)}/restore`,
          body: input,
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        issueSchema
      )
    },
    delete(
      organizationId: string,
      issueRef: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: `${root(organizationId)}/${encodeURIComponent(issueRef)}`,
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        deletedSchema
      )
    },
    events: {
      list(
        organizationId: string,
        issueRef: string,
        options: RequestOptions & {
          limit?: number
          startingAfter?: string
        } = {}
      ) {
        const query = new URLSearchParams()
        if (options.limit) query.set('limit', String(options.limit))
        if (options.startingAfter)
          query.set('starting_after', options.startingAfter)
        return request(
          runtime,
          {
            method: 'GET',
            path: `${root(organizationId)}/${encodeURIComponent(issueRef)}/events${query.size ? `?${query}` : ''}`,
            agentSessionId: options.agentSessionId,
            signal: options.signal,
          },
          issueEventListSchema
        )
      },
    },
  }
}
