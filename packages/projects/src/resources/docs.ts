import {
  docsCheckUnitsInputSchema,
  docsCheckUnitsResultSchema,
  docsWriteUnitsInputSchema,
  docsWriteUnitsResultSchema,
} from '../types/docs-units'
import { z } from 'zod'
import {
  errorAnnotationInputSchema,
  errorAnnotationResultSchema,
  type ErrorAnnotationInput,
} from '../doc-generator-contracts'
import {
  docsAreaPrepareInputSchema,
  docsAreaPrepareResultSchema,
  docsAreaBatchInputSchema,
  docsAreaBatchResultSchema,
} from '../types/docs-area'
import {
  docsCollectInputSchema,
  docsCollectResultSchema,
  type DocsCollectInput,
} from '../types/docs-collectors'
import {
  docsAreaInputSchema,
  docsAreaContextSchema,
  type DocsAreaInput,
} from '../types/docs-area'
import {
  docsPublishInputSchema,
  type DocsPublishInput,
} from '../types/docs-progressive'
import { docsPendingObservationSchema } from '../types/docs-progressive'

import { request } from '../request'
import type { Runtime } from '../runtime'
import type { RequestOptions } from '../types'
import {
  docsApplyInputSchema,
  docsApplyResultSchema,
  docsContextInputSchema,
  docsContextResultSchema,
  docsCoverageSchema,
  docsMergeInputSchema,
  docsMergeResultSchema,
  docsNavPageSchema,
  docsPageDetailSchema,
  docsProjectConfigInputSchema,
  docsProjectConfigSchema,
  docsReviewDraftSchema,
  docsRevisionSchema,
  docsSearchResultListSchema,
  type DocsApplyInput,
  type DocsContextInput,
  type DocsMergeInput,
  type DocsProjectConfigInput,
} from '../types/docs'

