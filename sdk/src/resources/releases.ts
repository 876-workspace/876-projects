import { z } from 'zod'
import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  deletedSchema,
  releaseListSchema,
  releaseSchema,
  releaseStatusSchema,
  type CreateReleaseInput,
  type ListReleasesQuery,
  type Release,
  type ReleaseList,
  type ReleaseStatus,
  type RequestOptions,
  type UpdateReleaseInput,
} from '../types.js'

export {
  releaseListSchema,
  releaseSchema,
  releaseStatusSchema,
  type CreateReleaseInput,
  type ListReleasesQuery,
  type Release,
  type ReleaseList,
  type ReleaseStatus,
  type UpdateReleaseInput,
}

function root(organizationId: string, projectId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/projects/${encodeURIComponent(projectId)}/releases`
}

function one(organizationId: string, projectId: string, releaseId: string) {
  return `${root(organizationId, projectId)}/${encodeURIComponent(releaseId)}`
}

function toQueryString(params?: ListReleasesQuery): string {
  if (!params) return ''
  const search = new URLSearchParams()
  if (params.status) search.set('status', params.status)
  if (params.limit) search.set('limit', String(params.limit))
  if (params.startingAfter) search.set('starting_after', params.startingAfter)
  const qs = search.toString()
  return qs ? `?${qs}` : ''
}

export function createReleasesResource(runtime: Runtime) {
  return {
    list(
      organizationId: string,
      projectId: string,
      query: ListReleasesQuery & RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, projectId)}${toQueryString(query)}`,
          signal: query.signal,
        },
        releaseListSchema
      )
    },
    create(
      organizationId: string,
      projectId: string,
      input: CreateReleaseInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: root(organizationId, projectId),
          body: input,
          signal: options.signal,
        },
        releaseSchema
      )
    },
    retrieve(
      organizationId: string,
      projectId: string,
      releaseId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: one(organizationId, projectId, releaseId),
          signal: options.signal,
        },
        releaseSchema
      )
    },
    update(
      organizationId: string,
      projectId: string,
      releaseId: string,
      input: UpdateReleaseInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: one(organizationId, projectId, releaseId),
          body: input,
          signal: options.signal,
        },
        releaseSchema
      )
    },
    remove(
      organizationId: string,
      projectId: string,
      releaseId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: one(organizationId, projectId, releaseId),
          signal: options.signal,
        },
        deletedSchema
      )
    },
    page(
      organizationId: string,
      projectId: string,
      releaseId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${one(organizationId, projectId, releaseId)}/page`,
          signal: options.signal,
        },
        z.object({
          release: releaseSchema,
          issues: z.array(z.record(z.string(), z.unknown())),
          pullRequests: z.array(z.record(z.string(), z.unknown())),
          deployments: z.array(z.record(z.string(), z.unknown())),
        })
      )
    },
  }
}
