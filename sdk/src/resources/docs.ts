import {
  docsCheckUnitsInputSchema,
  docsCheckUnitsResultSchema,
  docsWriteUnitsInputSchema,
  docsWriteUnitsResultSchema,
} from '../types/docs-units.js'
import { z } from 'zod'
import {
  docsInitInputSchema,
  docsInitResultSchema,
} from '../types/docs-init.js'
import {
  docsContractsInputSchema,
  docsContractsResultSchema,
} from '../types/docs-contracts.js'
import {
  errorAnnotationInputSchema,
  errorAnnotationResultSchema,
  type ErrorAnnotationInput,
} from '../doc-generator-contracts.js'
import {
  docsCollectInputSchema,
  docsCollectResultSchema,
  type DocsCollectInput,
} from '../types/docs-collectors.js'
import {
  docsPublishInputSchema,
  docsWhySchema,
  docsChangesSchema,
  docsUndecidedSchema,
  docsProposedDecisionSchema,
  docsGapsResponseSchema,
  type DocsPublishInput,
} from '../types/docs-progressive.js'

import type { DocsSetKey } from '../docs-templates.js'
import { docsCatalogSchema, docsSetMenuSchema } from '../types/docs-catalog.js'
import {
  docsContractCoverageQuerySchema,
  docsContractCoverageSchema,
  type DocsContractCoverageQuery,
} from '../types/docs-contract-coverage.js'
import {
  docsPublicationDetailSchema,
  docsPublicationListSchema,
} from '../types/docs-publications.js'
import {
  docsEntityReferenceSchema,
  docsErrorReferenceDetailSchema,
  docsErrorReferenceListSchema,
} from '../types/docs-references.js'
import {
  docsEffectivePolicySchema,
  docsOrganizationPolicyInputSchema,
  docsPolicyRecordSchema,
  docsProjectPolicyInputSchema,
  type DocsOrganizationPolicyInput,
  type DocsProjectPolicyInput,
} from '../types/docs-policy.js'

import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import type { RequestOptions, Result } from '../types.js'
import {
  docsBulkPagesInputSchema,
  docsBulkPagesResultSchema,
  docsCoverageSchema,
  docsDeletePagesInputSchema,
  docsApplyPatchInputSchema,
  docsApplyPatchResultSchema,
  docsMergeInputSchema,
  docsMergeResultSchema,
  docsNavPageSchema,
  docsPageDetailSchema,
  docsPageReadRecordSchema,
  docsPageReadsSummarySchema,
  docsStopGeneratingInputSchema,
  docsStopGeneratingResultSchema,
  docsProjectConfigInputSchema,
  docsProjectConfigSchema,
  docsReviewDraftSchema,
  docsRevisionSchema,
  docsSearchResultListSchema,
  type DocsBulkPagesInput,
  type DocsDeletePagesInput,
  type DocsMergeInput,
  type DocsProjectConfigInput,
  type DocsPageReadOptions,
  type DocsStopGeneratingInput,
  type DocsStopGeneratingResult,
} from '../types/docs.js'

