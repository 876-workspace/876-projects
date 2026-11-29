import { z } from 'zod'
import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  changeEntryListSchema,
  changeEntrySchema,
  currentDeploymentsSchema,
  deletedSchema,
  deploymentSchema,
  coordinatedGoalSchema,
  releaseCompareSchema,
  releaseDetailSchema,
  releaseImpactSchema,
  releaseListSchema,
  releaseNotesContextSchema,
  releaseWithNotesWarningsSchema,
  shippedReportSchema,
  releaseSchema,
  releaseStatusSchema,
  releaseUnitSchema,
  releaseUnitListSchema,
  releaseUnitStatusSchema,
  rollbackResultSchema,
  whatsNewResponseSchema,
  type ChangeEntry,
  type CoordinatedGoal,
  type CreateChangeEntryInput,
  type CreateReleaseUnitInput,
  type CurrentDeployments,
  type CurrentDeploymentsQuery,
  type Deployment,
  type ListReleasesQuery,
  type PrepareReleaseInput,
  type RecordDeploymentInput,
  type Release,
  type ReleaseCompare,
  type ReleaseDetail,
  type ReleaseImpact,
  type ReleaseList,
  type ReleaseNoteView,
  type ReleaseNotesContext,
  type ReleaseStatus,
  type ReleaseUnit,
  type ReleaseUnitList,
  type ReleaseUnitStatus,
  type ReleaseWithNotesWarnings,
  type RequestOptions,
  type RollbackInput,
  type RollbackResult,
  type ShippedReport,
  type ShippedReportQuery,
  type UpdateDeploymentInput,
  type UpdateReleaseInput,
  type UpdateReleaseNotesInput,
  type UpdateReleaseUnitInput,
  type WhatsNewQuery,
  type WhatsNewResponse,
} from '../types.js'

export {
  changeEntrySchema,
  currentDeploymentsSchema,
  deploymentSchema,
  releaseDetailSchema,
  releaseListSchema,
  releaseSchema,
  releaseStatusSchema,
  releaseUnitSchema,
  releaseUnitStatusSchema,
  rollbackResultSchema,
  whatsNewResponseSchema,
  type ChangeEntry,
  type CreateChangeEntryInput,
  type CreateReleaseUnitInput,
  type CurrentDeployments,
  type CurrentDeploymentsQuery,
  type Deployment,
  type ListReleasesQuery,
  type PrepareReleaseInput,
  type RecordDeploymentInput,
  type Release,
  type ReleaseDetail,
  type ReleaseList,
  type ReleaseStatus,
  type ReleaseUnit,
  type ReleaseUnitList,
  type ReleaseUnitStatus,
  type RollbackInput,
  type RollbackResult,
  type UpdateDeploymentInput,
  type UpdateReleaseInput,
  type UpdateReleaseUnitInput,
  type WhatsNewQuery,
  type WhatsNewResponse,
}