function root(organizationId: string, projectId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/projects/${encodeURIComponent(projectId)}/docs`
}

export function createDocsResource(runtime: Runtime) {
  return {
    writeUnits(
      organizationId: string,
      projectId: string,
      body: z.input<typeof docsWriteUnitsInputSchema>,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/units`,
          body: docsWriteUnitsInputSchema.parse(body),
          signal: options.signal,
        },
        docsWriteUnitsResultSchema
      )
    },
    checkUnits(
      organizationId: string,
      projectId: string,
      body: z.input<typeof docsCheckUnitsInputSchema>,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/check`,
          body: docsCheckUnitsInputSchema.parse(body),
          signal: options.signal,
        },
        docsCheckUnitsResultSchema
      )
    },
    areaPrepare(
      organizationId: string,
      projectId: string,
      input: z.input<typeof docsAreaPrepareInputSchema>,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/area/prepare`,
          body: docsAreaPrepareInputSchema.parse(input),
          signal: options.signal,
        },
        docsAreaPrepareResultSchema
      )
    },
    areaPublish(
      organizationId: string,
      projectId: string,
      input: z.input<typeof docsAreaBatchInputSchema>,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/area/publish`,
          body: docsAreaBatchInputSchema.parse(input),
          signal: options.signal,
        },
        docsAreaBatchResultSchema
      )
    },
    pendingObservation(
      organizationId: string,
      projectId: string,
      runId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, projectId)}/runs/${encodeURIComponent(runId)}/observation`,
          signal: options.signal,
        },
        docsPendingObservationSchema
      )
    },
    collect(
      organizationId: string,
      projectId: string,
      input: DocsCollectInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/references/collect`,
          body: docsCollectInputSchema.parse(input),
          signal: options.signal,
        },
        docsCollectResultSchema
      )
    },
    annotateError(
      organizationId: string,
      projectId: string,
      code: string,
      annotation: ErrorAnnotationInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PUT',
          path: `${root(organizationId, projectId)}/errors/${encodeURIComponent(code)}`,
          body: errorAnnotationInputSchema.parse(annotation),
          signal: options.signal,
        },
        errorAnnotationResultSchema
      )
    },
    areaContext(
      organizationId: string,
      projectId: string,
      input: DocsAreaInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/area-context`,
          body: docsAreaInputSchema.parse(input),
          signal: options.signal,
        },
        docsAreaContextSchema
      )
    },
    publish(
      organizationId: string,
      projectId: string,
      revisionId: string,
      input: DocsPublishInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/revisions/${encodeURIComponent(revisionId)}/publish`,
          body: docsPublishInputSchema.parse(input),
          signal: options.signal,
        },
        docsRevisionSchema
      )
    },
    projectConfig(
      organizationId: string,
      projectId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, projectId)}/project-config`,
          signal: options.signal,
        },
        docsProjectConfigSchema
      )
    },
    updateProjectConfig(
      organizationId: string,
      projectId: string,
      input: DocsProjectConfigInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PUT',
          path: `${root(organizationId, projectId)}/project-config`,
          body: docsProjectConfigInputSchema.parse(input),
          signal: options.signal,
        },
        docsProjectConfigSchema
      )
    },
    context(
      organizationId: string,
      projectId: string,
      input: DocsContextInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/context`,
          body: docsContextInputSchema.parse(input),
          signal: options.signal,
        },
        docsContextResultSchema
      )
    },
    apply(
      organizationId: string,
      projectId: string,
      input: DocsApplyInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/apply`,
          body: docsApplyInputSchema.parse(input),
          signal: options.signal,
        },
        docsApplyResultSchema
      )
    },
    coverage(
      organizationId: string,
      projectId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, projectId)}/coverage`,
          signal: options.signal,
        },
        docsCoverageSchema
      )
    },
    pages(
      organizationId: string,
      projectId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, projectId)}/pages`,
          signal: options.signal,
        },
        z.array(docsNavPageSchema)
      )
    },
    pageByKey(
      organizationId: string,
      projectId: string,
      key: string,
      options: RequestOptions = {}
    ) {
      const params = new URLSearchParams({ key })
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, projectId)}/pages/by-key?${params.toString()}`,
          signal: options.signal,
        },
        docsPageDetailSchema
      )
    },
    page(
      organizationId: string,
      projectId: string,
      pageRef: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, projectId)}/pages/${encodeURIComponent(pageRef)}`,
          signal: options.signal,
        },
        docsPageDetailSchema
      )
    },
    revisions(
      organizationId: string,
      projectId: string,
      pageRef: string,
      query: { limit?: number } = {},
      options: RequestOptions = {}
    ) {
      const params = new URLSearchParams()
      if (query.limit !== undefined) params.set('limit', String(query.limit))
      const suffix = params.size ? `?${params.toString()}` : ''
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, projectId)}/pages/${encodeURIComponent(pageRef)}/revisions${suffix}`,
          signal: options.signal,
        },
        z.array(docsRevisionSchema)
      )
    },
    reviewDraft(
      organizationId: string,
      projectId: string,
      pageRef: string,
      runId: string,
      options: RequestOptions = {}
    ) {
      const params = new URLSearchParams({ runId })
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, projectId)}/pages/${encodeURIComponent(pageRef)}/review?${params.toString()}`,
          signal: options.signal,
        },
        docsReviewDraftSchema
      )
    },
    search(
      organizationId: string,
      projectId: string,
      q: string,
      options: RequestOptions = {}
    ) {
      const params = new URLSearchParams({ q })
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, projectId)}/search?${params.toString()}`,
          signal: options.signal,
        },
        docsSearchResultListSchema
      )
    },
    merge(
      organizationId: string,
      projectId: string,
      input: DocsMergeInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/merge-reconcile`,
          body: docsMergeInputSchema.parse(input),
          signal: options.signal,
        },
        docsMergeResultSchema
      )
    },
  }
}
