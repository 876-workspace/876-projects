import {
  appendActivityFilter,
  type ActivityFilterQuery,
} from '../activity-kinds.js'
import { z } from 'zod'
import {
  issueDraftSchema,
  issueDraftsListSchema,
  type IssueDraftFields,
} from '../types/issue-drafts.js'
import {
  consolidatedEvidenceSchema,
  duplicateEvidencePreviewSchema,
  duplicateEvidenceResultSchema,
  type DuplicateEvidenceApply,
} from '../types/duplicate-evidence.js'
import { encodeResourceViewQuery } from '../list-views.js'
import { request } from '../request.js'
import type { TeamRequestOptions } from './teams.js'
import { actorHeaders, type ListViewRequestOptions } from './actor-headers.js'
import { issueTracesSchema } from '../project-reads.js'
import type { Runtime } from '../runtime.js'
import {
  bulkIssueListSchema,
  deletedSchema,
  issueCheckSchema,
  issueEventListSchema,
  issueListSchema,
  issueSchema,
  markDuplicateResultSchema,
  reorderIssueResultSchema,
  type CreateIssueInput,
  type BulkUpdateIssuesInput,
  type CreateSubIssuesInput,
  type ListIssuesQuery,
  type MarkDuplicateInput,
  type ReorderIssueInput,
  type RequestOptions,
  type UpdateIssueInput,
} from '../types.js'

function root(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/issues`
}

function toQueryString(params?: ListIssuesQuery): string {
  if (!params) return ''
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(encodeResourceViewQuery(params)))
    if (value !== undefined) search.set(key, value)
  if (params.keepViewFilter !== undefined)
    search.set('keep_view_filter', String(params.keepViewFilter))
  if (params.github) search.set('github', params.github)
  if (params.project) search.set('project', params.project)
  if (params.teamId) search.set('team_id', params.teamId)
  if (params.goalId) search.set('goalId', params.goalId)
  if (params.cycleId) search.set('cycleId', params.cycleId)
  if (params.releaseId) search.set('releaseId', params.releaseId)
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
  if (params.claimed !== undefined)
    search.set('claimed', String(params.claimed))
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

function draftsRoot(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/issue-drafts`
}

