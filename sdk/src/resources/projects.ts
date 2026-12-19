import { projectsFetch } from '../request-timeout.js'
import { promotionLinkSchema, promotionPreviewSchema, promotionReceiptSchema, type PromotionPlanInput } from '../types/milestone-promotion.js'
import { request } from '../request.js'
import { credentialHeaders } from '../credential-headers.js'
import {
  projectIdentityBackfillResultSchema,
  projectLogoContentTypeSchema,
  projectLogoPath,
  type ProjectIdentityBackfillInput,
} from '../project-identity.js'
import {
  projectProgressDrilldownSchema,
  projectProgressHistorySchema,
  projectProgressSchema,
  type ProgressDimension,
} from '../project-progress.js'
import {
  projectRunsRollupSchema,
  projectVerificationRollupSchema,
  type ProjectRunsRollupQuery,
} from '../project-execution.js'
import {
  docsPageProvenanceSchema,
  projectActivityUnionSchema,
  projectDocsReadinessSchema,
  projectPortfolioSchema,
  type ProjectActivityUnionQuery,
  type ProjectPortfolioQuery,
} from '../project-reads.js'
import type { Runtime } from '../runtime.js'
import {
  deletedSchema,
  projectListSchema,
  projectMemberListSchema,
  projectLabelListSchema,
  projectMemberSchema,
  projectOverviewSchema,
  projectSchema,
  projectTemplateSchema,
  type ActorRequestOptions,
  type AddProjectMemberInput,
  type CloneProjectInput,
  type ClientError,
  type CreateProjectInput,
  type ListProjectsQuery,
  type RequestOptions,
  type Result,
  type SetProjectLabelsInput,
  type SaveAsTemplateInput,
  type UpdateProjectInput,
} from '../types.js'

type CreateProjectRequestOptions = ActorRequestOptions & {
  actorMembershipId?: string
}

function createProjectHeaders(
  options: CreateProjectRequestOptions
): Record<string, string> | undefined {
  const headers: Record<string, string> = {}
  if (options.actorUserId) headers['x-actor-user-id'] = options.actorUserId
  if (options.actorMembershipId)
    headers['x-actor-membership-id'] = options.actorMembershipId
  return Object.keys(headers).length > 0 ? headers : undefined
}

