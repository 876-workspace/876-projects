import { z } from 'zod'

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
