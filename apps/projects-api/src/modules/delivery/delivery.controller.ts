import type { Request, Response } from 'express'
import { getSessionUserId } from '../../http/session-auth.js'

import { sendProjectsList, sendProjectsResult } from '../../http/result.js'
import * as activeService from './delivery.active-service.js'
import * as activeScopeService from './delivery.active-scope-service.js'
import { legacyDeliveryScope } from './delivery.scope-compatibility.js'
import * as contextService from './delivery.context-service.js'
import * as eventService from './delivery.event-service.js'
import * as issueProjectionService from './delivery.issue-projection-service.js'
import * as executionService from './delivery.execution-service.js'
import * as admissionService from './delivery.admission.service.js'
import * as attachService from './delivery.attach.service.js'
import * as delegationService from './delivery.delegation-service.js'
import * as reportService from './delivery.report-service.js'
import * as planService from './delivery.plan-service.js'
import * as planDocService from './delivery.plan-doc-service.js'
import * as policyService from './delivery.policy-service.js'
import {
  acceptExecutionBodySchema,
  attachExecutionBodySchema,
  createExecutionReportBodySchema,
  executionReportParamsSchema,
  finalizeExecutionReportBodySchema,
  listActivityQuerySchema,
  listActiveWorkQuerySchema,
  listActiveDeliveryScopesQuerySchema,
  listExecutionReportsQuerySchema,
  listReportHistoryQuerySchema,
  planHistoryQuerySchema,
  projectDevelopmentPolicyParamsSchema,
  planQuerySchema,
  upsertPlanBodySchema,
  briefParamsSchema,
  checkParamsSchema,
  createBriefBodySchema,
  createCheckBodySchema,
  createCriterionBodySchema,
  createDecisionBodySchema,
  createDependencyBodySchema,
  createExecutionBodySchema,
  createRepositoryBodySchema,
  createRunBodySchema,
  createStepBodySchema,
  criteriaIssueParamsSchema,
  criterionParamsSchema,
  decisionParamsSchema,
  delegationTokenParamsSchema,
  dependencyParamsSchema,
  executionParamsSchema,
  issueDelegationTokenBodySchema,
  issueRunsParamsSchema,
  linkRepositoryBodySchema,
  organizationParamsSchema,
  projectRepositoriesParamsSchema,
  repositoryParamsSchema,
  repositoryProjectParamsSchema,
  runIssueParamsSchema,
  runParamsSchema,
  stepParamsSchema,
  submitReportBodySchema,
  updateBriefBodySchema,
  updateCheckBodySchema,
  updateCriterionBodySchema,
  updateDecisionBodySchema,
  updateExecutionBodySchema,
  updateModuleStateBodySchema,
  updateRepositoryBodySchema,
  verifyDelegationTokenBodySchema,
  updateRunBodySchema,
  updateDevelopmentPolicyBodySchema,
  adoptTrackingPolicyVersionBodySchema,
  completeRunBodySchema,
  humanRunFinalizationSchema,
  operatorActorBodySchema,
  updateStepBodySchema,
} from './delivery.schemas.js'
import * as service from './delivery.service.js'
import { developmentResumeInputSchema } from '@876/projects/contracts'
import { resumeDevelopment as resume } from './development-resume.service.js'

export async function resumeDevelopment(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await resume(
      params.organizationId,
      developmentResumeInputSchema.parse(req.body)
    )
  )
}

export async function getDevelopmentPolicy(req: Request, res: Response) {
  const params = projectDevelopmentPolicyParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await policyService.getDevelopmentPolicy(
      params.organizationId,
      params.projectId
    )
  )
}

export async function updateDevelopmentPolicy(req: Request, res: Response) {
  const params = projectDevelopmentPolicyParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await policyService.updateDevelopmentPolicy(
      params.organizationId,
      params.projectId,
      updateDevelopmentPolicyBodySchema.parse(req.body)
    )
  )
}

export async function adoptTrackingPolicyVersion(req: Request, res: Response) {
  const params = projectDevelopmentPolicyParamsSchema.parse(req.params)
  const body = adoptTrackingPolicyVersionBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await policyService.adoptTrackingPolicyVersion(
      params.organizationId,
      params.projectId,
      body.policyVersion
    )
  )
}

export async function getModuleState(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.getModuleState(params.organizationId)
  )
}

export async function setModuleState(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const body = updateModuleStateBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.setModuleState(params.organizationId, body.isEnabled)
  )
}

export async function listRepositories(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await service.listRepositories(params.organizationId),
    `/v1/organizations/${params.organizationId}/delivery/repositories`
  )
}

