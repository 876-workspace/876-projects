import { z } from 'zod'
import {
  projectSourceObservationSchema,
  projectSourceSchema,
  type ProjectSourceObservation,
} from '../types/docs-progressive.js'
import { projectSourceDetectionListSchema } from '../types/project-source-detection.js'

import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  softwareEntityDetailSchema,
  softwareEntityInputSchema,
  softwareEntityListSchema,
  softwareEntitySchema,
  softwareRelationInputSchema,
  softwareBindingInputSchema,
  softwareWorkLinkInputSchema,
  softwareReconcileInputSchema,
  softwareReconcileResultSchema,
  softwareChangeTourSchema,
  softwareOverviewSchema,
  softwareReviewInputSchema,
  softwareBindingReviewInputSchema,
  softwareSeedInputSchema,
  softwareSeedResultSchema,
  systemMapSchema,
  type SoftwareEntityInput,
  type SoftwareRelationInput,
  type SoftwareBindingInput,
  type SoftwareWorkLinkInput,
  type SoftwareReconcileInput,
  type SoftwareReviewInput,
  type SoftwareBindingReviewInput,
  type SoftwareSeedInput,
} from '../types/software.js'
import {
  softwareCatalogTreeSchema,
  softwareModuleBookSchema,
} from '../types/software-book.js'
import { appliedDecisionSchema, type RequestOptions } from '../types.js'

