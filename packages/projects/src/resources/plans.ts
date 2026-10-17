import { request } from '../request'
import type { Runtime } from '../runtime'
import type { RequestOptions } from '../types'
import { createListSchema } from '../list-schema'
import {
  planLineageSchema,
  type PlanSupersedeInput,
} from '../types/plan-lineage'
import {
  planExportSchema,
  planListSchema,
  planPageSummaryListSchema,
  planRevisionListSchema,
  planSchema,
  type CreatePlanInput,
  type UpdatePlanInput,
  type DocumentLink,
  type ListPlanSummariesQuery,
  type PlanExportOptions,
  type PlansQuery,
  type PlanWorkInput,
} from '../plans'

export function createPlansResource(runtime: Runtime) {
  function root(org: string, project: string) {
    return `/v1/organizations/${encodeURIComponent(org)}/projects/${encodeURIComponent(project)}/plans`
  }
  function item(org: string, project: string, ref: string) {
    return `${root(org, project)}/${encodeURIComponent(ref)}`
  }
  return {
    supersede(
      org: string,
      project: string,
      successor: string,
      input: PlanSupersedeInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${item(org, project, successor)}/supersede`,
          body: input,
          signal: options.signal,
        },
        planLineageSchema
      )
    },
    lineage(
      org: string,
      project: string,
      ref: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${item(org, project, ref)}/lineage`,
          signal: options.signal,
        },
        createListSchema(planLineageSchema)
      )
    },
    createWork(
      org: string,
      project: string,
      ref: string,
      input: PlanWorkInput,
      authorUserId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${item(org, project, ref)}/work`,
          body: { input, authorUserId },
          signal: options.signal,
        },
        planSchema
      )
    },
    list(
      org: string,
      project: string,
      query: Partial<PlansQuery> & RequestOptions = {}
    ) {
      const search = new URLSearchParams()
      for (const key of [
        'status',
        'kind',
        'milestoneId',
        'limit',
        'starting_after',
      ] as const)
        if (query[key] !== undefined) search.set(key, String(query[key]))
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(org, project)}?${search}`,
          signal: query.signal,
        },
        planListSchema
      )
    },
    retrieve(
      org: string,
      project: string,
      ref: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: item(org, project, ref),
          signal: options.signal,
        },
        planSchema
      )
    },
    create(
      org: string,
      project: string,
      input: CreatePlanInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: root(org, project),
          body: input,
          signal: options.signal,
        },
        planSchema
      )
    },
    update(
      org: string,
      project: string,
      ref: string,
      input: UpdatePlanInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: item(org, project, ref),
          body: input,
          signal: options.signal,
        },
        planSchema
      )
    },
    linksUpdate(
      org: string,
      project: string,
      ref: string,
      associations: DocumentLink[],
      author: { authorUserId?: string; authorExecutionId?: string } = {},
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PUT',
          path: `${item(org, project, ref)}/links`,
          body: { associations, ...author },
          signal: options.signal,
        },
        planSchema
      )
    },
    history(
      org: string,
      project: string,
      ref: string,
      query: { limit?: number; starting_after?: string } & RequestOptions = {}
    ) {
      const search = new URLSearchParams()
      if (query.limit) search.set('limit', String(query.limit))
      if (query.starting_after)
        search.set('starting_after', query.starting_after)
      return request(
        runtime,
        {
          method: 'GET',
          path: `${item(org, project, ref)}/history?${search}`,
          signal: query.signal,
        },
        planRevisionListSchema
      )
    },
    export(
      org: string,
      project: string,
      ref: string,
      options: RequestOptions & PlanExportOptions = {}
    ) {
      const search = new URLSearchParams()
      if (options.format) search.set('format', options.format)
      if (options.revisionId) search.set('revisionId', options.revisionId)
      const query = search.size > 0 ? `?${search}` : ''
      return request(
        runtime,
        {
          method: 'GET',
          path: `${item(org, project, ref)}/export${query}`,
          signal: options.signal,
        },
        planExportSchema
      )
    },
    summaries(
      org: string,
      project: string,
      query: ListPlanSummariesQuery & RequestOptions = {}
    ) {
      const { signal, ...params } = query
      const search = new URLSearchParams()
      if (typeof params.limit === 'number')
        search.set('limit', String(params.limit))
      if (params.startingAfter)
        search.set('starting_after', params.startingAfter)
      if (params.parentPageId !== undefined && params.parentPageId !== null)
        search.set('parentPageId', params.parentPageId)
      if (params.issueId) search.set('issueId', params.issueId)
      if (params.runId) search.set('runId', params.runId)
      const suffix = search.size > 0 ? `?${search}` : ''
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(org, project)}/-/summaries${suffix}`,
          signal,
        },
        planPageSummaryListSchema
      )
    },
  }
}