export async function createRepository(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.createRepository(
      params.organizationId,
      createRepositoryBodySchema.parse(req.body)
    ),
    201
  )
}

export async function retrieveRepository(req: Request, res: Response) {
  const params = repositoryParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.retrieveRepository(params.organizationId, params.repositoryId)
  )
}

export async function updateRepository(req: Request, res: Response) {
  const params = repositoryParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.updateRepository(
      params.organizationId,
      params.repositoryId,
      updateRepositoryBodySchema.parse(req.body)
    )
  )
}

export async function deleteRepository(req: Request, res: Response) {
  const params = repositoryParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.deleteRepository(params.organizationId, params.repositoryId)
  )
}

export async function listProjectRepositories(req: Request, res: Response) {
  const params = projectRepositoriesParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await service.listProjectRepositories(
      params.organizationId,
      params.projectId
    ),
    `/v1/organizations/${params.organizationId}/delivery/projects/${params.projectId}/repositories`
  )
}

export async function linkProjectRepository(req: Request, res: Response) {
  const params = repositoryParamsSchema.parse(req.params)
  const body = linkRepositoryBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.linkProjectRepository(
      params.organizationId,
      params.repositoryId,
      body.projectId,
      body.rootPath
    ),
    201
  )
}

export async function unlinkProjectRepository(req: Request, res: Response) {
  const params = repositoryProjectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.unlinkProjectRepository(
      params.organizationId,
      params.repositoryId,
      params.projectId
    )
  )
}

export async function listRuns(req: Request, res: Response) {
  const params = issueRunsParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await service.listRuns(params.organizationId, params.issueRef),
    `/v1/organizations/${params.organizationId}/delivery/issues/${params.issueRef}/runs`
  )
}

export async function createRun(req: Request, res: Response) {
  const params = issueRunsParamsSchema.parse(req.params)
  const result = await service.createRun(
    params.organizationId,
    params.issueRef,
    createRunBodySchema.parse(req.body)
  )
  if (result.error !== null) return sendProjectsResult(res, result)
  return sendProjectsResult(
    res,
    { data: result.data.run, error: null },
    result.data.created ? 201 : 200
  )
}

export async function getIssueDeliveryProjection(req: Request, res: Response) {
  const params = issueRunsParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await issueProjectionService.getIssueDeliveryProjection(
      params.organizationId,
      params.issueRef
    )
  )
}

export async function retrieveRun(req: Request, res: Response) {
  const params = runParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.retrieveRun(params.organizationId, params.runId)
  )
}

export async function listRunPlanAdoptions(req: Request, res: Response) {
  const params = runParamsSchema.parse(req.params)
  const result = await service.listRunPlanAdoptions(
    params.organizationId,
    params.runId
  )
  return sendProjectsList(
    res,
    result,
    `/v1/organizations/${params.organizationId}/delivery/runs/${params.runId}/plan-adoptions`
  )
}

export async function updateRun(req: Request, res: Response) {
  const params = runParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.updateRun(
      params.organizationId,
      params.runId,
      updateRunBodySchema.parse(req.body)
    )
  )
}

export async function completeRun(req: Request, res: Response) {
  const params = runParamsSchema.parse(req.params)
  const body =
    req.body === undefined || req.body === null
      ? {}
      : completeRunBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.completeRun(
      params.organizationId,
      params.runId,
      body,
      getSessionUserId(res)
    )
  )
}

export async function getLifecycleDiagnostics(req: Request, res: Response) {
  const { getLifecycleDiagnostics: diagnose } =
    await import('./delivery.recovery-service.js')
  const { organizationId } = organizationParamsSchema.parse(req.params)
  return sendProjectsResult(res, await diagnose(organizationId))
}

export async function operatorFinalizeRun(req: Request, res: Response) {
  const params = runParamsSchema.parse(req.params)
  const { actorUserId, ...body } = humanRunFinalizationSchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.completeRun(
      params.organizationId,
      params.runId,
      body,
      actorUserId
    )
  )
}

export async function retryIssueLifecycle(req: Request, res: Response) {
  const { actorUserId } = operatorActorBodySchema.parse(req.body)
  const params = runParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.retryIssueLifecycle(
      params.organizationId,
      params.runId,
      actorUserId
    )
  )
}

export async function requestRunResume(req: Request, res: Response) {
  const { actorUserId } = operatorActorBodySchema.parse(req.body)
  const params = runParamsSchema.parse(req.params)
  const { requestRunResume: resume } =
    await import('./delivery.recovery-service.js')
  return sendProjectsResult(
    res,
    await resume(params.organizationId, params.runId, actorUserId)
  )
}