export function createIssuesResource(runtime: Runtime) {
  return {
    listDrafts(organizationId: string, after?: string) {
      const query = after ? `?after=${encodeURIComponent(after)}` : ''
      return request(
        runtime,
        { method: 'GET', path: draftsRoot(organizationId) + query },
        issueDraftsListSchema
      )
    },
    retrieveDraft(organizationId: string, id: string) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${draftsRoot(organizationId)}/${encodeURIComponent(id)}`,
        },
        issueDraftSchema
      )
    },
    createDraft(organizationId: string, fields: IssueDraftFields) {
      return request(
        runtime,
        { method: 'POST', path: draftsRoot(organizationId), body: fields },
        issueDraftSchema
      )
    },
    updateDraft(
      organizationId: string,
      id: string,
      revision: number,
      fields: IssueDraftFields
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${draftsRoot(organizationId)}/${encodeURIComponent(id)}`,
          body: { revision, fields },
        },
        issueDraftSchema
      )
    },
    discardDraft(organizationId: string, id: string, revision: number) {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: `${draftsRoot(organizationId)}/${encodeURIComponent(id)}?revision=${encodeURIComponent(revision)}`,
        },
        deletedSchema
      )
    },
    /** The Issues before and after `issueId` in a list, across its pages. */
    neighbours(
      organizationId: string,
      issueId: string,
      query: Omit<ListIssuesQuery, 'limit' | 'startingAfter' | 'endingBefore'> &
        ListViewRequestOptions = {}
    ) {
      const search = new URLSearchParams(toQueryString(query))
      search.set('anchor', issueId)
      const record = z.object({ id: z.string(), identifier: z.string() })
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/neighbours?${search}`,
          signal: query.signal,
          ...actorHeaders(query),
        },
        z.object({ previous: record.nullable(), next: record.nullable() })
      )
    },
    /** A view that depends on the caller needs `actorUserId`. */
    list(
      organizationId: string,
      query: ListIssuesQuery & ListViewRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}${toQueryString(query)}`,
          signal: query.signal,
          ...actorHeaders(query),
        },
        issueListSchema
      )
    },
    create(
      organizationId: string,
      input: CreateIssueInput,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: root(organizationId),
          body: input,
          signal: options.signal,
          headers: options.actorMembershipId
            ? { 'x-actor-membership-id': options.actorMembershipId }
            : undefined,
        },
        issueSchema
      )
    },
    /** Ask whether `create` would accept the input. Nothing is written. */
    check(
      organizationId: string,
      input: CreateIssueInput,
      options: TeamRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/check`,
          body: input,
          signal: options.signal,
          headers: options.actorMembershipId
            ? { 'x-actor-membership-id': options.actorMembershipId }
            : undefined,
        },
        issueCheckSchema
      )
    },
    createSubIssues(
      organizationId: string,
      issueRef: string,
      input: CreateSubIssuesInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/${encodeURIComponent(issueRef)}/sub-issues`,
          body: input,
          signal: options.signal,
        },
        issueSchema.array()
      )
    },
    reorder(
      organizationId: string,
      issueRef: string,
      input: ReorderIssueInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/${encodeURIComponent(issueRef)}/reorder`,
          body: input,
          signal: options.signal,
        },
        reorderIssueResultSchema
      )
    },
    previewDuplicateEvidence(
      organizationId: string,
      issueRef: string,
      canonicalIssueRef: string
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/${encodeURIComponent(issueRef)}/duplicate-evidence/preview`,
          body: { canonicalIssueRef },
        },
        duplicateEvidencePreviewSchema
      )
    },
    consolidateDuplicateEvidence(
      organizationId: string,
      issueRef: string,
      input: DuplicateEvidenceApply
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/${encodeURIComponent(issueRef)}/duplicate-evidence`,
          body: input,
        },
        duplicateEvidenceResultSchema
      )
    },
    consolidatedEvidence(organizationId: string, issueRef: string) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/${encodeURIComponent(issueRef)}/consolidated-evidence`,
        },
        consolidatedEvidenceSchema
      )
    },
    markDuplicate(
      organizationId: string,
      issueRef: string,
      input: MarkDuplicateInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/${encodeURIComponent(issueRef)}/mark-duplicate`,
          body: input,
          signal: options.signal,
        },
        markDuplicateResultSchema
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
          signal: options.signal,
        },
        issueSchema
      )
    },
    traces(
      organizationId: string,
      issueRef: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/${encodeURIComponent(issueRef)}/traces`,
          signal: options.signal,
        },
        issueTracesSchema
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
          signal: options.signal,
        },
        issueSchema
      )
    },
    bulkUpdate(
      organizationId: string,
      input: BulkUpdateIssuesInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${root(organizationId)}/bulk`,
          body: input,
          signal: options.signal,
        },
        bulkIssueListSchema
      )
    },
    archive(
      organizationId: string,
      issueRef: string,
      input: { actor?: import('../types.js').IssueActor } = {},
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/${encodeURIComponent(issueRef)}/archive`,
          body: input,
          signal: options.signal,
        },
        issueSchema
      )
    },
    restore(
      organizationId: string,
      issueRef: string,
      input: { actor?: import('../types.js').IssueActor } = {},
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/${encodeURIComponent(issueRef)}/restore`,
          body: input,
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
          signal: options.signal,
        },
        deletedSchema
      )
    },
    events: {
      list(
        organizationId: string,
        issueRef: string,
        options: RequestOptions &
          ActivityFilterQuery & {
            limit?: number
            startingAfter?: string
          } = {}
      ) {
        const query = new URLSearchParams()
        if (options.limit) query.set('limit', String(options.limit))
        if (options.startingAfter)
          query.set('starting_after', options.startingAfter)
        appendActivityFilter(query, options)
        return request(
          runtime,
          {
            method: 'GET',
            path: `${root(organizationId)}/${encodeURIComponent(issueRef)}/events${query.size ? `?${query}` : ''}`,
            signal: options.signal,
          },
          issueEventListSchema
        )
      },
    },
  }
}