function root(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/projects`
}

function toQueryString(params?: ListProjectsQuery): string {
  if (!params) return ''
  const search = new URLSearchParams()
  if (params.status) search.set('status', params.status)
  if (params.visibility) search.set('visibility', params.visibility)
  if (params.lead) search.set('lead', params.lead)
  if (params.q) search.set('q', params.q)
  if (typeof params.includeArchived === 'boolean') {
    search.set('include_archived', String(params.includeArchived))
  }
  if (typeof params.limit === 'number') {
    search.set('limit', String(params.limit))
  }
  if (params.startingAfter) search.set('starting_after', params.startingAfter)
  if (params.endingBefore) search.set('ending_before', params.endingBefore)
  const qs = search.toString()
  return qs ? `?${qs}` : ''
}

export function createProjectsResource(runtime: Runtime) {
  const promotions = (organizationId: string) => `/v1/organizations/${encodeURIComponent(organizationId)}/milestone-promotions`
  return {
    previewMilestonePromotion(organizationId: string, goalId: string) {
      return request(runtime, { method: 'GET', path: `${promotions(organizationId)}/${encodeURIComponent(goalId)}` }, promotionPreviewSchema)
    },
    getMilestonePromotion(organizationId: string, goalId: string) {
      return request(runtime, { method: 'GET', path: `${promotions(organizationId)}/${encodeURIComponent(goalId)}/receipt` }, promotionLinkSchema)
    },
    getMilestoneOrigin(organizationId: string, projectId: string) {
      return request(runtime, { method: 'GET', path: `${promotions(organizationId)}/origin/${encodeURIComponent(projectId)}` }, promotionLinkSchema)
    },
    promoteMilestone(organizationId: string, goalId: string, input: PromotionPlanInput) {
      return request(runtime, { method: 'POST', path: `${promotions(organizationId)}/${encodeURIComponent(goalId)}`, body: input }, promotionReceiptSchema)
    },
    retryMilestonePromotion(organizationId: string, goalId: string) {
      return request(runtime, { method: 'PATCH', path: `${promotions(organizationId)}/${encodeURIComponent(goalId)}` }, promotionReceiptSchema)
    },
    backfillIdentities(
      organizationId: string,
      input: ProjectIdentityBackfillInput = {},
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/identity-backfill`,
          body: input,
          signal: options.signal,
        },
        projectIdentityBackfillResultSchema
      )
    },
    list(
      organizationId: string,
      query: ListProjectsQuery & RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}${toQueryString(query)}`,
          signal: query.signal,
        },
        projectListSchema
      )
    },
    create(
      organizationId: string,
      input: CreateProjectInput,
      options: CreateProjectRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: root(organizationId),
          body: input,
          signal: options.signal,
          headers: createProjectHeaders(options),
        },
        projectSchema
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
          path: `${root(organizationId)}/${encodeURIComponent(projectId)}`,
          signal: options.signal,
        },
        projectSchema
      )
    },
    async readLogo(
      organizationId: string,
      projectId: string,
      fileId: string,
      options: RequestOptions = {}
    ): Promise<Result<{ bytes: Uint8Array; contentType: string }>> {
      const credential = await credentialHeaders(runtime)
      if (!credential || credential.error)
        return {
          data: null,
          error: {
            code: 'projects/not-configured',
            message: 'The Projects client is not configured.',
          },
        }
      const response = await projectsFetch(runtime.fetch)(
        `${runtime.baseUrl}/v1/organizations/${encodeURIComponent(organizationId)}${projectLogoPath(projectId, fileId)}`,
        {
          headers: {
            ...credential.data,
            ...(runtime.requestId ? { 'x-request-id': runtime.requestId } : {}),
          },
          signal: options.signal,
          cache: 'no-store',
        }
      )
      const contentType = projectLogoContentTypeSchema.safeParse(
        response.headers.get('content-type')
      )
      if (response.ok && contentType.success)
        return {
          data: {
            bytes: new Uint8Array(await response.arrayBuffer()),
            contentType: contentType.data,
          },
          error: null,
        }
      const payload = (await response.json().catch(() => null)) as {
        error?: ClientError
      } | null
      return {
        data: null,
        error: payload?.error ?? {
          code: 'projects/invalid-response',
          message: 'The Projects service did not return a project logo.',
        },
      }
    },
    update(
      organizationId: string,
      projectId: string,
      input: UpdateProjectInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${root(organizationId)}/${encodeURIComponent(projectId)}`,
          body: input,
          signal: options.signal,
        },
        projectSchema
      )
    },
    delete(
      organizationId: string,
      projectId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: `${root(organizationId)}/${encodeURIComponent(projectId)}`,
          signal: options.signal,
        },
        deletedSchema
      )
    },
    clone(
      organizationId: string,
      projectId: string,
      input: CloneProjectInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/${encodeURIComponent(projectId)}/clone`,
          body: input,
          signal: options.signal,
        },
        projectSchema
      )
    },
    saveAsTemplate(
      organizationId: string,
      projectId: string,
      input: SaveAsTemplateInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/${encodeURIComponent(projectId)}/save-as-template`,
          body: input,
          signal: options.signal,
        },
        projectTemplateSchema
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
          path: `${root(organizationId)}/${encodeURIComponent(projectId)}/overview`,
          signal: options.signal,
        },
        projectOverviewSchema
      )
    },
    portfolio(
      organizationId: string,
      query: ProjectPortfolioQuery & RequestOptions = {}
    ) {
      const search = new URLSearchParams()
      if (query.filters) search.set('filters', JSON.stringify(query.filters))
      if (query.cursor) search.set('cursor', query.cursor)
      const qs = search.toString()
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/portfolio${qs ? `?${qs}` : ''}`,
          signal: query.signal,
        },
        projectPortfolioSchema
      )
    },
    activityUnion(
      organizationId: string,
      projectId: string,
      query: ProjectActivityUnionQuery & RequestOptions = {}
    ) {
      const search = new URLSearchParams()
      if (typeof query.limit === 'number')
        search.set('limit', String(query.limit))
      if (query.cursor) search.set('cursor', query.cursor)
      const qs = search.toString()
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/${encodeURIComponent(projectId)}/activity-union${qs ? `?${qs}` : ''}`,
          signal: query.signal,
        },
        projectActivityUnionSchema
      )
    },
    docsReadiness(
      organizationId: string,
      projectId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/${encodeURIComponent(projectId)}/docs-readiness`,
          signal: options.signal,
        },
        projectDocsReadinessSchema
      )
    },
    docsPageProvenance(
      organizationId: string,
      projectId: string,
      pageId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/${encodeURIComponent(projectId)}/docs-provenance/${encodeURIComponent(pageId)}`,
          signal: options.signal,
        },
        docsPageProvenanceSchema
      )
    },
    runs(
      organizationId: string,
      projectId: string,
      query: ProjectRunsRollupQuery & RequestOptions = {}
    ) {
      const search = new URLSearchParams()
      if (query.team) search.set('team', query.team)
      if (query.issue) search.set('issue', query.issue)
      if (query.agent) search.set('agent', query.agent)
      const qs = search.toString()
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/${encodeURIComponent(projectId)}/runs${qs ? `?${qs}` : ''}`,
          signal: query.signal,
        },
        projectRunsRollupSchema
      )
    },
    verification(
      organizationId: string,
      projectId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/${encodeURIComponent(projectId)}/verification`,
          signal: options.signal,
        },
        projectVerificationRollupSchema
      )
    },
    progress: {
      get(
        organizationId: string,
        projectId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${root(organizationId)}/${encodeURIComponent(projectId)}/progress`,
            signal: options.signal,
          },
          projectProgressSchema
        )
      },
      drilldown(
        organizationId: string,
        projectId: string,
        dimension: ProgressDimension,
        query: { bucket?: string; limit?: number } & RequestOptions = {}
      ) {
        const search = new URLSearchParams()
        if (query.bucket) search.set('bucket', query.bucket)
        if (typeof query.limit === 'number')
          search.set('limit', String(query.limit))
        const qs = search.toString()
        return request(
          runtime,
          {
            method: 'GET',
            path: `${root(organizationId)}/${encodeURIComponent(projectId)}/progress/${dimension}${qs ? `?${qs}` : ''}`,
            signal: query.signal,
          },
          projectProgressDrilldownSchema
        )
      },
      history(
        organizationId: string,
        projectId: string,
        query: { days?: number } & RequestOptions = {}
      ) {
        const qs = typeof query.days === 'number' ? `?days=${query.days}` : ''
        return request(
          runtime,
          {
            method: 'GET',
            path: `${root(organizationId)}/${encodeURIComponent(projectId)}/progress/history${qs}`,
            signal: query.signal,
          },
          projectProgressHistorySchema
        )
      },
    },
    labels: {
      list(
        organizationId: string,
        projectId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${root(organizationId)}/${encodeURIComponent(projectId)}/labels`,
            signal: options.signal,
          },
          projectLabelListSchema
        )
      },
      set(
        organizationId: string,
        projectId: string,
        input: SetProjectLabelsInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'PUT',
            path: `${root(organizationId)}/${encodeURIComponent(projectId)}/labels`,
            body: input,
            signal: options.signal,
          },
          projectLabelListSchema
        )
      },
    },
    members: {
      list(
        organizationId: string,
        projectId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${root(organizationId)}/${encodeURIComponent(projectId)}/members`,
            signal: options.signal,
          },
          projectMemberListSchema
        )
      },
      create(
        organizationId: string,
        projectId: string,
        input: AddProjectMemberInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${root(organizationId)}/${encodeURIComponent(projectId)}/members`,
            body: input,
            signal: options.signal,
          },
          projectMemberSchema
        )
      },
      delete(
        organizationId: string,
        projectId: string,
        userId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'DELETE',
            path: `${root(organizationId)}/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}`,
            signal: options.signal,
          },
          deletedSchema
        )
      },
    },
  }
}