export async function getRunContext(req: Request, res: Response) {
  const params = runParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await contextService.getRunContext(params.organizationId, params.runId)
  )
}

export async function getCompactRunContext(req: Request, res: Response) {
  const params = runParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await contextService.getCompactRunContext(
      params.organizationId,
      params.runId
    )
  )
}

export async function getRunHandoff(req: Request, res: Response) {
  const params = runParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await contextService.getRunHandoff(params.organizationId, params.runId)
  )
}

export async function getRunActivity(req: Request, res: Response) {
  const params = runParamsSchema.parse(req.params)
  const query = listActivityQuerySchema.parse(req.query)
  return sendProjectsList(
    res,
    await eventService.listRunActivity(params.organizationId, params.runId, {
      limit: query.limit,
      ...(query.starting_after ? { startingAfter: query.starting_after } : {}),
    }),
    `/v1/organizations/${params.organizationId}/delivery/runs/${params.runId}/activity`
  )
}

export async function listSteps(req: Request, res: Response) {
  const params = runIssueParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await planService.listSteps(params.organizationId, params.runId),
    `/v1/organizations/${params.organizationId}/delivery/runs/${params.runId}/steps`
  )
}

export async function createStep(req: Request, res: Response) {
  const params = runIssueParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await planService.createStep(
      params.organizationId,
      params.runId,
      createStepBodySchema.parse(req.body)
    ),
    201
  )
}

export async function retrieveStep(req: Request, res: Response) {
  const params = stepParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await planService.retrieveStep(params.organizationId, params.stepId)
  )
}

export async function updateStep(req: Request, res: Response) {
  const params = stepParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await planService.updateStep(
      params.organizationId,
      params.stepId,
      updateStepBodySchema.parse(req.body)
    )
  )
}

export async function deleteStep(req: Request, res: Response) {
  const params = stepParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await planService.deleteStep(params.organizationId, params.stepId)
  )
}

export async function getPlan(req: Request, res: Response) {
  const params = runIssueParamsSchema.parse(req.params)
  const query = planQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await planDocService.getPlan(params.organizationId, params.runId, query)
  )
}

export async function getIssuePlan(req: Request, res: Response) {
  const params = issueRunsParamsSchema.parse(req.params)
  const query = planQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await planDocService.getIssuePlan(
      params.organizationId,
      params.issueRef,
      query
    )
  )
}

export async function upsertIssuePlan(req: Request, res: Response) {
  const params = issueRunsParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await planDocService.upsertIssuePlan(
      params.organizationId,
      params.issueRef,
      upsertPlanBodySchema.parse(req.body)
    ),
    201
  )
}

export async function listIssuePlanHistory(req: Request, res: Response) {
  const params = issueRunsParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await planDocService.listIssuePlanHistory(
      params.organizationId,
      params.issueRef,
      planHistoryQuerySchema.parse(req.query)
    ),
    `/v1/organizations/${params.organizationId}/delivery/issues/${params.issueRef}/plan/history`
  )
}

export async function upsertPlan(req: Request, res: Response) {
  const params = runIssueParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await planDocService.upsertPlan(
      params.organizationId,
      params.runId,
      upsertPlanBodySchema.parse(req.body)
    ),
    200
  )
}

export async function listPlanHistory(req: Request, res: Response) {
  const params = runIssueParamsSchema.parse(req.params)
  const query = planHistoryQuerySchema.parse(req.query)
  return sendProjectsList(
    res,
    await planDocService.listPlanHistory(
      params.organizationId,
      params.runId,
      query
    ),
    `/v1/organizations/${params.organizationId}/delivery/runs/${params.runId}/plan/history`
  )
}

export async function listBriefs(req: Request, res: Response) {
  const params = runIssueParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await planService.listBriefs(params.organizationId, params.runId),
    `/v1/organizations/${params.organizationId}/delivery/runs/${params.runId}/briefs`
  )
}

export async function createBrief(req: Request, res: Response) {
  const params = runIssueParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await planService.createBrief(
      params.organizationId,
      params.runId,
      createBriefBodySchema.parse(req.body)
    ),
    201
  )
}

export async function retrieveBrief(req: Request, res: Response) {
  const params = briefParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await planService.retrieveBrief(params.organizationId, params.briefId)
  )
}

export async function updateBrief(req: Request, res: Response) {
  const params = briefParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await planService.updateBrief(
      params.organizationId,
      params.briefId,
      updateBriefBodySchema.parse(req.body)
    )
  )
}

export async function deleteBrief(req: Request, res: Response) {
  const params = briefParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await planService.deleteBrief(params.organizationId, params.briefId)
  )
}