function root(organizationId: string, projectId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/projects/${encodeURIComponent(projectId)}/software-entities`
}

const relationSchema = z.object({
  id: z.string(),
  fromEntityId: z.string(),
  toEntityId: z.string(),
  type: z.string(),
  createdAt: z.number(),
})
const bindingLinkSchema = z.object({
  id: z.string(),
  bindingId: z.string(),
  ownerId: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
const workLinkSchema = z.object({
  id: z.string(),
  entityId: z.string(),
  subjectId: z.string(),
  createdAt: z.number(),
})

export function createSoftwareResource(runtime: Runtime) {
  return {
    sources(
      organizationId: string,
      projectId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, projectId)}/sources`,
          signal: options.signal,
        },
        projectSourceDetectionListSchema
      )
    },
    observeSource(
      organizationId: string,
      projectId: string,
      input: ProjectSourceObservation,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/sources/observe`,
          body: projectSourceObservationSchema.parse(input),
          signal: options.signal,
        },
        projectSourceSchema
      )
    },
    list(
      organizationId: string,
      projectId: string,
      query: {
        q?: string
        kind?: string
        reviewState?: 'proposed' | 'accepted'
        parent?: string
        path?: string
        limit?: number
        startingAfter?: string
      } = {},
      options: RequestOptions = {}
    ) {
      const params = new URLSearchParams()
      if (query.q) params.set('q', query.q)
      if (query.kind) params.set('kind', query.kind)
      if (query.reviewState) params.set('review_state', query.reviewState)
      if (query.parent) params.set('parent', query.parent)
      if (query.path) params.set('path', query.path)
      if (query.limit) params.set('limit', String(query.limit))
      if (query.startingAfter) params.set('starting_after', query.startingAfter)
      const suffix = params.size ? `?${params.toString()}` : ''
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, projectId)}${suffix}`,
          signal: options.signal,
        },
        softwareEntityListSchema
      )
    },
    retrieve(
      organizationId: string,
      projectId: string,
      entityRef: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, projectId)}/${encodeURIComponent(entityRef)}`,
          signal: options.signal,
        },
        softwareEntitySchema
      )
    },
    detail(
      organizationId: string,
      projectId: string,
      entityRef: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, projectId)}/${encodeURIComponent(entityRef)}/detail`,
          signal: options.signal,
        },
        softwareEntityDetailSchema
      )
    },
    entityDecisions(
      organizationId: string,
      entityIdOrProjectId: string,
      entityIdOrOptions?: string | RequestOptions,
      options: RequestOptions = {}
    ) {
      let projectId: string | undefined
      let entityId: string
      let requestOptions: RequestOptions = options

      if (typeof entityIdOrOptions === 'string') {
        projectId = entityIdOrProjectId
        entityId = entityIdOrOptions
      } else {
        entityId = entityIdOrProjectId
        if (entityIdOrOptions && typeof entityIdOrOptions === 'object') {
          requestOptions = entityIdOrOptions
        }
      }

      const path = projectId
        ? `${root(organizationId, projectId)}/${encodeURIComponent(entityId)}/decisions`
        : `/v1/organizations/${encodeURIComponent(organizationId)}/software/entities/${encodeURIComponent(entityId)}/decisions`

      return request(
        runtime,
        {
          method: 'GET',
          path,
          signal: requestOptions.signal,
        },
        z.array(appliedDecisionSchema)
      )
    },
    upsert(
      organizationId: string,
      projectId: string,
      input: SoftwareEntityInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: root(organizationId, projectId),
          body: softwareEntityInputSchema.parse(input),
          signal: options.signal,
        },
        softwareEntitySchema
      )
    },
    seed(
      organizationId: string,
      projectId: string,
      input: SoftwareSeedInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/seed`,
          body: softwareSeedInputSchema.parse(input),
          signal: options.signal,
        },
        softwareSeedResultSchema
      )
    },
    systemMap(organizationId: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `/v1/organizations/${encodeURIComponent(organizationId)}/docs/system-map`,
          signal: options.signal,
        },
        systemMapSchema
      )
    },
    relate(
      organizationId: string,
      projectId: string,
      entityId: string,
      input: SoftwareRelationInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/${encodeURIComponent(entityId)}/relations`,
          body: softwareRelationInputSchema.parse(input),
          signal: options.signal,
        },
        relationSchema
      )
    },
    removeRelation(
      organizationId: string,
      projectId: string,
      entityId: string,
      relationId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: `${root(organizationId, projectId)}/${encodeURIComponent(entityId)}/relations/${encodeURIComponent(relationId)}`,
          signal: options.signal,
        },
        z.object({ id: z.string() })
      )
    },
    bind(
      organizationId: string,
      projectId: string,
      entityId: string,
      input: SoftwareBindingInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/${encodeURIComponent(entityId)}/bindings`,
          body: softwareBindingInputSchema.parse(input),
          signal: options.signal,
        },
        bindingLinkSchema
      )
    },
    link(
      organizationId: string,
      projectId: string,
      entityId: string,
      input: SoftwareWorkLinkInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/${encodeURIComponent(entityId)}/links`,
          body: softwareWorkLinkInputSchema.parse(input),
          signal: options.signal,
        },
        workLinkSchema
      )
    },
    reconcile(
      organizationId: string,
      projectId: string,
      input: SoftwareReconcileInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/reconcile`,
          body: softwareReconcileInputSchema.parse(input),
          signal: options.signal,
        },
        softwareReconcileResultSchema
      )
    },
    changeTour(
      organizationId: string,
      projectId: string,
      issueRef: string,
      runId?: string,
      options: RequestOptions = {}
    ) {
      const query = new URLSearchParams({ issue: issueRef })
      if (runId) query.set('run', runId)
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, projectId)}/change-tour?${query.toString()}`,
          signal: options.signal,
        },
        softwareChangeTourSchema
      )
    },
    overview(
      organizationId: string,
      projectId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, projectId)}/overview`,
          signal: options.signal,
        },
        softwareOverviewSchema
      )
    },
    catalog(
      organizationId: string,
      projectId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, projectId)}/catalog`,
          signal: options.signal,
        },
        softwareCatalogTreeSchema
      )
    },
    book(
      organizationId: string,
      projectId: string,
      entityRef: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, projectId)}/${encodeURIComponent(entityRef)}/book`,
          signal: options.signal,
        },
        softwareModuleBookSchema
      )
    },
    review(
      organizationId: string,
      projectId: string,
      entityRef: string,
      input: SoftwareReviewInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/${encodeURIComponent(entityRef)}/review`,
          body: softwareReviewInputSchema.parse(input),
          signal: options.signal,
        },
        softwareEntitySchema
      )
    },
    reviewBinding(
      organizationId: string,
      projectId: string,
      entityRef: string,
      linkId: string,
      input: SoftwareBindingReviewInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/${encodeURIComponent(entityRef)}/bindings/${encodeURIComponent(linkId)}/review`,
          body: softwareBindingReviewInputSchema.parse(input),
          signal: options.signal,
        },
        z.object({
          id: z.string(),
          freshness: z.string(),
          verifiedAt: z.number().nullable(),
          verifiedByKind: z.string().nullable(),
        })
      )
    },
  }
}
