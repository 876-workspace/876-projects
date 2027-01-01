import {
  appendActivityFilter,
  type ActivityFilterQuery,
} from '../activity-kinds.js'
import {
  launchRecipeSchema,
  type LaunchRecipeInput,
} from '../delivery/launch-recipe.js'
import type { RecordExternalExecutionInput } from '../external-execution.js'
import {
  phaseNoteListSchema,
  phaseNoteSchema,
  type CreatePhaseNoteInput,
} from '../plan-phases.js'
import {
  planCoordinatorSummarySchema,
  workContextSchema,
  type ClaimPlanCoordinatorInput,
} from '../work-context.js'
import {
  executionNoticeListSchema,
  markNoticesSeenResultSchema,
  type ListNoticesQuery,
  type MarkNoticesSeenInput,
} from '../notices.js'
import {
  PROJECTS_API_DELEGATION_TIMEOUT_MS,
  PROJECTS_API_RUN_FINALIZE_TIMEOUT_MS,
  projectsApiLongTimeoutMs,
} from '../request-timeout.js'
import { request } from '../request.js'
import {
  createAccountSubscriptionsResource,
  createAiPlansResource,
} from './plan-catalog.js'
import {
  createDaemonCommandsResource,
  createFleetResource,
  createMachinesResource,
} from './machines.js'
import { createWorkHandoffsResource } from './work-handoffs.js'
import {
  accountInstanceSchema,
  accountKeepAliveResultSchema,
  accountListSchema,
  accountSchema,
  accountWithInstancesSchema,
  type KeepAliveSettings,
  type ListAccountsQuery,
  type UpdateAccountInput,
  type UpsertAccountInput,
  type UpsertAccountInstanceInput,
} from '../accounts.js'
import { type WorkflowTemplate } from '../brief-kind.js'
import { docsApplyPatchResultSchema } from '../types/docs.js'
import type { HumanRunFinalizationInput } from '../types.js'
import { issueDeliveryProjectionSchema } from '../issue-delivery-projection.js'
import {
  sessionAuthorizationSchema,
  type AuthorizationRecord,
} from '../work-structure.js'
import { z } from 'zod'
import {
  closeFinishedRunsResultSchema,
  type CloseFinishedRunsInput,
} from '../run-closure.js'
import { planDryRunSchema, type PlanDryRun } from '../plans.js'
import type { IssuePlan } from '../types.js'
import {
  aiRuntimeOptionsResolutionSchema,
  aiModelObservationSchema,
  aiProviderModelListSchema,
  type AiObservationResolutionInput,
  aiCatalogUsageSummarySchema,
  type AiCatalogUsageKind,
} from '../ai-runtime.js'
import type { Runtime } from '../runtime.js'
import {
  compactRunContextSchema,
  lifecycleHealthSchema,
  executionReportListSchema,
  executionReportSchema,
  executionReportSummaryListSchema,
  deliveryEventListSchema,
  type CreateExecutionReportInput,
  type FinalizeExecutionReportInput,
  type ListExecutionReportsQuery,
  type AcceptExecutionInput,
} from '../delivery-provenance-types.js'
import {
  executionPolicyEligibilitySchema,
  type ExecutionPolicyEligibilityBody,
} from '../execution-policy.js'
import {
  acceptanceCriterionListSchema,
  acceptanceCriterionSchema,
  executionListSchema,
  executionSchema,
  aiHarnessListSchema,
  aiHarnessModelListSchema,
  aiHarnessModelSchema,
  aiHarnessRouteListSchema,
  aiHarnessSchema,
  aiCatalogDeveloperDetailSchema,
  aiCatalogDeveloperListSchema,
  aiCatalogDeprecationListSchema,
  aiCatalogFamilyDetailSchema,
  aiCatalogFamilyListSchema,
  aiCatalogSearchListSchema,
  aiCatalogSyncStatusSchema,
  aiObservationLookupResultSchema,
  type AiCatalogSearchCapability,
  aiModelListSchema,
  aiModelObservationListSchema,
  aiModelPriceListSchema,
  aiModelPricesByModelSchema,
  aiModelSchema,
  aiOrganizationListSchema,
  aiOrganizationSchema,
  aiProviderListSchema,
  aiProviderSchema,
  aiRouteListSchema,
  aiRouteSchema,
  deletedSchema,
  delegationTokenClaimsSchema,
  delegationTokenSchema,
  type DelegationTokenIssueInput,
  type DelegationRuntimeBindingInput,
  type DelegationRuntimeUpdateInput,
  type RestartDelegationRuntimeInput,
  delegationAccessRequestSchema,
  type CreateDelegationAccessRequestInput,
  delegationStatusSchema,
  delegationStatusListSchema,
  type CreateDelegationInput,
  type ListDelegationsQuery,
  agentRouteHealthSchema,
  type UpsertRouteHealthInput,
  deliveryModuleStateSchema,
  developmentTrackingPolicySchema,
  agentArtifactCaptureInitResultSchema,
  agentArtifactCaptureFinalizeResultSchema,
  agentArtifactReadUrlSchema,
  agentTranscriptMetadataListSchema,
  agentTranscriptSearchResponseSchema,
  agentTraceArtifactMetadataListSchema,
  agentTraceEventsResponseSchema,
  harnessSessionSchema,
  resolvedAiAttributionSchema,
  briefAttemptResultSchema,
  type BriefAttemptInput,
  briefContextSchema,
  briefListSchema,
  briefRevisionListSchema,
  briefSchema,
  runContextSchema,
  decisionListSchema,
  decisionInboxListSchema,
  decisionSchema,
  deliveryApprovalSchema,
  deliveryApprovalResultSchema,
  deliveryApprovalStateSchema,
  decisionReferencesSchema,
  appliedDecisionSchema,
  decisionHistorySchema,
  decisionImpactSchema,
  decisionCheckSchema,
  runDependencyListSchema,
  runDependencySchema,
  runHandoffSchema,
  issuePlanRevisionListSchema,
  issuePlanSchema,
  runListSchema,
  runListItemListSchema,
  type ListRunsParams,
  runPlanAdoptionListSchema,
  runSchema,
  runStepListSchema,
  runStepSchema,
  runTaskDeletedSchema,
  runTaskAttemptListSchema,
  runTaskListSchema,
  runTaskSchema,
  projectRepositoryListSchema,
  projectRepositorySchema,
  repositoryListSchema,
  repositorySchema,
  verificationListSchema,
  verificationSchema,
  type CreateAcceptanceCriterionInput,
  type UpdateDevelopmentTrackingPolicyInput,
  type AgentArtifactCaptureInitInput,
  type AgentArtifactCaptureFinalizeInput,
  type AgentArtifactCaptureFailInput,
  type CreateExecutionInput,
  type CreateHarnessSessionInput,
  type CreateBriefInput,
  type CreateDecisionInput,
  type ListProjectDecisionsInput,
  type CreateScopedDecisionInput,
  type DecisionReferenceInput,
  type DecisionReferenceRemove,
  type CreateRunDependencyInput,
  type CreateIssuePlanInput,
  type CreateRunInput,
  type CompleteRunInput,
  type CreateRunStepInput,
  type CreateRunTaskInput,
  type CreateRepositoryInput,
  type CreateVerificationInput,
  type RequestOptions,
  type ResolveAiAttributionInput,
  type SubmitExecutionReportInput,
  type UpdateAcceptanceCriterionInput,
  type UpdateExecutionInput,
  type UpdateBriefInput,
  type UpdateDecisionInput,
  type RecordDeliveryApprovalInput,
  type UpdateRunInput,
  type UpdateRunStepInput,
  type UpdateRunTaskInput,
  type UpdateRepositoryInput,
  type UpdateVerificationInput,
  runtimeCapabilitiesSchema,
  attributionSchema,
  commitRecordSchema,
  executionChangeResultSchema,
  type GetAttributionQuery,
  type RecordCommitInput,
  type RecordExecutionChangeInput,
  planImportResultSchema,
  type PlanImportInput,
  planReconcileResultSchema,
  type PlanReconcileInput,
  type RecordUsageInput,
  type RecordLimitSnapshotsInput,
  type UsageSummaryQuery,
  executionUsageReadSchema,
  recordUsageResultSchema,
  recordLimitSnapshotsResultSchema,
  usageSummarySchema,
  cleanupReceiptSchema,
  runFinalizeResultSchema,
  type UpsertCleanupReceiptInput,
  type RunFinalizeInput,
} from '../types.js'