export async function getBriefContext(req: Request, res: Response) {
  const params = briefParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await contextService.getBriefContext(params.organizationId, params.briefId)
  )
}

export async function listDependencies(req: Request, res: Response) {
  const params = runIssueParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await planService.listDependencies(params.organizationId, params.runId),
    `/v1/organizations/${params.organizationId}/delivery/runs/${params.runId}/dependencies`
  )
}

export async function createDependency(req: Request, res: Response) {
  const params = runIssueParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await planService.createDependency(
      params.organizationId,
      params.runId,
      createDependencyBodySchema.parse(req.body)
    ),
    201
  )
}

export async function deleteDependency(req: Request, res: Response) {
  const params = dependencyParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await planService.deleteDependency(
      params.organizationId,
      params.dependencyId
    )
  )
}

export async function listDecisions(req: Request, res: Response) {
  const params = runIssueParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await planService.listDecisions(params.organizationId, params.runId),
    `/v1/organizations/${params.organizationId}/delivery/runs/${params.runId}/decisions`
  )
}

export async function createDecision(req: Request, res: Response) {
  const params = runIssueParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await planService.createDecision(
      params.organizationId,
      params.runId,
      createDecisionBodySchema.parse(req.body)
    ),
    201
  )
}

export async function retrieveDecision(req: Request, res: Response) {
  const params = decisionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await planService.retrieveDecision(params.organizationId, params.decisionId)
  )
}

export async function updateDecision(req: Request, res: Response) {
  const params = decisionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await planService.updateDecision(
      params.organizationId,
      params.decisionId,
      updateDecisionBodySchema.parse(req.body)
    )
  )
}

export async function listExecutions(req: Request, res: Response) {
  const params = runIssueParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await executionService.listExecutions(params.organizationId, params.runId),
    `/v1/organizations/${params.organizationId}/delivery/runs/${params.runId}/executions`
  )
}

export async function createExecution(req: Request, res: Response) {
  const params = runIssueParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await executionService.createExecution(
      params.organizationId,
      params.runId,
      createExecutionBodySchema.parse(req.body)
    ),
    201
  )
}

export async function retrieveExecution(req: Request, res: Response) {
  const params = executionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await executionService.retrieveExecution(
      params.organizationId,
      params.executionId
    )
  )
}

export async function readExecutionAdmission(req: Request, res: Response) {
  const params = executionParamsSchema.parse(req.params)
  const tenant = await service.resolveEnabledTenant(params.organizationId)
  if (tenant.error !== null) return sendProjectsResult(res, tenant)
  return sendProjectsResult(
    res,
    await admissionService.deriveExecutionAdmission(
      tenant.data.id,
      params.executionId
    )
  )
}

export async function attachExecutionNativeSession(
  req: Request,
  res: Response
) {
  const params = executionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await attachService.attachExecutionNativeSession(
      params.organizationId,
      params.executionId,
      attachExecutionBodySchema.parse(req.body)
    )
  )
}

export async function updateExecution(req: Request, res: Response) {
  const params = executionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await executionService.updateExecution(
      params.organizationId,
      params.executionId,
      updateExecutionBodySchema.parse(req.body)
    )
  )
}

export async function issueDelegationToken(req: Request, res: Response) {
  const params = executionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await delegationService.issueDelegationToken(
      params.organizationId,
      params.executionId,
      issueDelegationTokenBodySchema.parse(req.body ?? {})
    ),
    201
  )
}

export async function verifyDelegationToken(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await delegationService.verifyDelegationToken(
      params.organizationId,
      verifyDelegationTokenBodySchema.parse(req.body).token
    )
  )
}

export async function revokeDelegationToken(req: Request, res: Response) {
  const params = delegationTokenParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await delegationService.revokeDelegationToken(
      params.organizationId,
      params.tokenId
    )
  )
}

export async function purgeExpiredDelegationTokens(
  req: Request,
  res: Response
) {
  const params = organizationParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await delegationService.purgeExpiredDelegationTokens(params.organizationId)
  )
}

export async function submitExecutionReport(req: Request, res: Response) {
  const params = executionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await executionService.submitExecutionReport(
      params.organizationId,
      params.executionId,
      submitReportBodySchema.parse(req.body)
    )
  )
}

export async function acceptExecution(req: Request, res: Response) {
  const params = executionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await executionService.acceptExecution(
      params.organizationId,
      params.executionId,
      acceptExecutionBodySchema.parse(req.body ?? {})
    )
  )
}

export async function listExecutionReports(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await reportService.listExecutionReports(
      params.organizationId,
      listExecutionReportsQuerySchema.parse(req.query)
    ),
    `/v1/organizations/${params.organizationId}/delivery/reports`
  )
}