function project(organizationId: string, projectId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/projects/${encodeURIComponent(projectId)}`
}

function root(organizationId: string, projectId: string) {
  return `${project(organizationId, projectId)}/releases`
}

function one(organizationId: string, projectId: string, releaseId: string) {
  return `${root(organizationId, projectId)}/${encodeURIComponent(releaseId)}`
}

function unitPath(organizationId: string, projectId: string, unitId: string) {
  return `${project(organizationId, projectId)}/release-units/${encodeURIComponent(unitId)}`
}

function toQueryString(params?: ListReleasesQuery): string {
  if (!params) return ''
  const search = new URLSearchParams()
  if (params.status) search.set('status', params.status)
  if (params.unit) search.set('unit', params.unit)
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
    /** Proposes the next version from the unit's pending change entries and creates the draft. */
    prepare(
      organizationId: string,
      projectId: string,
      unitId: string,
      input: PrepareReleaseInput = {},
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${unitPath(organizationId, projectId, unitId)}/releases/prepare`,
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
        releaseDetailSchema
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
      expectedRevision: number,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: one(organizationId, projectId, releaseId),
          body: { expectedRevision },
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
          changeEntries: z.array(changeEntrySchema),
          deploymentRecords: z.array(deploymentSchema),
          issues: z.array(z.record(z.string(), z.unknown())),
          regressions: z.array(z.record(z.string(), z.unknown())).default([]),
          pullRequests: z.array(z.record(z.string(), z.unknown())),
          deployments: z.array(z.record(z.string(), z.unknown())),
        })
      )
    },
    notesContext(
      organizationId: string,
      projectId: string,
      releaseId: string,
      query: { views?: ReleaseNoteView[]; groupBy?: 'capability' | 'flat' } & RequestOptions = {}
    ) {
      const qs = new URLSearchParams()
      if (query.views && query.views.length > 0)
        qs.set('views', query.views.join(','))
      if (query.groupBy) qs.set('groupBy', query.groupBy)
      const suffix = qs.toString() ? `?${qs.toString()}` : ''
      return request(
        runtime,
        {
          method: 'GET',
          path: `${one(organizationId, projectId, releaseId)}/notes-context${suffix}`,
          signal: query.signal,
        },
        releaseNotesContextSchema
      )
    },
    updateNotes(
      organizationId: string,
      projectId: string,
      releaseId: string,
      input: UpdateReleaseNotesInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${one(organizationId, projectId, releaseId)}/notes`,
          body: input,
          signal: options.signal,
        },
        releaseWithNotesWarningsSchema
      )
    },
    approveNotes(
      organizationId: string,
      projectId: string,
      releaseId: string,
      view: ReleaseNoteView,
      input: { expectedRevision?: number } = {},
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${one(organizationId, projectId, releaseId)}/notes/${encodeURIComponent(view)}/approve`,
          body: input,
          signal: options.signal,
        },
        releaseSchema
      )
    },
    /** Released Releases of a unit with approved public notes and succeeded production deploy, newest first. */
    whatsNew(
      organizationId: string,
      projectId: string,
      unit: string,
      query: WhatsNewQuery & RequestOptions = {}
    ) {
      const qs =
        query.limit === undefined
          ? ''
          : `?limit=${encodeURIComponent(String(query.limit))}`
      return request(
        runtime,
        {
          method: 'GET',
          path: `${unitPath(organizationId, projectId, unit)}/whats-new${qs}`,
          signal: query.signal,
        },
        whatsNewResponseSchema
      )
    },
  }
}

export function createReleaseUnitsResource(runtime: Runtime) {
  return {
    list(
      organizationId: string,
      projectId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${project(organizationId, projectId)}/release-units`,
          signal: options.signal,
        },
        releaseUnitListSchema
      )
    },
    create(
      organizationId: string,
      projectId: string,
      input: CreateReleaseUnitInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${project(organizationId, projectId)}/release-units`,
          body: input,
          signal: options.signal,
        },
        releaseUnitSchema
      )
    },
    retrieve(
      organizationId: string,
      projectId: string,
      unitId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: unitPath(organizationId, projectId, unitId),
          signal: options.signal,
        },
        releaseUnitSchema
      )
    },
    update(
      organizationId: string,
      projectId: string,
      unitId: string,
      input: UpdateReleaseUnitInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: unitPath(organizationId, projectId, unitId),
          body: input,
          signal: options.signal,
        },
        releaseUnitSchema
      )
    },
    /** Pending changes, proposed version, consumers and the current version per environment. */
    status(
      organizationId: string,
      projectId: string,
      unitId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${unitPath(organizationId, projectId, unitId)}/status`,
          signal: options.signal,
        },
        releaseUnitStatusSchema
      )
    },
    rollback(
      organizationId: string,
      projectId: string,
      unitId: string,
      input: RollbackInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${unitPath(organizationId, projectId, unitId)}/rollback`,
          body: input,
          signal: options.signal,
        },
        rollbackResultSchema
      )
    },
    /** Direct and transitive consumers of the unit, with the version each runs in production. */
    impact(
      organizationId: string,
      projectId: string,
      unitId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${unitPath(organizationId, projectId, unitId)}/impact`,
          signal: options.signal,
        },
        releaseImpactSchema
      )
    },
    /** Opens the coordinated Goal with one Issue per affected unit, producer first. */
    createImpactGoal(
      organizationId: string,
      projectId: string,
      unitId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${unitPath(organizationId, projectId, unitId)}/impact/goal`,
          body: {},
          signal: options.signal,
        },
        coordinatedGoalSchema
      )
    },
    /** `from` and `to` are versions or environment names. */
    compare(
      organizationId: string,
      projectId: string,
      unitId: string,
      query: { from: string; to: string } & RequestOptions
    ) {
      const search = new URLSearchParams({ from: query.from, to: query.to })
      return request(
        runtime,
        {
          method: 'GET',
          path: `${unitPath(organizationId, projectId, unitId)}/compare?${search}`,
          signal: query.signal,
        },
        releaseCompareSchema
      )
    },
  }
}