function root(organizationId: string, projectId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/projects/${encodeURIComponent(projectId)}/docs`
}

export function createDocsResource(runtime: Runtime) {
  return {
    gaps(
      organizationId: string,
      projectRef: string,
      query: { entity?: string; limit?: number; startingAfter?: string } = {},
      options: RequestOptions = {}
    ) {
      const params = new URLSearchParams()
      if (query.entity !== undefined) params.set('entity', query.entity)
      if (query.limit !== undefined) params.set('limit', String(query.limit))
      if (query.startingAfter !== undefined)
        params.set('startingAfter', query.startingAfter)
      const suffix = params.size ? `?${params}` : ''
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, projectRef)}/gaps${suffix}`,
          signal: options.signal,
        },
        docsGapsResponseSchema
      )
    },
    approve(
      organizationId: string,
      projectId: string,
      pageRef: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/pages/${encodeURIComponent(pageRef)}/approve`,
          signal: options.signal,
        },
        docsPageDetailSchema
      )
    },
    changes(
      organizationId: string,
      projectRef: string,
      query: { entity?: string; limit?: number; startingAfter?: string } = {},
      options: RequestOptions = {}
    ) {
      const params = new URLSearchParams()
      if (query.entity !== undefined) params.set('entity', query.entity)
      if (query.limit !== undefined) params.set('limit', String(query.limit))
      if (query.startingAfter !== undefined)
        params.set('startingAfter', query.startingAfter)
      const suffix = params.size ? `?${params}` : ''
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, projectRef)}/changes${suffix}`,
          signal: options.signal,
        },
        docsChangesSchema
      )
    },
    undecided(
      organizationId: string,
      projectRef: string,
      query: { limit?: number; startingAfter?: string } = {},
      options: RequestOptions = {}
    ) {
      const params = new URLSearchParams()
      if (query.limit !== undefined) params.set('limit', String(query.limit))
      if (query.startingAfter !== undefined)
        params.set('startingAfter', query.startingAfter)
      const suffix = params.size ? `?${params}` : ''
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, projectRef)}/undecided${suffix}`,
          signal: options.signal,
        },
        docsUndecidedSchema
      )
    },
    proposeDecision(
      organizationId: string,
      projectRef: string,
      itemId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectRef)}/undecided/${encodeURIComponent(itemId)}/propose`,
          signal: options.signal,
        },
        docsProposedDecisionSchema
      )
    },
    why(
      organizationId: string,
      projectRef: string,
      entity: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, projectRef)}/why?${new URLSearchParams({ entity })}`,
          signal: options.signal,
        },
        docsWhySchema
      )
    },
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
    init(
      organizationId: string,
      projectId: string,
      body: z.input<typeof docsInitInputSchema>,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/init`,
          body: docsInitInputSchema.parse(body),
          signal: options.signal,
        },
        docsInitResultSchema
      )
    },
    /** Store the contracts a discovery run found in a linked repository (D05). */
    upsertContracts(
      organizationId: string,
      projectId: string,
      body: z.input<typeof docsContractsInputSchema>,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/contracts`,
          body: docsContractsInputSchema.parse(body),
          signal: options.signal,
        },
        docsContractsResultSchema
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
    patch(
      organizationId: string,
      projectId: string,
      input: z.input<typeof docsApplyPatchInputSchema>,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/pages/patch`,
          body: docsApplyPatchInputSchema.parse(input),
          signal: options.signal,
        },
        docsApplyPatchResultSchema
      )
    },
    archivePages(
      organizationId: string,
      projectId: string,
      input: DocsBulkPagesInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/pages/archive`,
          body: docsBulkPagesInputSchema.parse(input),
          signal: options.signal,
        },
        docsBulkPagesResultSchema
      )
    },
    restorePages(
      organizationId: string,
      projectId: string,
      input: DocsBulkPagesInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/pages/restore`,
          body: docsBulkPagesInputSchema.parse(input),
          signal: options.signal,
        },
        docsBulkPagesResultSchema
      )
    },
    deletePages(
      organizationId: string,
      projectId: string,
      input: DocsDeletePagesInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/pages/delete`,
          body: docsDeletePagesInputSchema.parse(input),
          signal: options.signal,
        },
        docsBulkPagesResultSchema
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
    /** Coverage of discovered contracts by state, publication, kind and resource (D11). */
    contractCoverage(
      organizationId: string,
      projectId: string,
      query: DocsContractCoverageQuery = {},
      options: RequestOptions = {}
    ) {
      const parsed = docsContractCoverageQuerySchema.parse(query)
      const params = new URLSearchParams()
      for (const [key, value] of Object.entries(parsed))
        if (value !== undefined) params.set(key, String(value))
      const suffix = params.size ? `?${params}` : ''
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, projectId)}/coverage/contracts${suffix}`,
          signal: options.signal,
        },
        docsContractCoverageSchema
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
        docsCatalogSchema
      )
    },
    /** Documentation policy (D08): organization defaults and floors, project overrides. */
    policy: {
      retrieveOrganization(
        organizationId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `/v1/organizations/${encodeURIComponent(organizationId)}/docs/policy`,
            signal: options.signal,
          },
          docsPolicyRecordSchema
        )
      },
      updateOrganization(
        organizationId: string,
        input: DocsOrganizationPolicyInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'PUT',
            path: `/v1/organizations/${encodeURIComponent(organizationId)}/docs/policy`,
            body: docsOrganizationPolicyInputSchema.parse(input),
            signal: options.signal,
          },
          docsPolicyRecordSchema
        )
      },
      retrieve(
        organizationId: string,
        projectId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${root(organizationId, projectId)}/policy`,
            signal: options.signal,
          },
          docsPolicyRecordSchema
        )
      },
      update(
        organizationId: string,
        projectId: string,
        input: DocsProjectPolicyInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'PUT',
            path: `${root(organizationId, projectId)}/policy`,
            body: docsProjectPolicyInputSchema.parse(input),
            signal: options.signal,
          },
          docsPolicyRecordSchema
        )
      },
      /** The policy in force for a project, with the source of each field. */
      effective(
        organizationId: string,
        projectId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${root(organizationId, projectId)}/policy/effective`,
            signal: options.signal,
          },
          docsEffectivePolicySchema
        )
      },
    },
    /** Publications: the typed books of pages in a project (D02). */
    publications: {
      list(
        organizationId: string,
        projectId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${root(organizationId, projectId)}/publications`,
            signal: options.signal,
          },
          docsPublicationListSchema
        )
      },
      /** One publication by id or slug, with its page tree. */
      retrieve(
        organizationId: string,
        projectId: string,
        publicationRef: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${root(organizationId, projectId)}/publications/${encodeURIComponent(publicationRef)}`,
            signal: options.signal,
          },
          docsPublicationDetailSchema
        )
      },
    },
    /** One contract by entity key, with its bound page (Phase 13). */
    entities: {
      retrieve(
        organizationId: string,
        projectId: string,
        entityKey: string,
        options: RequestOptions = {}
      ) {
        const params = new URLSearchParams({ key: entityKey })
        return request(
          runtime,
          {
            method: 'GET',
            path: `${root(organizationId, projectId)}/entities/by-key?${params.toString()}`,
            signal: options.signal,
          },
          docsEntityReferenceSchema
        )
      },
    },
    /** The error reference of a project: every code, or one by code (D11). */
    errors: {
      list(
        organizationId: string,
        projectId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${root(organizationId, projectId)}/errors`,
            signal: options.signal,
          },
          docsErrorReferenceListSchema
        )
      },
      retrieve(
        organizationId: string,
        projectId: string,
        code: string,
        options: RequestOptions = {}
      ) {
        const params = new URLSearchParams({ code })
        return request(
          runtime,
          {
            method: 'GET',
            path: `${root(organizationId, projectId)}/errors/by-code?${params.toString()}`,
            signal: options.signal,
          },
          docsErrorReferenceDetailSchema
        )
      },
    },
    setMenu(
      organizationId: string,
      projectId: string,
      setKey: DocsSetKey,
      query: { product?: string } = {},
      options: RequestOptions = {}
    ) {
      const suffix = query.product
        ? `?${new URLSearchParams({ product: query.product })}`
        : ''
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, projectId)}/catalog/sets/${encodeURIComponent(setKey)}${suffix}`,
          signal: options.signal,
        },
        docsSetMenuSchema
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
      options: RequestOptions & DocsPageReadOptions = {}
    ) {
      const params = new URLSearchParams({ key })
      if (options.includePending !== undefined)
        params.set('includePending', String(options.includePending))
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
      options: RequestOptions & DocsPageReadOptions = {}
    ) {
      const query =
        options.includePending === undefined
          ? ''
          : `?includePending=${options.includePending}`
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, projectId)}/pages/${encodeURIComponent(pageRef)}${query}`,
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
    recordPageRead(
      organizationId: string,
      projectId: string,
      pageRef: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/pages/${encodeURIComponent(pageRef)}/reads`,
          signal: options.signal,
        },
        docsPageReadRecordSchema
      )
    },
    pageReads(
      organizationId: string,
      projectId: string,
      query: { days?: number; pageRef?: string } = {},
      options: RequestOptions = {}
    ) {
      const params = new URLSearchParams()
      if (query.days !== undefined) params.set('days', String(query.days))
      if (query.pageRef !== undefined) params.set('pageRef', query.pageRef)
      const suffix = params.size ? `?${params.toString()}` : ''
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, projectId)}/page-reads${suffix}`,
          signal: options.signal,
        },
        docsPageReadsSummarySchema
      )
    },
    stopGenerating(
      organizationId: string,
      projectId: string,
      input: DocsStopGeneratingInput,
      options: RequestOptions = {}
    ): Promise<Result<DocsStopGeneratingResult>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/page-reads/stop-generating`,
          body: docsStopGeneratingInputSchema.parse(input),
          signal: options.signal,
        },
        docsStopGeneratingResultSchema
      )
    },
  }
}