function joinFilter(value: string | string[]): string {
  return Array.isArray(value) ? value.join(',') : value
}

function toReportListQueryString(
  params?: ListExecutionReportsQuery & RequestOptions
): string {
  if (!params) return ''
  const search = new URLSearchParams()
  if (params.projectId) search.set('projectId', params.projectId)
  if (params.issueId) search.set('issueId', params.issueId)
  if (params.runId) search.set('runId', params.runId)
  if (params.executionId) search.set('executionId', params.executionId)
  if (params.kind) search.set('kind', joinFilter(params.kind))
  if (params.role) search.set('role', joinFilter(params.role))
  if (params.modelKey) search.set('modelKey', joinFilter(params.modelKey))
  if (params.modelProviderKey)
    search.set('modelProviderKey', joinFilter(params.modelProviderKey))
  if (params.harnessKey) search.set('harnessKey', joinFilter(params.harnessKey))
  if (params.routeKey) search.set('routeKey', joinFilter(params.routeKey))
  if (params.status) search.set('status', joinFilter(params.status))
  if (params.result) search.set('result', joinFilter(params.result))
  if (typeof params.submittedFrom === 'number')
    search.set('submittedFrom', String(params.submittedFrom))
  if (typeof params.submittedTo === 'number')
    search.set('submittedTo', String(params.submittedTo))
  if (params.q) search.set('q', params.q)
  if (typeof params.limit === 'number')
    search.set('limit', String(params.limit))
  if (params.startingAfter) search.set('starting_after', params.startingAfter)

  const qs = search.toString().replace(/%2C/g, ',')
  return qs ? `?${qs}` : ''
}

function toReportHistoryQueryString(params?: {
  limit?: number
  startingAfter?: string
}): string {
  if (!params) return ''
  const search = new URLSearchParams()
  if (typeof params.limit === 'number')
    search.set('limit', String(params.limit))
  if (params.startingAfter) search.set('starting_after', params.startingAfter)

  const qs = search.toString()
  return qs ? `?${qs}` : ''
}

export type AiCatalogQuery = {
  startingAfter?: string
  q?: string
  provider?: string
  organization?: string
  family?: string
  lifecycle?: string
  status?: string
  kind?: string
  capability?: string
  harness?: string
  route?: string
  model?: string
  supportsReasoning?: boolean
  limit?: number
}

function toAiCatalogQueryString(params?: AiCatalogQuery): string {
  if (!params) return ''
  const search = new URLSearchParams()
  if (params.startingAfter) search.set('starting_after', params.startingAfter)
  if (params.q) search.set('q', params.q)
  if (params.provider) search.set('provider', params.provider)
  if (params.organization) search.set('organization', params.organization)
  if (params.family) search.set('family', params.family)
  if (params.lifecycle) search.set('lifecycle', params.lifecycle)
  if (params.status) search.set('status', params.status)
  if (params.kind) search.set('kind', params.kind)
  if (params.capability) search.set('capability', params.capability)
  if (params.harness) search.set('harness', params.harness)
  if (params.route) search.set('route', params.route)
  if (params.model) search.set('model', params.model)
  if (params.supportsReasoning !== undefined)
    search.set('supportsReasoning', params.supportsReasoning ? 'true' : 'false')
  if (typeof params.limit === 'number')
    search.set('limit', String(params.limit))
  const qs = search.toString()
  return qs ? `?${qs}` : ''
}

export type AiCatalogSearchQuery = {
  q?: string
  developer?: string
  family?: string
  capabilities?: AiCatalogSearchCapability[]
  lifecycle?: string
  harness?: string
  limit?: number
  startingAfter?: string
}

function toAiCatalogSearchQueryString(params?: AiCatalogSearchQuery): string {
  if (!params) return ''
  const search = new URLSearchParams()
  if (params.q) search.set('q', params.q)
  if (params.developer) search.set('developer', params.developer)
  if (params.family) search.set('family', params.family)
  if (params.capabilities) {
    for (const capability of params.capabilities) {
      search.append('capability', capability)
    }
  }
  if (params.lifecycle) search.set('lifecycle', params.lifecycle)
  if (params.harness) search.set('harness', params.harness)
  if (typeof params.limit === 'number')
    search.set('limit', String(params.limit))
  if (params.startingAfter) search.set('starting_after', params.startingAfter)
  const qs = search.toString()
  return qs ? `?${qs}` : ''
}

export type AiCatalogFamiliesQuery = {
  developer?: string
  parent?: string
}

function toAiCatalogFamiliesQueryString(
  params?: AiCatalogFamiliesQuery
): string {
  if (!params) return ''
  const search = new URLSearchParams()
  if (params.developer) search.set('developer', params.developer)
  if (params.parent) search.set('parent', params.parent)
  const qs = search.toString()
  return qs ? `?${qs}` : ''
}

