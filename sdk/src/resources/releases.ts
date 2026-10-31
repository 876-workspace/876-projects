import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  createListSchema,
  deletedSchema,
  type RequestOptions,
} from '../types.js'
import { z } from 'zod'

export const releaseStatusSchema = z.enum(['planned', 'released', 'archived'])
export type ReleaseStatus = z.infer<typeof releaseStatusSchema>

export const releaseSchema = z.object({
  object: z.literal('projects.release'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  status: releaseStatusSchema,
  startDate: z.number().nullable(),
  releaseDate: z.number().nullable(),
  releasedAt: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})

export type Release = z.infer<typeof releaseSchema>
export const releaseListSchema = createListSchema(releaseSchema)
export type ReleaseList = z.infer<typeof releaseListSchema>

export interface CreateReleaseInput {
  name: string
  description?: string | null
  status?: ReleaseStatus
  startDate?: number | null
  releaseDate?: number | null
  releasedAt?: number | null
}

export interface UpdateReleaseInput {
  name?: string
  description?: string | null
  status?: ReleaseStatus
  startDate?: number | null
  releaseDate?: number | null
  releasedAt?: number | null
}

export interface ListReleasesQuery {
  status?: ReleaseStatus
  limit?: number
  startingAfter?: string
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