export function createChangeEntriesResource(runtime: Runtime) {
  return {
    create(
      organizationId: string,
      projectId: string,
      unitId: string,
      input: CreateChangeEntryInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${unitPath(organizationId, projectId, unitId)}/change-entries`,
          body: input,
          signal: options.signal,
        },
        changeEntrySchema
      )
    },
    list(
      organizationId: string,
      projectId: string,
      unitId: string,
      query: { unreleased?: boolean } & RequestOptions = {}
    ) {
      const qs =
        query.unreleased === undefined ? '' : `?unreleased=${query.unreleased}`
      return request(
        runtime,
        {
          method: 'GET',
          path: `${unitPath(organizationId, projectId, unitId)}/change-entries${qs}`,
          signal: query.signal,
        },
        changeEntryListSchema
      )
    },
  }
}

export function createDeploymentsResource(runtime: Runtime) {
  return {
    record(
      organizationId: string,
      projectId: string,
      releaseId: string,
      input: RecordDeploymentInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${one(organizationId, projectId, releaseId)}/deployments`,
          body: input,
          signal: options.signal,
        },
        deploymentSchema
      )
    },
    update(
      organizationId: string,
      projectId: string,
      deploymentId: string,
      input: UpdateDeploymentInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${project(organizationId, projectId)}/deployments/${encodeURIComponent(deploymentId)}`,
          body: input,
          signal: options.signal,
        },
        deploymentSchema
      )
    },
    /** What is deployed across the organization. */
    current(
      organizationId: string,
      query: CurrentDeploymentsQuery & RequestOptions = {}
    ) {
      const search = new URLSearchParams()
      if (query.environment) search.set('environment', query.environment)
      if (query.edition) search.set('edition', query.edition)
      const qs = search.toString()
      return request(
        runtime,
        {
          method: 'GET',
          path: `/v1/organizations/${encodeURIComponent(organizationId)}/deployments/current${qs ? `?${qs}` : ''}`,
          signal: query.signal,
        },
        currentDeploymentsSchema
      )
    },
    /** Releases whose first succeeded production deployment falls in [from, to). */
    shipped(
      organizationId: string,
      query: ShippedReportQuery & RequestOptions
    ) {
      const search = new URLSearchParams({
        from: String(query.from),
        to: String(query.to),
      })
      if (query.edition) search.set('edition', query.edition)
      if (query.projectIds?.length)
        search.set('projectIds', query.projectIds.join(','))
      return request(
        runtime,
        {
          method: 'GET',
          path: `/v1/organizations/${encodeURIComponent(organizationId)}/releases/shipped?${search}`,
          signal: query.signal,
        },
        shippedReportSchema
      )
    },
  }
}