export async function listReportsByRun(req: Request, res: Response) {
  const params = runParamsSchema.parse(req.params)
  const query = listReportHistoryQuerySchema.parse(req.query)
  return sendProjectsList(
    res,
    await reportService.listReportsByRun(params.organizationId, params.runId, {
      limit: query.limit,
      startingAfter: query.starting_after,
    }),
    `/v1/organizations/${params.organizationId}/delivery/runs/${params.runId}/reports`
  )
}

export async function listReportsByExecution(req: Request, res: Response) {
  const params = executionParamsSchema.parse(req.params)
  const query = listReportHistoryQuerySchema.parse(req.query)
  return sendProjectsList(
    res,
    await reportService.listReportsByExecution(
      params.organizationId,
      params.executionId,
      {
        limit: query.limit,
        startingAfter: query.starting_after,
      }
    ),
    `/v1/organizations/${params.organizationId}/delivery/executions/${params.executionId}/reports`
  )
}

export async function createExecutionReport(req: Request, res: Response) {
  const params = executionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await reportService.createExecutionReport(
      params.organizationId,
      params.executionId,
      createExecutionReportBodySchema.parse(req.body)
    ),
    201
  )
}

export async function retrieveExecutionReport(req: Request, res: Response) {
  const params = executionReportParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await reportService.retrieveExecutionReport(
      params.organizationId,
      params.reportId
    )
  )
}

export async function finalizeExecutionReport(req: Request, res: Response) {
  const params = executionReportParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await reportService.finalizeExecutionReport(
      params.organizationId,
      params.reportId,
      finalizeExecutionReportBodySchema.parse(req.body)
    )
  )
}

export async function listChecks(req: Request, res: Response) {
  const params = runIssueParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await executionService.listChecks(params.organizationId, params.runId),
    `/v1/organizations/${params.organizationId}/delivery/runs/${params.runId}/verifications`
  )
}

export async function createCheck(req: Request, res: Response) {
  const params = runIssueParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await executionService.createCheck(
      params.organizationId,
      params.runId,
      createCheckBodySchema.parse(req.body)
    ),
    201
  )
}

export async function retrieveCheck(req: Request, res: Response) {
  const params = checkParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await executionService.retrieveCheck(params.organizationId, params.checkId)
  )
}

export async function updateCheck(req: Request, res: Response) {
  const params = checkParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await executionService.updateCheck(
      params.organizationId,
      params.checkId,
      updateCheckBodySchema.parse(req.body)
    )
  )
}

export async function listCriteria(req: Request, res: Response) {
  const params = criteriaIssueParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await service.listCriteria(params.organizationId, params.issueRef),
    `/v1/organizations/${params.organizationId}/delivery/issues/${params.issueRef}/acceptance-criteria`
  )
}

export async function createCriterion(req: Request, res: Response) {
  const params = criteriaIssueParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.createCriterion(
      params.organizationId,
      params.issueRef,
      createCriterionBodySchema.parse(req.body)
    ),
    201
  )
}

export async function retrieveCriterion(req: Request, res: Response) {
  const params = criterionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.retrieveCriterion(params.organizationId, params.criterionId)
  )
}

export async function updateCriterion(req: Request, res: Response) {
  const params = criterionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.updateCriterion(
      params.organizationId,
      params.criterionId,
      updateCriterionBodySchema.parse(req.body)
    )
  )
}

export async function deleteCriterion(req: Request, res: Response) {
  const params = criterionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.deleteCriterion(params.organizationId, params.criterionId)
  )
}

export async function listActiveWork(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await activeService.listActiveWork(
      params.organizationId,
      listActiveWorkQuerySchema.parse(req.query)
    ),
    `/v1/organizations/${params.organizationId}/delivery/active`
  )
}

export async function listActiveDeliveryScopes(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = listActiveDeliveryScopesQuerySchema.parse(req.query)
  const result = await activeScopeService.listActiveDeliveryScopes(
    params.organizationId,
    query
  )
  const wireResult = result.data
    ? {
        ...result,
        data: {
          ...result.data,
          items: query.liveDelivery
            ? result.data.items
            : result.data.items.map(legacyDeliveryScope),
        },
      }
    : result
  // Older SDKs validate strict list objects. Only opted-in readers get the clock.
  if (wireResult.data && req.get('x-projects-projection-clock') !== 'true')
    delete wireResult.data.generatedAt
  return sendProjectsList(
    res,
    wireResult,
    `/v1/organizations/${params.organizationId}/delivery/active-scopes`
  )
}
