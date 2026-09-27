import { request } from '../request'
import type { Runtime } from '../runtime'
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

export function createDeliveryResource(runtime: Runtime) {
  const repositories = {
    list(organizationId: string, options: RequestOptions = {}) {
      return request(
        runtime,
        { method: 'GET', path: `${base(organizationId)}/repositories`, signal: options.signal },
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
    retrieve(organizationId: string, repositoryId: string, options: RequestOptions = {}) {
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
    listByProject(organizationId: string, projectId: string, options: RequestOptions = {}) {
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
    list(organizationId: string, issueRef: string, options: RequestOptions = {}) {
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
    retrieve(organizationId: string, runId: string, options: RequestOptions = {}) {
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
    complete(organizationId: string, runId: string, options: RequestOptions = {}) {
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
    context(organizationId: string, runId: string, options: RequestOptions = {}) {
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
    handoff(organizationId: string, runId: string, options: RequestOptions = {}) {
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
    retrieve(organizationId: string, stepId: string, options: RequestOptions = {}) {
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
    delete(organizationId: string, stepId: string, options: RequestOptions = {}) {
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
    retrieve(organizationId: string, briefId: string, options: RequestOptions = {}) {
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
    delete(organizationId: string, briefId: string, options: RequestOptions = {}) {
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
    context(organizationId: string, briefId: string, options: RequestOptions = {}) {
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
    delete(organizationId: string, dependencyId: string, options: RequestOptions = {}) {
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
    retrieve(organizationId: string, decisionId: string, options: RequestOptions = {}) {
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
    retrieve(organizationId: string, executionId: string, options: RequestOptions = {}) {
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
    accept(organizationId: string, executionId: string, options: RequestOptions = {}) {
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
    retrieve(organizationId: string, checkId: string, options: RequestOptions = {}) {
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
    list(organizationId: string, issueRef: string, options: RequestOptions = {}) {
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
    retrieve(organizationId: string, criterionId: string, options: RequestOptions = {}) {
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
    delete(organizationId: string, criterionId: string, options: RequestOptions = {}) {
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
    moduleState: {
      retrieve(organizationId: string, options: RequestOptions = {}) {
        return request(
          runtime,
          { method: 'GET', path: `${base(organizationId)}/module-state`, signal: options.signal },
          deliveryModuleStateSchema
        )
      },
      update(organizationId: string, isEnabled: boolean, options: RequestOptions = {}) {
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
    verificationChecks,
    acceptanceCriteria,
  }
}

export type DeliveryResource = ReturnType<typeof createDeliveryResource>
