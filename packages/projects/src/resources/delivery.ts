import { request } from '../request'
import type { Runtime } from '../runtime'
import {
  activeDeliveryWorkListSchema,
  type ListActiveDeliveryWorkQuery,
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
  deletedSchema,
  deliveryModuleStateSchema,
  implementationBriefContextSchema,
  implementationBriefListSchema,
  implementationBriefSchema,
  implementationContextSchema,
  implementationDecisionListSchema,
  implementationDecisionSchema,
  implementationDependencyListSchema,
  implementationDependencySchema,
  implementationHandoffSchema,
  implementationRunListSchema,
  implementationRunSchema,
  implementationStepListSchema,
  implementationStepSchema,
  projectRepositoryListSchema,
  projectRepositorySchema,
  repositoryListSchema,
  repositorySchema,
  verificationCheckListSchema,
  verificationCheckSchema,
  type CreateAcceptanceCriterionInput,
  type CreateAgentExecutionInput,
  type CreateImplementationBriefInput,
  type CreateImplementationDecisionInput,
  type CreateImplementationDependencyInput,
  type CreateImplementationRunInput,
  type CreateImplementationStepInput,
  type CreateRepositoryInput,
  type CreateVerificationCheckInput,
  type RequestOptions,
  type SubmitExecutionReportInput,
  type UpdateAcceptanceCriterionInput,
  type UpdateAgentExecutionInput,
  type UpdateImplementationBriefInput,
  type UpdateImplementationDecisionInput,
  type UpdateImplementationRunInput,
  type UpdateImplementationStepInput,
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
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/complete`,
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
        if (query.projectId) params.set('projectId', query.projectId)
        if (query.assigneeUserId)
          params.set('assigneeUserId', query.assigneeUserId)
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
    repositories,
    runs,
    steps,
    briefs,
    dependencies,
    decisions,
    executions,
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
  }
}

export type DeliveryResource = ReturnType<typeof createDeliveryResource>
