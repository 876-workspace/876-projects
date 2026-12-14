import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  statusUpdateCommentListSchema,
  statusUpdateCommentSchema,
  statusUpdateListSchema,
  statusUpdateSchema,
  resourcePinListSchema,
  type CreateStatusUpdateCommentInput,
  updateDraftContextSchema,
  updateChangeFactsSchema,
  type CreateStatusUpdateInput,
  type GetUpdateDraftContextQuery,
  type ListStatusUpdatesQuery,
} from '../coordination.js'
import {
  initiativeEventListSchema,
  initiativeListSchema,
  initiativeProjectListSchema,
  initiativeProjectSchema,
  initiativeRollupBatchSchema,
  initiativeRollupSchema,
  initiativeSchema,
  initiativeSummaryListSchema,
  type AttachInitiativeProjectInput,
  type CreateInitiativeInput,
  type ListInitiativesQuery,
  type UpdateInitiativeInput,
} from '../initiatives.js'
import {
  deletedSchema,
  projectLabelListSchema,
  projectSchema,
  type CreateProjectInput,
  type RequestOptions,
  type SetProjectLabelsInput,
} from '../types.js'
import { z } from 'zod'

function root(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/initiatives`
}
function one(organizationId: string, initiativeId: string) {
  return `${root(organizationId)}/${encodeURIComponent(initiativeId)}`
}

function qs(entries: Record<string, string | number | boolean | undefined>) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(entries))
    if (value !== undefined) search.set(key, String(value))
  const text = search.toString()
  return text ? `?${text}` : ''
}

export const initiativeProjectCreatedSchema = z.object({
  project: projectSchema,
  link: initiativeProjectSchema,
})

export function createInitiativesResource(runtime: Runtime) {
  return {
    list(
      organizationId: string,
      query: ListInitiativesQuery & RequestOptions = {}
    ) {
      const { signal, startingAfter, includeArchived, ...rest } = query
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}${qs({
            ...rest,
            include_archived: includeArchived,
            starting_after: startingAfter,
          })}`,
          signal,
        },
        initiativeListSchema
      )
    },
    create(
      organizationId: string,
      input: CreateInitiativeInput,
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
        initiativeSchema
      )
    },
    retrieve(
      organizationId: string,
      initiativeId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: one(organizationId, initiativeId),
          signal: options.signal,
        },
        initiativeSchema
      )
    },
    update(
      organizationId: string,
      initiativeId: string,
      input: UpdateInitiativeInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: one(organizationId, initiativeId),
          body: input,
          signal: options.signal,
        },
        initiativeSchema
      )
    },
    delete(
      organizationId: string,
      initiativeId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: one(organizationId, initiativeId),
          signal: options.signal,
        },
        deletedSchema
      )
    },
    children(
      organizationId: string,
      initiativeId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${one(organizationId, initiativeId)}/children`,
          signal: options.signal,
        },
        initiativeListSchema
      )
    },
    /** Moves under a new parent, or to the root with `null`. */
    reparent(
      organizationId: string,
      initiativeId: string,
      parentInitiativeId: string | null,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${one(organizationId, initiativeId)}/parent`,
          body: { parentInitiativeId },
          signal: options.signal,
        },
        initiativeSchema
      )
    },
    rollup(
      organizationId: string,
      initiativeId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${one(organizationId, initiativeId)}/rollup`,
          signal: options.signal,
        },
        initiativeRollupSchema
      )
    },
    /** Rollups for up to 50 Initiative ids in one request. */
    rollups(
      organizationId: string,
      ids: string[],
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/rollups${qs({ ids: ids.join(',') })}`,
          signal: options.signal,
        },
        initiativeRollupBatchSchema
      )
    },
    projects: {
      list(
        organizationId: string,
        initiativeId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${one(organizationId, initiativeId)}/projects`,
            signal: options.signal,
          },
          initiativeProjectListSchema
        )
      },
      attach(
        organizationId: string,
        initiativeId: string,
        input: AttachInitiativeProjectInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${one(organizationId, initiativeId)}/projects`,
            body: input,
            signal: options.signal,
          },
          initiativeProjectSchema
        )
      },
      detach(
        organizationId: string,
        initiativeId: string,
        projectId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'DELETE',
            path: `${one(organizationId, initiativeId)}/projects/${encodeURIComponent(projectId)}`,
            signal: options.signal,
          },
          deletedSchema
        )
      },
      reorder(
        organizationId: string,
        initiativeId: string,
        projectIds: string[],
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'PUT',
            path: `${one(organizationId, initiativeId)}/projects/order`,
            body: { projectIds },
            signal: options.signal,
          },
          initiativeProjectListSchema
        )
      },
      /** Creates a Project and attaches it in one request. */
      create(
        organizationId: string,
        initiativeId: string,
        input: CreateProjectInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${one(organizationId, initiativeId)}/projects/new`,
            body: input,
            signal: options.signal,
          },
          initiativeProjectCreatedSchema
        )
      },
    },
    activity(
      organizationId: string,
      initiativeId: string,
      query: { limit?: number; startingAfter?: string } & RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${one(organizationId, initiativeId)}/activity${qs({
            limit: query.limit,
            starting_after: query.startingAfter,
          })}`,
          signal: query.signal,
        },
        initiativeEventListSchema
      )
    },
    /** Initiatives a Project belongs to. */
    forProject(
      organizationId: string,
      projectId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `/v1/organizations/${encodeURIComponent(organizationId)}/projects/${encodeURIComponent(projectId)}/initiatives`,
          signal: options.signal,
        },
        initiativeSummaryListSchema
      )
    },
    labels: {
      list(
        organizationId: string,
        initiativeId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${one(organizationId, initiativeId)}/labels`,
            signal: options.signal,
          },
          projectLabelListSchema
        )
      },
      set(
        organizationId: string,
        initiativeId: string,
        input: SetProjectLabelsInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'PUT',
            path: `${one(organizationId, initiativeId)}/labels`,
            body: input,
            signal: options.signal,
          },
          projectLabelListSchema
        )
      },
    },
    updates: {
      list(
        organizationId: string,
        initiativeId: string,
        query: ListStatusUpdatesQuery & RequestOptions = {}
      ) {
        const { signal, startingAfter, ...rest } = query
        return request(
          runtime,
          {
            method: 'GET',
            path: `${one(organizationId, initiativeId)}/updates${qs({
              limit: rest.limit,
              drafts: rest.drafts || undefined,
              starting_after: startingAfter,
            })}`,
            signal,
          },
          statusUpdateListSchema
        )
      },
      /** Agents pass `source: 'agent-draft'`; a person publishes it. */
      create(
        organizationId: string,
        initiativeId: string,
        input: CreateStatusUpdateInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${one(organizationId, initiativeId)}/updates`,
            body: input,
            signal: options.signal,
          },
          statusUpdateSchema
        )
      },
      listComments(
        organizationId: string,
        initiativeId: string,
        updateId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${one(organizationId, initiativeId)}/updates/${encodeURIComponent(updateId)}/comments`,
            signal: options.signal,
          },
          statusUpdateCommentListSchema
        )
      },
      createComment(
        organizationId: string,
        initiativeId: string,
        updateId: string,
        input: CreateStatusUpdateCommentInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${one(organizationId, initiativeId)}/updates/${encodeURIComponent(updateId)}/comments`,
            body: input,
            signal: options.signal,
          },
          statusUpdateCommentSchema
        )
      },
      publish(
        organizationId: string,
        initiativeId: string,
        updateId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${one(organizationId, initiativeId)}/updates/${encodeURIComponent(updateId)}/publish`,
            signal: options.signal,
          },
          statusUpdateSchema
        )
      },
      changePreview(
        organizationId: string, initiativeId: string, options: RequestOptions = {}
      ) {
        return request(runtime, {
          method: 'GET',
          path: `${one(organizationId, initiativeId)}/updates/change-preview`,
          signal: options.signal,
        }, updateChangeFactsSchema)
      },
      draftContext(
        organizationId: string,
        initiativeId: string,
        query: GetUpdateDraftContextQuery & RequestOptions = {}
      ) {
        const { signal, since } = query
        return request(
          runtime,
          {
            method: 'GET',
            path: `${one(organizationId, initiativeId)}/updates/draft-context${qs({
              since,
            })}`,
            signal,
          },
          updateDraftContextSchema
        )
      },
    },
    resources: {
      list(
        organizationId: string,
        initiativeId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${one(organizationId, initiativeId)}/resources`,
            signal: options.signal,
          },
          resourcePinListSchema
        )
      },
    },
  }
}
