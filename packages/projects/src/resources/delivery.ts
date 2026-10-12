import { request } from '../request'
import { z } from 'zod'
import type { PresenceFailureCode } from '../delivery-enums'
import {
  aiRuntimeOptionsResolutionSchema,
  aiModelObservationSchema,
  aiProviderModelListSchema,
  type AiObservationResolutionInput,
  aiCatalogUsageSummarySchema,
  type AiCatalogUsageKind,
} from '../ai-runtime'
import type { Runtime } from '../runtime'
import {
  activeDeliveryScopeListSchema,
  type ListActiveDeliveryScopesQuery,
} from '../active-delivery-scope'
import {
  activeDeliveryWorkListSchema,
  type ListActiveDeliveryWorkQuery,
  compactImplementationContextSchema,
  agentExecutionReportListSchema,
  agentExecutionReportSchema,
  agentExecutionReportSummaryListSchema,
  deliveryEventListSchema,
  type CreateAgentExecutionReportInput,
  type FinalizeAgentExecutionReportInput,
  type ListAgentExecutionReportsQuery,
} from '../delivery-provenance-types'
import {
  acceptanceCriterionListSchema,
  acceptanceCriterionSchema,
  agentExecutionListSchema,
  agentExecutionSchema,
  aiHarnessListSchema,
  aiHarnessModelListSchema,
  aiHarnessModelSchema,
  aiHarnessRouteListSchema,
  aiHarnessSchema,
  aiModelListSchema,
  aiModelObservationListSchema,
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
  implementationBriefContextSchema,
  implementationBriefListSchema,
  implementationBriefSchema,
  implementationContextSchema,
  implementationDecisionListSchema,
  implementationDecisionSchema,
  implementationDependencyListSchema,
  implementationDependencySchema,
  implementationHandoffSchema,
  implementationPlanRevisionListSchema,
  implementationPlanSchema,
  implementationRunListSchema,
  implementationRunPlanAdoptionListSchema,
  implementationRunSchema,
  implementationStepListSchema,
  implementationStepSchema,
  implementationTaskDeletedSchema,
  implementationTaskAttemptListSchema,
  implementationTaskListSchema,
  implementationTaskSchema,
  implementationTaskSyncResultSchema,
  projectRepositoryListSchema,
  projectRepositorySchema,
  repositoryListSchema,
  repositorySchema,
  verificationCheckListSchema,
  verificationCheckSchema,
  type CreateAcceptanceCriterionInput,
  type UpdateDevelopmentTrackingPolicyInput,
  type AgentArtifactCaptureInitInput,
  type AgentArtifactCaptureFinalizeInput,
  type AgentArtifactCaptureFailInput,
  type CreateAgentExecutionInput,
  type CreateHarnessSessionInput,
  type CreateImplementationBriefInput,
  type CreateImplementationDecisionInput,
  type CreateImplementationDependencyInput,
  type CreateImplementationPlanInput,
  type CreateImplementationRunInput,
  type CompleteImplementationRunInput,
  type CreateImplementationStepInput,
  type CreateImplementationTaskInput,
  type CreateRepositoryInput,
  type CreateVerificationCheckInput,
  type RequestOptions,
  type ResolveAiAttributionInput,
  type SubmitExecutionReportInput,
  type SyncImplementationTasksInput,
  type UpdateAcceptanceCriterionInput,
  type UpdateAgentExecutionInput,
  type UpdateImplementationBriefInput,
  type UpdateImplementationDecisionInput,
  type UpdateImplementationRunInput,
  type UpdateImplementationStepInput,
  type UpdateImplementationTaskInput,
  type UpdateRepositoryInput,
  type UpdateVerificationCheckInput,
} from '../types'