export function createDeliveryResource(
  runtime: Runtime,
  namespace: 'delivery' | 'runs' = 'delivery'
) {
  function base(organizationId: string) {
    return `/v1/organizations/${encodeURIComponent(organizationId)}/${namespace}`
  }
  const repositories = {
    list(organizationId: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/repositories`,
          signal: options.signal,
        },
        repositoryListSchema
      )
    },
    create(
      organizationId: string,
      input: CreateRepositoryInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/repositories`,
          body: input,
          signal: options.signal,
        },
        repositorySchema
      )
    },
    retrieve(
      organizationId: string,
      repositoryId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/repositories/${encodeURIComponent(repositoryId)}`,
          signal: options.signal,
        },
        repositorySchema
      )
    },
    update(
      organizationId: string,
      repositoryId: string,
      input: UpdateRepositoryInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${base(organizationId)}/repositories/${encodeURIComponent(repositoryId)}`,
          body: input,
          signal: options.signal,
        },
        repositorySchema
      )
    },
    linkProject(
      organizationId: string,
      repositoryId: string,
      projectId: string,
      options: RequestOptions & { rootPath?: string } = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/repositories/${encodeURIComponent(repositoryId)}/projects`,
          body: {
            projectId,
            ...(options.rootPath !== undefined
              ? { rootPath: options.rootPath }
              : {}),
          },
          signal: options.signal,
        },
        projectRepositorySchema
      )
    },
    unlinkProject(
      organizationId: string,
      repositoryId: string,
      projectId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: `${base(organizationId)}/repositories/${encodeURIComponent(repositoryId)}/projects/${encodeURIComponent(projectId)}`,
          signal: options.signal,
        },
        deletedSchema
      )
    },
    listByProject(
      organizationId: string,
      projectId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/projects/${encodeURIComponent(projectId)}/repositories`,
          signal: options.signal,
        },
        projectRepositoryListSchema
      )
    },
  }

  const runs = {
    applyWorkflow(
      organizationId: string,
      runId: string,
      template: WorkflowTemplate,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/workflow`,
          body: { template },
          signal: options.signal,
        },
        z.array(briefSchema)
      )
    },
    list(
      organizationId: string,
      issueRef: string,
      options: RequestOptions & { limit?: number } = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/issues/${encodeURIComponent(issueRef)}/runs`,
          query: { limit: options.limit },
          signal: options.signal,
        },
        runListSchema
      )
    },
    /** Runs of every project the caller may read, newest change first. */
    listAll(
      organizationId: string,
      params: ListRunsParams = {},
      options: RequestOptions = {}
    ) {
      const { status, ...filters } = params
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/runs`,
          query: {
            ...filters,
            status: Array.isArray(status) ? status.join(',') : status,
          },
          signal: options.signal,
        },
        runListItemListSchema
      )
    },
    create(
      organizationId: string,
      issueRef: string,
      input: CreateRunInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/issues/${encodeURIComponent(issueRef)}/runs`,
          body: input,
          signal: options.signal,
        },
        runSchema
      )
    },
    retrieve(
      organizationId: string,
      runId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}`,
          signal: options.signal,
        },
        runSchema
      )
    },
    planAdoptions(
      organizationId: string,
      runId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/plan-adoptions`,
          signal: options.signal,
        },
        runPlanAdoptionListSchema
      )
    },
    update(
      organizationId: string,
      runId: string,
      input: UpdateRunInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}`,
          body: input,
          signal: options.signal,
        },
        runSchema
      )
    },
    complete(
      organizationId: string,
      runId: string,
      options: RequestOptions = {},
      input?: CompleteRunInput
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/complete`,
          body: input ?? {},
          signal: options.signal,
        },
        runSchema
      )
    },
    operatorFinalize(
      organizationId: string,
      runId: string,
      input: HumanRunFinalizationInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/operator-finalize`,
          body: input,
          signal: options.signal,
        },
        runSchema
      )
    },
    closeFinished(
      organizationId: string,
      input: CloseFinishedRunsInput = {},
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/runs/close-finished`,
          body: input,
          signal: options.signal,
          timeoutMs: projectsApiLongTimeoutMs(
            PROJECTS_API_RUN_FINALIZE_TIMEOUT_MS
          ),
        },
        closeFinishedRunsResultSchema
      )
    },
    finalize(
      organizationId: string,
      runId: string,
      input: RunFinalizeInput = {},
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/finalize`,
          body: input,
          signal: options.signal,
          timeoutMs: projectsApiLongTimeoutMs(
            PROJECTS_API_RUN_FINALIZE_TIMEOUT_MS
          ),
        },
        runFinalizeResultSchema
      )
    },
    retryIssueLifecycle(
      organizationId: string,
      runId: string,
      actorUserId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/retry-issue-lifecycle`,
          body: { actorUserId },
          signal: options.signal,
        },
        z.object({ issueId: z.string(), status: z.string() })
      )
    },
    requestResume(
      organizationId: string,
      runId: string,
      actorUserId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/resume`,
          body: { actorUserId },
          signal: options.signal,
        },
        z.object({ runId: z.string(), issueId: z.string() })
      )
    },
    context(
      organizationId: string,
      runId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/context`,
          signal: options.signal,
        },
        runContextSchema
      )
    },
    compactContext(
      organizationId: string,
      runId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/context/compact`,
          signal: options.signal,
        },
        compactRunContextSchema
      )
    },
    handoff(
      organizationId: string,
      runId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/handoff`,
          signal: options.signal,
        },
        runHandoffSchema
      )
    },
    activity(
      organizationId: string,
      runId: string,
      query: ActivityFilterQuery & {
        limit?: number
        startingAfter?: string
      } & RequestOptions = {}
    ) {
      const search = new URLSearchParams(
        toReportHistoryQueryString(query).slice(1)
      )
      appendActivityFilter(search, query)
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/activity${search.size ? `?${search}` : ''}`,
          signal: query.signal,
        },
        deliveryEventListSchema
      )
    },
  }

  const steps = {
    list(organizationId: string, runId: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/steps`,
          signal: options.signal,
        },
        runStepListSchema
      )
    },
    create(
      organizationId: string,
      runId: string,
      input: CreateRunStepInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/steps`,
          body: input,
          signal: options.signal,
        },
        runStepSchema
      )
    },
    retrieve(
      organizationId: string,
      stepId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/steps/${encodeURIComponent(stepId)}`,
          signal: options.signal,
        },
        runStepSchema
      )
    },
    update(
      organizationId: string,
      stepId: string,
      input: UpdateRunStepInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${base(organizationId)}/steps/${encodeURIComponent(stepId)}`,
          body: input,
          signal: options.signal,
        },
        runStepSchema
      )
    },
    delete(
      organizationId: string,
      stepId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: `${base(organizationId)}/steps/${encodeURIComponent(stepId)}`,
          signal: options.signal,
        },
        deletedSchema
      )
    },
  }

  const briefs = {
    list(organizationId: string, runId: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/briefs`,
          signal: options.signal,
        },
        briefListSchema
      )
    },
    create(
      organizationId: string,
      runId: string,
      input: CreateBriefInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/briefs`,
          body: input,
          signal: options.signal,
        },
        briefSchema
      )
    },
    retrieve(
      organizationId: string,
      briefId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/briefs/${encodeURIComponent(briefId)}`,
          signal: options.signal,
        },
        briefSchema
      )
    },
    update(
      organizationId: string,
      briefId: string,
      input: UpdateBriefInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${base(organizationId)}/briefs/${encodeURIComponent(briefId)}`,
          body: input,
          signal: options.signal,
        },
        briefSchema
      )
    },
    delete(
      organizationId: string,
      briefId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: `${base(organizationId)}/briefs/${encodeURIComponent(briefId)}`,
          signal: options.signal,
        },
        deletedSchema
      )
    },
    context(
      organizationId: string,
      briefId: string,
      options: RequestOptions & {
        executionId?: string
        correction?: string
      } = {}
    ) {
      const search = new URLSearchParams()
      if (options.executionId) search.set('executionId', options.executionId)
      if (options.correction) search.set('correction', options.correction)
      const qs = search.toString()
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/briefs/${encodeURIComponent(briefId)}/context${
            qs ? `?${qs}` : ''
          }`,
          signal: options.signal,
        },
        briefContextSchema
      )
    },
    attempt(
      organizationId: string,
      briefId: string,
      input: BriefAttemptInput = {},
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/briefs/${encodeURIComponent(briefId)}/attempts`,
          body: input,
          signal: options.signal,
        },
        briefAttemptResultSchema
      )
    },
    revisions(
      organizationId: string,
      briefId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/briefs/${encodeURIComponent(briefId)}/revisions`,
          signal: options.signal,
        },
        briefRevisionListSchema
      )
    },
    /** Every attempt on the Brief, in whichever Run it ran, oldest first. */
    executions(
      organizationId: string,
      briefId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/briefs/${encodeURIComponent(briefId)}/executions`,
          signal: options.signal,
        },
        executionListSchema
      )
    },
    notes: {
      list(
        organizationId: string,
        briefId: string,
        options: RequestOptions & { limit?: number } = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/briefs/${encodeURIComponent(briefId)}/notes`,
            query: { limit: options.limit },
            signal: options.signal,
          },
          phaseNoteListSchema
        )
      },
      create(
        organizationId: string,
        briefId: string,
        input: CreatePhaseNoteInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/briefs/${encodeURIComponent(briefId)}/notes`,
            body: input,
            signal: options.signal,
          },
          phaseNoteSchema
        )
      },
      /** Marks a blocker note resolved; resolving twice keeps the first time. */
      resolve(
        organizationId: string,
        briefId: string,
        noteId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/briefs/${encodeURIComponent(briefId)}/notes/${encodeURIComponent(noteId)}/resolve`,
            signal: options.signal,
          },
          z.object({ id: z.string(), resolved: z.literal(true) })
        )
      },
    },
  }

  const dependencies = {
    list(organizationId: string, runId: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/dependencies`,
          signal: options.signal,
        },
        runDependencyListSchema
      )
    },
    create(
      organizationId: string,
      runId: string,
      input: CreateRunDependencyInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/dependencies`,
          body: input,
          signal: options.signal,
        },
        runDependencySchema
      )
    },
    delete(
      organizationId: string,
      dependencyId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: `${base(organizationId)}/dependencies/${encodeURIComponent(dependencyId)}`,
          signal: options.signal,
        },
        deletedSchema
      )
    },
  }

  const phases = {
    briefs(
      organizationId: string,
      phaseId: string,
      options: RequestOptions & { current?: boolean } = {}
    ) {
      const suffix =
        options.current === undefined ? '' : `?current=${options.current}`
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/phases/${encodeURIComponent(phaseId)}/briefs${suffix}`,
          signal: options.signal,
        },
        briefListSchema
      )
    },
    createBrief(
      organizationId: string,
      phaseId: string,
      body: Omit<CreateBriefInput, 'phaseId' | 'stepId'>,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/phases/${encodeURIComponent(phaseId)}/briefs`,
          body,
          signal: options.signal,
        },
        briefSchema
      )
    },
    decisions: {
      list(
        organizationId: string,
        phaseId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/phases/${encodeURIComponent(phaseId)}/decisions`,
            signal: options.signal,
          },
          decisionListSchema
        )
      },
      create(
        organizationId: string,
        phaseId: string,
        input: CreateScopedDecisionInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/phases/${encodeURIComponent(phaseId)}/decisions`,
            body: input,
            signal: options.signal,
          },
          decisionSchema
        )
      },
    },
  }

  const workContext = {
    get(
      organizationId: string,
      scope: { planId: string } | { phaseId: string },
      options: RequestOptions = {}
    ) {
      const query =
        'phaseId' in scope
          ? `phaseId=${encodeURIComponent(scope.phaseId)}`
          : `planId=${encodeURIComponent(scope.planId)}`
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/work-context?${query}`,
          signal: options.signal,
        },
        workContextSchema
      )
    },
    claimCoordinator(
      organizationId: string,
      planId: string,
      input: ClaimPlanCoordinatorInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/plans/${encodeURIComponent(planId)}/coordinator`,
          body: input,
          signal: options.signal,
        },
        planCoordinatorSummarySchema
      )
    },
  }

  const planDecisions = {
    list(organizationId: string, planId: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/plans/${encodeURIComponent(planId)}/decisions`,
          signal: options.signal,
        },
        decisionListSchema
      )
    },
    create(
      organizationId: string,
      planId: string,
      input: CreateScopedDecisionInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/plans/${encodeURIComponent(planId)}/decisions`,
          body: input,
          signal: options.signal,
        },
        decisionSchema
      )
    },
  }

  const decisions = {
    listForProject(
      organizationId: string,
      projectId: string,
      input: ListProjectDecisionsInput = {},
      options: RequestOptions = {}
    ) {
      const query = new URLSearchParams()
      if (input.status?.length) query.set('status', input.status.join(','))
      if (input.q) query.set('q', input.q)
      const search = query.toString()
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/projects/${encodeURIComponent(projectId)}/decisions${search ? `?${search}` : ''}`,
          signal: options.signal,
        },
        decisionInboxListSchema
      )
    },
    list(organizationId: string, runId: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/decisions`,
          signal: options.signal,
        },
        decisionListSchema
      )
    },
    create(
      organizationId: string,
      runId: string,
      input: CreateDecisionInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/decisions`,
          body: input,
          signal: options.signal,
        },
        decisionSchema
      )
    },
    retrieve(
      organizationId: string,
      decisionId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/decisions/${encodeURIComponent(decisionId)}`,
          signal: options.signal,
        },
        decisionSchema
      )
    },
    update(
      organizationId: string,
      decisionId: string,
      input: UpdateDecisionInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${base(organizationId)}/decisions/${encodeURIComponent(decisionId)}`,
          body: input,
          signal: options.signal,
        },
        decisionSchema
      )
    },
    byNumber(
      organizationId: string,
      planId: string,
      number: number | string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/plans/${encodeURIComponent(planId)}/decisions/by-number/${encodeURIComponent(String(number))}`,
          signal: options.signal,
        },
        decisionSchema
      )
    },
    byProjectNumber(
      organizationId: string,
      projectId: string,
      number: number | string,
      options: RequestOptions & { legacyPlanKey?: string } = {}
    ) {
      const legacy = options.legacyPlanKey
        ? `?legacyPlanKey=${encodeURIComponent(options.legacyPlanKey)}`
        : ''
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/projects/${encodeURIComponent(projectId)}/decisions/by-number/${encodeURIComponent(number)}${legacy}`,
          signal: options.signal,
        },
        decisionSchema
      )
    },
    references: {
      update(
        organizationId: string,
        decisionId: string,
        input: {
          add?: DecisionReferenceInput[]
          remove?: DecisionReferenceRemove[]
          executionId?: string | null
        },
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'PATCH',
            path: `${base(organizationId)}/decisions/${encodeURIComponent(decisionId)}/references`,
            body: input,
            signal: options.signal,
          },
          decisionReferencesSchema
        )
      },
      list(
        organizationId: string,
        decisionId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/decisions/${encodeURIComponent(decisionId)}/references`,
            signal: options.signal,
          },
          decisionReferencesSchema
        )
      },
      forTarget(
        organizationId: string,
        query: {
          targetType: string
          targetId: string
          relation?: string
        },
        options: RequestOptions = {}
      ) {
        const queryParams = new URLSearchParams({
          targetType: query.targetType,
          targetId: query.targetId,
        })
        if (query.relation) {
          queryParams.set('relation', query.relation)
        }
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/decision-references?${queryParams.toString()}`,
            signal: options.signal,
          },
          z.array(appliedDecisionSchema)
        )
      },
    },
    history(
      organizationId: string,
      decisionId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/decisions/${encodeURIComponent(decisionId)}/revisions`,
          signal: options.signal,
        },
        decisionHistorySchema
      )
    },
    impact(
      organizationId: string,
      decisionId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/decisions/${encodeURIComponent(decisionId)}/impact`,
          signal: options.signal,
        },
        decisionImpactSchema
      )
    },
    checks(
      organizationId: string,
      projectId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/projects/${encodeURIComponent(projectId)}/decisions/checks`,
          signal: options.signal,
        },
        z.array(decisionCheckSchema)
      )
    },
  }

  const executions = {
    list(organizationId: string, runId: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/executions`,
          signal: options.signal,
        },
        executionListSchema
      )
    },
    create(
      organizationId: string,
      runId: string,
      input: CreateExecutionInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/executions`,
          body: input,
          signal: options.signal,
        },
        executionSchema
      )
    },
    recordExternal(
      organizationId: string,
      runId: string,
      input: RecordExternalExecutionInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/external-executions`,
          body: input,
          signal: options.signal,
        },
        executionSchema
      )
    },
    retrieve(
      organizationId: string,
      executionId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/executions/${encodeURIComponent(executionId)}`,
          signal: options.signal,
        },
        executionSchema
      )
    },
    update(
      organizationId: string,
      executionId: string,
      input: UpdateExecutionInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${base(organizationId)}/executions/${encodeURIComponent(executionId)}`,
          body: input,
          signal: options.signal,
        },
        executionSchema
      )
    },
    report(
      organizationId: string,
      executionId: string,
      input: SubmitExecutionReportInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/executions/${encodeURIComponent(executionId)}/report`,
          body: input,
          signal: options.signal,
        },
        executionSchema
      )
    },
    reports: {
      list(
        organizationId: string,
        executionId: string,
        query: { limit?: number; startingAfter?: string } & RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/executions/${encodeURIComponent(executionId)}/reports${toReportHistoryQueryString(query)}`,
            signal: query.signal,
          },
          executionReportListSchema
        )
      },
      create(
        organizationId: string,
        executionId: string,
        input: CreateExecutionReportInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/executions/${encodeURIComponent(executionId)}/reports`,
            body: input,
            signal: options.signal,
          },
          executionReportSchema
        )
      },
    },
    accept(
      organizationId: string,
      executionId: string,
      options: RequestOptions & AcceptExecutionInput = {}
    ) {
      const { signal, ...actor } = options
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/executions/${encodeURIComponent(executionId)}/accept`,
          body: actor,
          signal,
        },
        executionSchema
      )
    },
    /** Which candidate worker routes the project's execution rules allow for this Execution's work. */
    policyEligibility(
      organizationId: string,
      executionId: string,
      body: ExecutionPolicyEligibilityBody,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/executions/${encodeURIComponent(executionId)}/policy-eligibility`,
          body,
          signal: options.signal,
        },
        executionPolicyEligibilitySchema
      )
    },
    notices: {
      list(
        organizationId: string,
        executionId: string,
        query: ListNoticesQuery & RequestOptions = {}
      ) {
        const queryParams = new URLSearchParams()
        if (query.unseen !== undefined) {
          queryParams.set(
            'unseen',
            query.unseen === true ||
              query.unseen === 1 ||
              query.unseen === '1' ||
              query.unseen === 'true'
              ? '1'
              : '0'
          )
        }
        if (query.limit !== undefined) {
          queryParams.set('limit', String(query.limit))
        }
        const qs = queryParams.toString()
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/executions/${encodeURIComponent(executionId)}/notices${qs ? `?${qs}` : ''}`,
            signal: query.signal,
          },
          executionNoticeListSchema
        )
      },
      seen(
        organizationId: string,
        executionId: string,
        input: MarkNoticesSeenInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/executions/${encodeURIComponent(executionId)}/notices/seen`,
            body: input,
            signal: options.signal,
          },
          markNoticesSeenResultSchema
        )
      },
    },
  }

  const verifications = {
    list(
      organizationId: string,
      runId: string,
      options: RequestOptions & { fingerprint?: string } = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/verifications`,
          ...(options.fingerprint !== undefined
            ? { query: { fingerprint: options.fingerprint } }
            : {}),
          signal: options.signal,
        },
        verificationListSchema
      )
    },
    create(
      organizationId: string,
      runId: string,
      input: CreateVerificationInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/verifications`,
          body: input,
          signal: options.signal,
        },
        verificationSchema
      )
    },
    retrieve(
      organizationId: string,
      checkId: string,
      options: RequestOptions & { fingerprint?: string } = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/verifications/${encodeURIComponent(checkId)}`,
          ...(options.fingerprint !== undefined
            ? { query: { fingerprint: options.fingerprint } }
            : {}),
          signal: options.signal,
        },
        verificationSchema
      )
    },
    update(
      organizationId: string,
      checkId: string,
      input: UpdateVerificationInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${base(organizationId)}/verifications/${encodeURIComponent(checkId)}`,
          body: input,
          signal: options.signal,
        },
        verificationSchema
      )
    },
  }

  const acceptanceCriteria = {
    list(
      organizationId: string,
      issueRef: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/issues/${encodeURIComponent(issueRef)}/acceptance-criteria`,
          signal: options.signal,
        },
        acceptanceCriterionListSchema
      )
    },
    create(
      organizationId: string,
      issueRef: string,
      input: CreateAcceptanceCriterionInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/issues/${encodeURIComponent(issueRef)}/acceptance-criteria`,
          body: input,
          signal: options.signal,
        },
        acceptanceCriterionSchema
      )
    },
    retrieve(
      organizationId: string,
      criterionId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/acceptance-criteria/${encodeURIComponent(criterionId)}`,
          signal: options.signal,
        },
        acceptanceCriterionSchema
      )
    },
    update(
      organizationId: string,
      criterionId: string,
      input: UpdateAcceptanceCriterionInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${base(organizationId)}/acceptance-criteria/${encodeURIComponent(criterionId)}`,
          body: input,
          signal: options.signal,
        },
        acceptanceCriterionSchema
      )
    },
    delete(
      organizationId: string,
      criterionId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: `${base(organizationId)}/acceptance-criteria/${encodeURIComponent(criterionId)}`,
          signal: options.signal,
        },
        deletedSchema
      )
    },
  }

  const approvalsPath = (
    organizationId: string,
    target: { planId: string } | { goalId: string }
  ) =>
    'planId' in target
      ? `${base(organizationId)}/plans/${encodeURIComponent(target.planId)}/approvals`
      : `${base(organizationId)}/goals/${encodeURIComponent(target.goalId)}/approvals`

  const approvals = {
    state(
      organizationId: string,
      target: { planId: string } | { goalId: string },
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: approvalsPath(organizationId, target),
          signal: options.signal,
        },
        deliveryApprovalStateSchema
      )
    },
    record(
      organizationId: string,
      target: { planId: string } | { goalId: string },
      input: RecordDeliveryApprovalInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: approvalsPath(organizationId, target),
          body: input,
          signal: options.signal,
        },
        deliveryApprovalResultSchema
      )
    },
    retrieve(
      organizationId: string,
      approvalId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/approvals/${encodeURIComponent(approvalId)}`,
          signal: options.signal,
        },
        deliveryApprovalSchema
      )
    },
    withdraw(
      organizationId: string,
      approvalId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/approvals/${encodeURIComponent(approvalId)}/withdraw`,
          signal: options.signal,
        },
        deliveryApprovalSchema
      )
    },
  }

  return {
    approvals,
    runtimeCapabilities: Object.assign(
      (organizationId: string, options: RequestOptions = {}) => {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/runtime-capabilities`,
            signal: options.signal,
          },
          runtimeCapabilitiesSchema
        )
      },
      {
        retrieve(organizationId: string, options: RequestOptions = {}) {
          return request(
            runtime,
            {
              method: 'GET',
              path: `${base(organizationId)}/runtime-capabilities`,
              signal: options.signal,
            },
            runtimeCapabilitiesSchema
          )
        },
      }
    ),
    moduleState: {
      retrieve(organizationId: string, options: RequestOptions = {}) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/module-state`,
            signal: options.signal,
          },
          deliveryModuleStateSchema
        )
      },
      update(
        organizationId: string,
        isEnabled: boolean,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'PATCH',
            path: `${base(organizationId)}/module-state`,
            body: { isEnabled },
            signal: options.signal,
          },
          deliveryModuleStateSchema
        )
      },
    },
    policy: {
      retrieve(
        organizationId: string,
        projectId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/projects/${encodeURIComponent(projectId)}/development-policy`,
            signal: options.signal,
          },
          developmentTrackingPolicySchema
        )
      },
      update(
        organizationId: string,
        projectId: string,
        input: UpdateDevelopmentTrackingPolicyInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'PATCH',
            path: `${base(organizationId)}/projects/${encodeURIComponent(projectId)}/development-policy`,
            body: input,
            signal: options.signal,
          },
          developmentTrackingPolicySchema
        )
      },
    },
    agentArtifacts: {
      initialize(
        organizationId: string,
        input: AgentArtifactCaptureInitInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/agent-artifacts/captures`,
            body: input,
            signal: options.signal,
          },
          agentArtifactCaptureInitResultSchema
        )
      },
      finalize(
        organizationId: string,
        captureId: string,
        input: AgentArtifactCaptureFinalizeInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/agent-artifacts/captures/${encodeURIComponent(captureId)}/finalize`,
            body: input,
            signal: options.signal,
          },
          agentArtifactCaptureFinalizeResultSchema
        )
      },
      fail(
        organizationId: string,
        captureId: string,
        input: AgentArtifactCaptureFailInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/agent-artifacts/captures/${encodeURIComponent(captureId)}/fail`,
            body: input,
            signal: options.signal,
          },
          agentArtifactCaptureFinalizeResultSchema
        )
      },
      listTranscriptsForRun(
        organizationId: string,
        runId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/transcripts`,
            signal: options.signal,
          },
          agentTranscriptMetadataListSchema
        )
      },
      listTracesForRun(
        organizationId: string,
        runId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/traces`,
            signal: options.signal,
          },
          agentTraceArtifactMetadataListSchema
        )
      },
      createHumanReadUrl(
        organizationId: string,
        input: {
          runId: string
          artifactId: string
          kind: 'transcript' | 'trace'
          actorUserId: string
          action?: 'view' | 'download'
        },
        options: RequestOptions = {}
      ) {
        const query = new URLSearchParams({ actorUserId: input.actorUserId })
        if (input.action) query.set('action', input.action)
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/runs/${encodeURIComponent(input.runId)}/agent-artifacts/${input.kind}/${encodeURIComponent(input.artifactId)}/read-url?${query.toString()}`,
            signal: options.signal,
          },
          agentArtifactReadUrlSchema
        )
      },
      searchTranscript(
        organizationId: string,
        runId: string,
        transcriptId: string,
        query: string,
        options: RequestOptions & { actorUserId: string; limit?: number }
      ) {
        const search = new URLSearchParams({
          actorUserId: options.actorUserId,
          query,
        })
        if (options.limit !== undefined)
          search.set('limit', String(options.limit))
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/transcripts/${encodeURIComponent(transcriptId)}/search?${search}`,
            signal: options.signal,
          },
          agentTranscriptSearchResponseSchema
        )
      },
      listTraceEvents(
        organizationId: string,
        runId: string,
        traceId: string,
        params: {
          actorUserId: string
          event?: string
          tool?: string
          agentId?: string
          failedOnly?: boolean
          from?: number
          to?: number
          limit?: number
        },
        options: RequestOptions = {}
      ) {
        const search = new URLSearchParams({ actorUserId: params.actorUserId })
        if (params.event) search.set('event', params.event)
        if (params.tool) search.set('tool', params.tool)
        if (params.agentId) search.set('agentId', params.agentId)
        if (params.failedOnly) search.set('failedOnly', '1')
        if (params.from !== undefined) search.set('from', String(params.from))
        if (params.to !== undefined) search.set('to', String(params.to))
        if (params.limit !== undefined)
          search.set('limit', String(params.limit))
        const queryString = search.toString()
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/traces/${encodeURIComponent(traceId)}/events${queryString ? `?${queryString}` : ''}`,
            signal: options.signal,
          },
          agentTraceEventsResponseSchema
        )
      },
    },
    repositories,
    lifecycleHealth(organizationId: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/lifecycle-health`,
          signal: options.signal,
        },
        lifecycleHealthSchema
      )
    },
    runs,
    steps,
    briefs,
    phases,
    planDecisions,
    workContext,
    dependencies,
    decisions,
    executions,
    delegations: {
      recipe(
        organizationId: string,
        parentExecutionId: string,
        input: LaunchRecipeInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/executions/${encodeURIComponent(parentExecutionId)}/launch-recipes`,
            body: input,
            signal: options.signal,
          },
          launchRecipeSchema
        )
      },
      async create(
        organizationId: string,
        input: CreateDelegationInput,
        options: RequestOptions = {}
      ) {
        // One id for every attempt: a repeat answers with the first launch
        // instead of starting a second worker.
        const body = {
          ...input,
          clientRequestId: input.clientRequestId ?? crypto.randomUUID(),
        }
        for (let attempt = 1; ; attempt += 1) {
          const result = await request(
            runtime,
            {
              method: 'POST',
              path: `${base(organizationId)}/delegations`,
              body,
              signal: options.signal,
              timeoutMs: projectsApiLongTimeoutMs(
                PROJECTS_API_DELEGATION_TIMEOUT_MS
              ),
            },
            delegationStatusSchema
          )
          if (
            result.error?.code !== 'projects/database-busy' ||
            attempt >= 3 ||
            options.signal?.aborted
          )
            return result
          await new Promise((resolve) => setTimeout(resolve, attempt * 1_000))
        }
      },
      list(
        organizationId: string,
        parentExecutionId: string,
        query: ListDelegationsQuery & RequestOptions = {}
      ) {
        const { signal, ...rest } = query
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/executions/${encodeURIComponent(parentExecutionId)}/delegations`,
            query: rest.taskId ? { taskId: rest.taskId } : undefined,
            signal,
          },
          delegationStatusListSchema
        )
      },
    },
    fleet: createFleetResource(runtime, base),
    machines: createMachinesResource(runtime, base),
    workHandoffs: createWorkHandoffsResource(runtime, base),
    daemonCommands: createDaemonCommandsResource(runtime, base),
    aiPlans: createAiPlansResource(runtime, base),
    subscriptions: createAccountSubscriptionsResource(runtime, base),
    accounts: {
      upsert(
        organizationId: string,
        body: UpsertAccountInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/accounts`,
            body,
            signal: options.signal,
          },
          accountSchema
        )
      },
      list(
        organizationId: string,
        query?: ListAccountsQuery,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/accounts`,
            query: query as
              Record<string, string | number | boolean | undefined> | undefined,
            signal: options.signal,
          },
          accountListSchema
        )
      },
      retrieve(
        organizationId: string,
        accountRef: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/accounts/${encodeURIComponent(accountRef)}`,
            signal: options.signal,
          },
          accountWithInstancesSchema
        )
      },
      update(
        organizationId: string,
        accountRef: string,
        body: UpdateAccountInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'PATCH',
            path: `${base(organizationId)}/accounts/${encodeURIComponent(accountRef)}`,
            body,
            signal: options.signal,
          },
          accountSchema
        )
      },
      updateKeepAlive(
        organizationId: string,
        accountRef: string,
        body: KeepAliveSettings,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'PUT',
            path: `${base(organizationId)}/accounts/${encodeURIComponent(accountRef)}/keep-alive`,
            body,
            signal: options.signal,
          },
          accountKeepAliveResultSchema
        )
      },
      claim(
        organizationId: string,
        accountRef: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/accounts/${encodeURIComponent(accountRef)}/claim`,
            signal: options.signal,
          },
          accountSchema
        )
      },
      upsertInstance(
        organizationId: string,
        body: UpsertAccountInstanceInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/account-instances`,
            body,
            signal: options.signal,
          },
          accountInstanceSchema
        )
      },
    },
    routeHealth: {
      upsert(
        organizationId: string,
        input: UpsertRouteHealthInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/route-health`,
            body: input,
            signal: options.signal,
          },
          agentRouteHealthSchema
        )
      },
    },
    delegation: {
      refresh(
        organizationId: string,
        tokenId: string,
        input: { parentExecutionId?: string; ttlSeconds: number },
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/delegation-tokens/${encodeURIComponent(tokenId)}/refresh`,
            body: input,
            signal: options.signal,
          },
          z.object({ expiresAt: z.number() })
        )
      },
      requestAccess(
        organizationId: string,
        executionId: string,
        input: CreateDelegationAccessRequestInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/executions/${encodeURIComponent(executionId)}/access-requests`,
            body: input,
            signal: options.signal,
          },
          z.object({ id: z.string(), status: z.string() })
        )
      },
      getAccessRequest(
        organizationId: string,
        requestId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/access-requests/${encodeURIComponent(requestId)}`,
            signal: options.signal,
          },
          delegationAccessRequestSchema
        )
      },
      decideAccessRequest(
        organizationId: string,
        requestId: string,
        input: {
          parentExecutionId: string
          approve: boolean
          reason?: string | null
        },
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/access-requests/${encodeURIComponent(requestId)}/decision`,
            body: input,
            signal: options.signal,
          },
          z.object({ status: z.string() })
        )
      },
      runtimeUpdate(
        organizationId: string,
        executionId: string,
        input: DelegationRuntimeUpdateInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/executions/${encodeURIComponent(executionId)}/runtime-update`,
            body: input,
            signal: options.signal,
          },
          z.object({ updated: z.boolean() })
        )
      },
      restart(
        organizationId: string,
        executionId: string,
        input: RestartDelegationRuntimeInput = {},
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/executions/${encodeURIComponent(executionId)}/restart`,
            body: input,
            signal: options.signal,
          },
          z.object({
            restarted: z.literal(true),
            attemptNumber: z.number().int().positive(),
            previousRuntimeBindingId: z.string(),
          })
        )
      },
      bind(
        organizationId: string,
        executionId: string,
        input: DelegationRuntimeBindingInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/executions/${encodeURIComponent(executionId)}/runtime-binding`,
            body: input,
            signal: options.signal,
          },
          z.object({ bound: z.literal(true) })
        )
      },
      issue(
        organizationId: string,
        executionId: string,
        input: DelegationTokenIssueInput = {},
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/executions/${encodeURIComponent(executionId)}/delegation-tokens`,
            body: input,
            signal: options.signal,
          },
          delegationTokenSchema
        )
      },
      verify(
        organizationId: string,
        token: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/delegation-tokens/verify`,
            body: { token },
            signal: options.signal,
          },
          delegationTokenClaimsSchema
        )
      },
      revoke(
        organizationId: string,
        tokenId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/delegation-tokens/${encodeURIComponent(tokenId)}/revoke`,
            signal: options.signal,
          },
          z.object({ revoked: z.boolean() })
        )
      },
    },
    reports: {
      promote(
        organizationId: string,
        reportId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/reports/${encodeURIComponent(reportId)}/promote`,
            body: {},
            signal: options.signal,
          },
          docsApplyPatchResultSchema
        )
      },
      list(
        organizationId: string,
        query: ListExecutionReportsQuery & RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/reports${toReportListQueryString(query)}`,
            signal: query.signal,
          },
          executionReportSummaryListSchema
        )
      },
      listByRun(
        organizationId: string,
        runId: string,
        query: { limit?: number; startingAfter?: string } & RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/reports${toReportHistoryQueryString(query)}`,
            signal: query.signal,
          },
          executionReportSummaryListSchema
        )
      },
      retrieve(
        organizationId: string,
        reportId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/reports/${encodeURIComponent(reportId)}`,
            signal: options.signal,
          },
          executionReportSchema
        )
      },
      finalize(
        organizationId: string,
        reportId: string,
        input: FinalizeExecutionReportInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/reports/${encodeURIComponent(reportId)}/finalize`,
            body: input,
            signal: options.signal,
          },
          executionReportSchema
        )
      },
    },
    verifications,
    acceptanceCriteria,
    issueProjection: {
      forIssue(
        organizationId: string,
        issueRef: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/issues/${encodeURIComponent(issueRef)}/delivery-projection`,
            signal: options.signal,
          },
          issueDeliveryProjectionSchema
        )
      },
    },
    sessions: {
      recordAuthorization(
        organizationId: string,
        sessionId: string,
        input: AuthorizationRecord,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/harness-sessions/${encodeURIComponent(sessionId)}/authorization`,
            body: input,
            signal: options.signal,
          },
          sessionAuthorizationSchema
        )
      },
      currentAuthorization(
        organizationId: string,
        sessionId: string,
        issueId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/harness-sessions/${encodeURIComponent(sessionId)}/authorization`,
            query: { issueId },
            signal: options.signal,
          },
          sessionAuthorizationSchema
        )
      },
      createOrResume(
        organizationId: string,
        input: CreateHarnessSessionInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/harness-sessions`,
            body: input,
            signal: options.signal,
          },
          harnessSessionSchema
        )
      },
      retrieve(
        organizationId: string,
        sessionId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/harness-sessions/${encodeURIComponent(sessionId)}`,
            signal: options.signal,
          },
          harnessSessionSchema
        )
      },
      complete(
        organizationId: string,
        sessionId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/harness-sessions/${encodeURIComponent(sessionId)}/complete`,
            signal: options.signal,
          },
          harnessSessionSchema
        )
      },
    },
    captureRuntime: {
      createOrResumeSession(
        organizationId: string,
        input: CreateHarnessSessionInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/agent-artifacts/sessions`,
            body: input,
            signal: options.signal,
          },
          harnessSessionSchema
        )
      },
      completeSession(
        organizationId: string,
        sessionId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/agent-artifacts/sessions/${encodeURIComponent(sessionId)}/complete`,
            signal: options.signal,
          },
          harnessSessionSchema
        )
      },
      retrievePolicy(
        organizationId: string,
        projectId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/agent-artifacts/projects/${encodeURIComponent(projectId)}/policy`,
            signal: options.signal,
          },
          developmentTrackingPolicySchema
        )
      },
    },
    catalog: {
      usage(
        organizationId: string,
        kind: AiCatalogUsageKind,
        key: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/ai-catalog/usage/${kind}/${encodeURIComponent(key)}`,
            signal: options.signal,
          },
          aiCatalogUsageSummarySchema
        )
      },
      providerModels(
        organizationId: string,
        query: AiCatalogQuery & RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/ai-catalog/provider-models${toAiCatalogQueryString(query)}`,
            signal: query.signal,
          },
          aiProviderModelListSchema
        )
      },
      reconcileObservation(
        organizationId: string,
        id: string,
        body: AiObservationResolutionInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/ai-catalog/observations/${encodeURIComponent(id)}/reconcile`,
            body,
            signal: options.signal,
          },
          aiModelObservationSchema
        )
      },
      runtimeOptions(
        organizationId: string,
        query: AiCatalogQuery & {
          harness: string
          model: string
        } & RequestOptions
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/ai-catalog/runtime-options${toAiCatalogQueryString(query)}`,
            signal: query.signal,
          },
          aiRuntimeOptionsResolutionSchema
        )
      },
      providers(
        organizationId: string,
        query: AiCatalogQuery & RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/ai-catalog/providers${toAiCatalogQueryString(query)}`,
            signal: query.signal,
          },
          aiProviderListSchema
        )
      },
      provider(
        organizationId: string,
        key: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/ai-catalog/providers/${encodeURIComponent(key)}`,
            signal: options.signal,
          },
          aiProviderSchema
        )
      },
      harnesses(
        organizationId: string,
        query: AiCatalogQuery & RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/ai-catalog/harnesses${toAiCatalogQueryString(query)}`,
            signal: query.signal,
          },
          aiHarnessListSchema
        )
      },
      harness(
        organizationId: string,
        key: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/ai-catalog/harnesses/${encodeURIComponent(key)}`,
            signal: options.signal,
          },
          aiHarnessSchema
        )
      },
      models(
        organizationId: string,
        query: AiCatalogQuery & RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/ai-catalog/models${toAiCatalogQueryString(query)}`,
            signal: query.signal,
          },
          aiModelListSchema
        )
      },
      model(organizationId: string, key: string, options: RequestOptions = {}) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/ai-catalog/models/${encodeURIComponent(key)}`,
            signal: options.signal,
          },
          aiModelSchema
        )
      },
      modelPrices(
        organizationId: string,
        key: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/ai-catalog/models/${encodeURIComponent(key)}/prices`,
            signal: options.signal,
          },
          aiModelPriceListSchema
        )
      },
      modelPricesBatch(
        organizationId: string,
        modelKeys: readonly string[],
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/ai-catalog/model-prices?models=${encodeURIComponent(modelKeys.join(','))}`,
            signal: options.signal,
          },
          aiModelPricesByModelSchema
        )
      },
      routes(
        organizationId: string,
        query: AiCatalogQuery & RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/ai-catalog/routes${toAiCatalogQueryString(query)}`,
            signal: query.signal,
          },
          aiRouteListSchema
        )
      },
      route(organizationId: string, key: string, options: RequestOptions = {}) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/ai-catalog/routes/${encodeURIComponent(key)}`,
            signal: options.signal,
          },
          aiRouteSchema
        )
      },
      organizations(
        organizationId: string,
        query: AiCatalogQuery & RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/ai-catalog/organizations${toAiCatalogQueryString(query)}`,
            signal: query.signal,
          },
          aiOrganizationListSchema
        )
      },
      organization(
        organizationId: string,
        key: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/ai-catalog/organizations/${encodeURIComponent(key)}`,
            signal: options.signal,
          },
          aiOrganizationSchema
        )
      },
      harnessModels(
        organizationId: string,
        query: AiCatalogQuery & RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/ai-catalog/harness-models${toAiCatalogQueryString(query)}`,
            signal: query.signal,
          },
          aiHarnessModelListSchema
        )
      },
      harnessModel(
        organizationId: string,
        id: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/ai-catalog/harness-models/${encodeURIComponent(id)}`,
            signal: options.signal,
          },
          aiHarnessModelSchema
        )
      },
      observations(
        organizationId: string,
        query: AiCatalogQuery & RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/ai-catalog/observations${toAiCatalogQueryString(query)}`,
            signal: query.signal,
          },
          aiModelObservationListSchema
        )
      },
      harnessRoutes(organizationId: string, options: RequestOptions = {}) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/ai-catalog/harness-routes`,
            signal: options.signal,
          },
          aiHarnessRouteListSchema
        )
      },
      resolve(
        organizationId: string,
        input: ResolveAiAttributionInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/ai-catalog/resolve`,
            body: input,
            signal: options.signal,
          },
          resolvedAiAttributionSchema
        )
      },
      search(
        organizationId: string,
        query: AiCatalogSearchQuery & RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/ai-catalog/search${toAiCatalogSearchQueryString(query)}`,
            signal: query.signal,
          },
          aiCatalogSearchListSchema
        )
      },
      families(
        organizationId: string,
        query: AiCatalogFamiliesQuery & RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/ai-catalog/families${toAiCatalogFamiliesQueryString(query)}`,
            signal: query.signal,
          },
          aiCatalogFamilyListSchema
        )
      },
      family(
        organizationId: string,
        key: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/ai-catalog/families/${encodeURIComponent(key)}`,
            signal: options.signal,
          },
          aiCatalogFamilyDetailSchema
        )
      },
      developers(organizationId: string, query: RequestOptions = {}) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/ai-catalog/developers`,
            signal: query.signal,
          },
          aiCatalogDeveloperListSchema
        )
      },
      developer(
        organizationId: string,
        key: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/ai-catalog/developers/${encodeURIComponent(key)}`,
            signal: options.signal,
          },
          aiCatalogDeveloperDetailSchema
        )
      },
      lookupObservation(
        organizationId: string,
        id: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/ai-catalog/observations/${encodeURIComponent(id)}/lookup`,
            signal: options.signal,
          },
          aiObservationLookupResultSchema
        )
      },
      syncStatus(organizationId: string, options: RequestOptions = {}) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/ai-catalog/sync-status`,
            signal: options.signal,
          },
          aiCatalogSyncStatusSchema
        )
      },
      deprecations(organizationId: string, options: RequestOptions = {}) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/ai-catalog/deprecations`,
            signal: options.signal,
          },
          aiCatalogDeprecationListSchema
        )
      },
    },
    plans: {
      get(
        organizationId: string,
        issueRef: string,
        query: { includeBody?: boolean } & RequestOptions = {}
      ) {
        const search =
          query.includeBody === undefined
            ? ''
            : `?include_body=${query.includeBody ? 'true' : 'false'}`
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/issues/${encodeURIComponent(issueRef)}/plan${search}`,
            signal: query.signal,
          },
          issuePlanSchema
        )
      },
      upsert<T extends CreateIssuePlanInput>(
        organizationId: string,
        issueRef: string,
        input: T,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/issues/${encodeURIComponent(issueRef)}/plan`,
            body: input,
            signal: options.signal,
          },
          (input.dryRun
            ? planDryRunSchema
            : issuePlanSchema) as unknown as z.ZodType<
            T extends { dryRun: true } ? PlanDryRun : IssuePlan
          >
        )
      },
      history(
        organizationId: string,
        issueRef: string,
        query: { limit?: number } & RequestOptions = {}
      ) {
        const search = query.limit === undefined ? '' : `?limit=${query.limit}`
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/issues/${encodeURIComponent(issueRef)}/plan/history${search}`,
            signal: query.signal,
          },
          issuePlanRevisionListSchema
        )
      },
      getForRun(
        organizationId: string,
        runId: string,
        query: { includeBody?: boolean } & RequestOptions = {}
      ) {
        const search =
          query.includeBody === undefined
            ? ''
            : `?include_body=${query.includeBody ? 'true' : 'false'}`
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/plan${search}`,
            signal: query.signal,
          },
          issuePlanSchema
        )
      },
      upsertForRun<T extends Omit<CreateIssuePlanInput, 'runId'>>(
        organizationId: string,
        runId: string,
        input: T,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/plan`,
            body: input,
            signal: options.signal,
          },
          (input.dryRun
            ? planDryRunSchema
            : issuePlanSchema) as unknown as z.ZodType<
            T extends { dryRun: true } ? PlanDryRun : IssuePlan
          >
        )
      },
      historyForRun(
        organizationId: string,
        runId: string,
        query: { limit?: number } & RequestOptions = {}
      ) {
        const search = query.limit === undefined ? '' : `?limit=${query.limit}`
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/plan/history${search}`,
            signal: query.signal,
          },
          issuePlanRevisionListSchema
        )
      },
    },
    tasks: {
      listForIssue(
        organizationId: string,
        issueRef: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/issues/${encodeURIComponent(issueRef)}/tasks`,
            signal: options.signal,
          },
          runTaskListSchema
        )
      },
      createForIssue(
        organizationId: string,
        issueRef: string,
        input: CreateRunTaskInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/issues/${encodeURIComponent(issueRef)}/tasks`,
            body: input,
            signal: options.signal,
          },
          runTaskSchema
        )
      },
      list(
        organizationId: string,
        runId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/tasks`,
            signal: options.signal,
          },
          runTaskListSchema
        )
      },
      create(
        organizationId: string,
        runId: string,
        input: CreateRunTaskInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/tasks`,
            body: input,
            signal: options.signal,
          },
          runTaskSchema
        )
      },
      retrieve(
        organizationId: string,
        taskId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/tasks/${encodeURIComponent(taskId)}`,
            signal: options.signal,
          },
          runTaskSchema
        )
      },
      attempts(
        organizationId: string,
        taskId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/tasks/${encodeURIComponent(taskId)}/attempts`,
            signal: options.signal,
          },
          runTaskAttemptListSchema
        )
      },
      update(
        organizationId: string,
        taskId: string,
        input: UpdateRunTaskInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'PATCH',
            path: `${base(organizationId)}/tasks/${encodeURIComponent(taskId)}`,
            body: input,
            signal: options.signal,
          },
          runTaskSchema
        )
      },
      remove(
        organizationId: string,
        taskId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'DELETE',
            path: `${base(organizationId)}/tasks/${encodeURIComponent(taskId)}`,
            signal: options.signal,
          },
          runTaskDeletedSchema
        )
      },
    },
    attribution: {
      recordExecutionChange(
        organizationId: string,
        executionId: string,
        body: RecordExecutionChangeInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/executions/${encodeURIComponent(executionId)}/changes`,
            body,
            signal: options.signal,
          },
          executionChangeResultSchema
        )
      },
      recordCommit(
        organizationId: string,
        runId: string,
        body: RecordCommitInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/commits`,
            body,
            signal: options.signal,
          },
          commitRecordSchema
        )
      },
      get(
        organizationId: string,
        query: GetAttributionQuery,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/attribution`,
            query: query as Record<
              string,
              string | number | boolean | undefined
            >,
            signal: options.signal,
          },
          attributionSchema
        )
      },
    },
    usage: {
      retrieve(
        organizationId: string,
        executionId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/executions/${encodeURIComponent(executionId)}/usage`,
            signal: options.signal,
          },
          executionUsageReadSchema
        )
      },
      record(
        organizationId: string,
        executionId: string,
        body: RecordUsageInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/executions/${encodeURIComponent(executionId)}/usage`,
            body,
            signal: options.signal,
          },
          recordUsageResultSchema
        )
      },
      recordLimits(
        organizationId: string,
        body: RecordLimitSnapshotsInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/limit-snapshots`,
            body,
            signal: options.signal,
          },
          recordLimitSnapshotsResultSchema
        )
      },
      summary(
        organizationId: string,
        query: UsageSummaryQuery,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/usage/summary`,
            query: query as Record<
              string,
              string | number | boolean | undefined
            >,
            signal: options.signal,
          },
          usageSummarySchema
        )
      },
    },
    planImports: {
      create(
        organizationId: string,
        projectId: string,
        body: PlanImportInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/projects/${encodeURIComponent(projectId)}/plan-imports`,
            body,
            signal: options.signal,
            // Importing files performs multiple database writes and may include a cold start.
            timeoutMs: projectsApiLongTimeoutMs(
              Math.min(300_000, 60_000 + body.files.length * 5_000)
            ),
          },
          planImportResultSchema
        )
      },
    },
    planReconcile: {
      run(
        organizationId: string,
        projectId: string,
        body: PlanReconcileInput = {},
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/projects/${encodeURIComponent(projectId)}/plan-reconcile`,
            body,
            signal: options.signal,
          },
          planReconcileResultSchema
        )
      },
    },
    cleanupReceipts: {
      retrieve(
        organizationId: string,
        ref: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/cleanup-receipts/${encodeURIComponent(ref)}`,
            signal: options.signal,
          },
          cleanupReceiptSchema
        )
      },
      upsert(
        organizationId: string,
        runId: string,
        input: UpsertCleanupReceiptInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'PUT',
            path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/cleanup-receipt`,
            body: input,
            signal: options.signal,
          },
          cleanupReceiptSchema
        )
      },
    },
  }
}

export type DeliveryResource = ReturnType<typeof createDeliveryResource>