function base(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/delivery`
}

function joinFilter(value: string | string[]): string {
  return Array.isArray(value) ? value.join(',') : value
}

function toReportListQueryString(
  params?: ListAgentExecutionReportsQuery & RequestOptions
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
  if (params.outcome) search.set('outcome', joinFilter(params.outcome))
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

export function createDeliveryResource(runtime: Runtime) {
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
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/repositories/${encodeURIComponent(repositoryId)}/projects`,
          body: { projectId },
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
    list(
      organizationId: string,
      issueRef: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/issues/${encodeURIComponent(issueRef)}/runs`,
          signal: options.signal,
        },
        implementationRunListSchema
      )
    },
    create(
      organizationId: string,
      issueRef: string,
      input: CreateImplementationRunInput,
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
        implementationRunSchema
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
        implementationRunSchema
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
        implementationRunPlanAdoptionListSchema
      )
    },
    update(
      organizationId: string,
      runId: string,
      input: UpdateImplementationRunInput,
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
        implementationRunSchema
      )
    },
    complete(
      organizationId: string,
      runId: string,
      options: RequestOptions = {},
      input?: CompleteImplementationRunInput
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/complete`,
          body: input ?? {},
          signal: options.signal,
        },
        implementationRunSchema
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
        implementationContextSchema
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
        compactImplementationContextSchema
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
        implementationHandoffSchema
      )
    },
    activity(
      organizationId: string,
      runId: string,
      query: { limit?: number; startingAfter?: string } & RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/activity${toReportHistoryQueryString(query)}`,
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
        implementationStepListSchema
      )
    },
    create(
      organizationId: string,
      runId: string,
      input: CreateImplementationStepInput,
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
        implementationStepSchema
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
        implementationStepSchema
      )
    },
    update(
      organizationId: string,
      stepId: string,
      input: UpdateImplementationStepInput,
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
        implementationStepSchema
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
        implementationBriefListSchema
      )
    },
    create(
      organizationId: string,
      runId: string,
      input: CreateImplementationBriefInput,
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
        implementationBriefSchema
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
        implementationBriefSchema
      )
    },
    update(
      organizationId: string,
      briefId: string,
      input: UpdateImplementationBriefInput,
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
        implementationBriefSchema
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
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/briefs/${encodeURIComponent(briefId)}/context`,
          signal: options.signal,
        },
        implementationBriefContextSchema
      )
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
        implementationDependencyListSchema
      )
    },
    create(
      organizationId: string,
      runId: string,
      input: CreateImplementationDependencyInput,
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
        implementationDependencySchema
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

  const decisions = {
    list(organizationId: string, runId: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/decisions`,
          signal: options.signal,
        },
        implementationDecisionListSchema
      )
    },
    create(
      organizationId: string,
      runId: string,
      input: CreateImplementationDecisionInput,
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
        implementationDecisionSchema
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
        implementationDecisionSchema
      )
    },
    update(
      organizationId: string,
      decisionId: string,
      input: UpdateImplementationDecisionInput,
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
        implementationDecisionSchema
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
        agentExecutionListSchema
      )
    },
    create(
      organizationId: string,
      runId: string,
      input: CreateAgentExecutionInput,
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
        agentExecutionSchema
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
        agentExecutionSchema
      )
    },
    update(
      organizationId: string,
      executionId: string,
      input: UpdateAgentExecutionInput,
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
        agentExecutionSchema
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
        agentExecutionSchema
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
          agentExecutionReportListSchema
        )
      },
      create(
        organizationId: string,
        executionId: string,
        input: CreateAgentExecutionReportInput,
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
          agentExecutionReportSchema
        )
      },
    },
    accept(
      organizationId: string,
      executionId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/executions/${encodeURIComponent(executionId)}/accept`,
          signal: options.signal,
        },
        agentExecutionSchema
      )
    },
  }

  const verificationChecks = {
    list(organizationId: string, runId: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/verification-checks`,
          signal: options.signal,
        },
        verificationCheckListSchema
      )
    },
    create(
      organizationId: string,
      runId: string,
      input: CreateVerificationCheckInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/verification-checks`,
          body: input,
          signal: options.signal,
        },
        verificationCheckSchema
      )
    },
    retrieve(
      organizationId: string,
      checkId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/verification-checks/${encodeURIComponent(checkId)}`,
          signal: options.signal,
        },
        verificationCheckSchema
      )
    },
    update(
      organizationId: string,
      checkId: string,
      input: UpdateVerificationCheckInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${base(organizationId)}/verification-checks/${encodeURIComponent(checkId)}`,
          body: input,
          signal: options.signal,
        },
        verificationCheckSchema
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

  return {
    active: {
      list(
        organizationId: string,
        query: ListActiveDeliveryWorkQuery = {},
        options: RequestOptions = {}
      ) {
        const params = new URLSearchParams()
        if (query.issue) params.set('issue', query.issue)
        if (query.projectId) params.set('projectId', query.projectId)
        if (query.assigneeUserId)
          params.set('assigneeUserId', query.assigneeUserId)
        if (query.milestoneId) params.set('milestoneId', query.milestoneId)
        if (query.cycleId) params.set('cycleId', query.cycleId)
        if (query.liveOnly) params.set('liveOnly', 'true')
        if (query.limit !== undefined) params.set('limit', String(query.limit))
        if (query.startingAfter)
          params.set('starting_after', query.startingAfter)
        const suffix = params.size ? `?${params}` : ''
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/active${suffix}`,
            signal: options.signal,
          },
          activeDeliveryWorkListSchema
        )
      },
      scopes(
        organizationId: string,
        query: ListActiveDeliveryScopesQuery = {},
        options: RequestOptions = {}
      ) {
        const params = new URLSearchParams()
        if (query.projectId) params.set('projectId', query.projectId)
        if (query.limit !== undefined) params.set('limit', String(query.limit))
        if (query.includeAttention) params.set('includeAttention', 'true')
        if (query.liveDelivery) params.set('liveDelivery', 'true')
        const suffix = params.size ? `?${params}` : ''
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/active-scopes${suffix}`,
            signal: options.signal,
          },
          activeDeliveryScopeListSchema
        )
      },
    },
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
      adoptV2(
        organizationId: string,
        projectId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/projects/${encodeURIComponent(projectId)}/development-policy/adopt-version`,
            body: { policyVersion: 2 },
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
    runs,
    steps,
    briefs,
    dependencies,
    decisions,
    executions,
    delegation: {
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
      list(
        organizationId: string,
        query: ListAgentExecutionReportsQuery & RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${base(organizationId)}/reports${toReportListQueryString(query)}`,
            signal: query.signal,
          },
          agentExecutionReportSummaryListSchema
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
          agentExecutionReportSummaryListSchema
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
          agentExecutionReportSchema
        )
      },
      finalize(
        organizationId: string,
        reportId: string,
        input: FinalizeAgentExecutionReportInput,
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
          agentExecutionReportSchema
        )
      },
    },
    verificationChecks,
    acceptanceCriteria,
    sessions: {
      recordPresenceFailure(
        organizationId: string,
        sessionId: string,
        code: PresenceFailureCode,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/harness-sessions/${encodeURIComponent(sessionId)}/presence/failure`,
            body: { code },
            signal: options.signal,
          },
          z.object({ recorded: z.boolean() })
        )
      },
      beginPresence(
        organizationId: string,
        sessionId: string,
        executionId: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/harness-sessions/${encodeURIComponent(sessionId)}/presence/start`,
            body: { executionId },
            signal: options.signal,
          },
          z.object({ token: z.string() })
        )
      },
      renewPresence(
        organizationId: string,
        sessionId: string,
        token: string,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/harness-sessions/${encodeURIComponent(sessionId)}/presence`,
            body: { token },
            signal: options.signal,
          },
          z.object({ observedAt: z.number() })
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
          implementationPlanSchema
        )
      },
      upsert(
        organizationId: string,
        issueRef: string,
        input: CreateImplementationPlanInput,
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
          implementationPlanSchema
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
          implementationPlanRevisionListSchema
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
          implementationPlanSchema
        )
      },
      upsertForRun(
        organizationId: string,
        runId: string,
        input: Omit<CreateImplementationPlanInput, 'runId'>,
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
          implementationPlanSchema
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
          implementationPlanRevisionListSchema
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
          implementationTaskListSchema
        )
      },
      createForIssue(
        organizationId: string,
        issueRef: string,
        input: CreateImplementationTaskInput,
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
          implementationTaskSchema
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
          implementationTaskListSchema
        )
      },
      create(
        organizationId: string,
        runId: string,
        input: CreateImplementationTaskInput,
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
          implementationTaskSchema
        )
      },
      sync(
        organizationId: string,
        runId: string,
        input: SyncImplementationTasksInput,
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'POST',
            path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/tasks/sync`,
            body: input,
            signal: options.signal,
          },
          implementationTaskSyncResultSchema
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
          implementationTaskSchema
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
          implementationTaskAttemptListSchema
        )
      },
      update(
        organizationId: string,
        taskId: string,
        input: UpdateImplementationTaskInput,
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
          implementationTaskSchema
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
          implementationTaskDeletedSchema
        )
      },
    },
  }
}

export type DeliveryResource = ReturnType<typeof createDeliveryResource>
