import { recordExternalExecutionSchema } from '@876/projects/contracts'
import { canReadIssueForRequest } from '../issues/issue-team-authorization.js'
import { providers } from '../../providers/index.js'
import {
  decisionInboxQuerySchema,
  listProjectDecisions as listProjectDecisionsService,
} from './delivery.decision-inbox.js'
import type { Request, Response } from 'express'
import { isOperatorRead } from '../../http/authority.js'
import { z } from 'zod'
import {
  workflowTemplateSchema,
  decisionReferenceInputSchema,
  decisionReferenceRemoveSchema,
  decisionTargetTypeSchema,
  decisionRelationSchema,
  executionPolicyEligibilityBodySchema,
  launchRecipeInputSchema,
} from '@876/projects/contracts'
import { applyWorkflow } from './delivery.workflow-service.js'
import { promoteExecutionReport } from './delivery.report-promotion-service.js'
import {
  getActorUserId,
  getSessionPrincipal,
  getSessionUserId,
  resolveRunCreatorUserId,
} from '../../http/session-auth.js'

import {
  parseRequestInput,
  sendProjectsError,
  sendProjectsList,
  sendProjectsResult,
} from '../../http/result.js'
import * as contextService from './delivery.context-service.js'
import { findPlanProjectId } from '../plans/index.js'
import * as autoCloseService from './delivery.run-auto-close.js'
import { admitRunCompletion, callerSessionIds } from './delivery.run-closer.js'
import * as eventService from './delivery.event-service.js'
import * as issueProjectionService from './delivery.issue-projection-service.js'
import * as executionService from './delivery.execution-service.js'
import * as executionPolicyService from './delivery.execution-policy-service.js'
import * as delegationService from './delivery.delegation-service.js'
import * as runtimeService from './delivery.runtime-service.js'
import * as accessService from './delivery.access-service.js'
import { isWorkspaceAdmin } from '../../platform/workspace-membership.js'
import * as reportService from './delivery.report-service.js'
import * as planService from './delivery.plan-service.js'
import * as phaseService from './delivery.phase-service.js'
import * as workContextService from './delivery.work-context-service.js'
import * as planDocService from './delivery.plan-doc-service.js'
import * as policyService from './delivery.policy-service.js'
import * as managedDelegationService from './delivery.managed-delegation-service.js'
import * as routeHealthService from './delivery.route-health-service.js'
import * as noticeService from './delivery.notice-service.js'
import * as decisionReferencesService from './delivery.decision-references.js'
import * as decisionInsightsService from './delivery.decision-insights.js'
import * as attributionService from './delivery.attribution.js'
import { importPlanningFolder } from './delivery.plan-import.js'
import { reconcileProjectPlans } from './delivery.plan-reconcile.js'
import * as approvalService from './delivery.plan-approval.js'
import {
  planImportInputSchema,
  planReconcileInputSchema,
  recordLimitSnapshotsInputSchema,
  recordUsageInputSchema,
  usageSummaryQuerySchema,
} from '@876/projects'
import * as usageService from './delivery.usage.js'
import { recordUsage as recordUsageService } from './delivery.usage-records.js'
import {
  acceptExecutionBodySchema,
  attachExecutionBodySchema,
  createExecutionReportBodySchema,
  executionReportParamsSchema,
  finalizeExecutionReportBodySchema,
  listActivityQuerySchema,
  listExecutionReportsQuerySchema,
  listReportHistoryQuerySchema,
  planHistoryQuerySchema,
  projectDevelopmentPolicyParamsSchema,
  planQuerySchema,
  upsertPlanBodySchema,
  briefParamsSchema,
  joinBriefAttemptBodySchema,
  checkParamsSchema,
  createBriefBodySchema,
  createCheckBodySchema,
  createCriterionBodySchema,
  createDecisionBodySchema,
  createScopedDecisionBodySchema,
  createDelegationBodySchema,
  listDelegationsQuerySchema,
  listNoticesQuerySchema,
  markNoticesSeenBodySchema,
  upsertRouteHealthBodySchema,
  phaseBriefsQuerySchema,
  workContextQuerySchema,
  orgParamsSchema,
  claimCoordinatorBodySchema,
  phaseParamsSchema,
  planDecisionParamsSchema,
  goalApprovalParamsSchema,
  approvalParamsSchema,
  recordApprovalBodySchema,
  planDecisionNumberParamsSchema,
  projectDecisionNumberParamsSchema,
  projectDecisionNumberQuerySchema,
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
  bindDelegationRuntimeBodySchema,
  restartDelegationRuntimeBodySchema,
  updateDelegationRuntimeBodySchema,
  createAccessRequestBodySchema,
  decideAccessRequestBodySchema,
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
  createBriefNoteBodySchema,
  briefNotesQuerySchema,
  updateCheckBodySchema,
  updateCriterionBodySchema,
  updateDecisionBodySchema,
  updateExecutionBodySchema,
  updateModuleStateBodySchema,
  updateRepositoryBodySchema,
  verifyDelegationTokenBodySchema,
  refreshDelegationTokenBodySchema,
  updateRunBodySchema,
  updateDevelopmentPolicyBodySchema,
  closeFinishedRunsBodySchema,
  completeRunBodySchema,
  humanRunFinalizationSchema,
  operatorActorBodySchema,
  updateStepBodySchema,
  listChecksQuerySchema,
  listRunsQuerySchema,
  cleanupReceiptParamsSchema,
  upsertCleanupReceiptBodySchema,
  runFinalizeBodySchema,
} from './delivery.schemas.js'
import * as service from './delivery.service.js'
import { listOrganizationRuns as listOrganizationRunsService } from './delivery.run-list.js'
import { finalizeRun as finalizeRunService } from './delivery.run-finalize.js'
import { isAgentCaller } from './delivery.decision-approval.js'
import { prisma } from '../../db/index.js'
import * as tenants from '../tenants/index.js'
import {
  moneyViewerOf,
  canReadSharedScope,
  getRequestProjectAccessScope,
  isEffectiveAdmin,
  isPlainService,
  projectWriteCheck,
  resolveProjectActor,
} from '../software/project-access.js'
import {
  attemptQuestion,
  parentQuestion,
  personProof,
} from '../agent-sessions/agent-session.access.js'

export async function applyRunWorkflow(req: Request, res: Response) {
  const params = runParamsSchema.parse(req.params)
  const body = z
    .strictObject({ template: workflowTemplateSchema })
    .parse(req.body)
  const result = await applyWorkflow(
    params.organizationId,
    params.runId,
    body.template
  )
  return sendProjectsResult(res, result)
}

export async function promoteReport(req: Request, res: Response) {
  const params = executionReportParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await promoteExecutionReport(params.organizationId, params.reportId)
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
  const { limit } = z
    .object({ limit: z.coerce.number().int().min(1).max(100).optional() })
    .parse(req.query)
  const result = await service.listRuns(
    params.organizationId,
    params.issueRef,
    isOperatorRead(req, res) ? 'operator' : 'product',
    limit === undefined ? undefined : limit + 1
  )
  return sendProjectsList(
    res,
    result.error || limit === undefined
      ? result
      : {
          data: {
            items: result.data.slice(0, limit),
            hasMore: result.data.length > limit,
          },
          error: null,
        },
    `/v1/organizations/${params.organizationId}/delivery/issues/${params.issueRef}/runs`
  )
}

/** Runs of every project the caller may read. */
export async function listOrganizationRuns(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const scope = getRequestProjectAccessScope(res)
  return sendProjectsList(
    res,
    await listOrganizationRunsService(
      params.organizationId,
      listRunsQuerySchema.parse(req.query),
      // A missing scope reads nothing.
      scope?.unrestricted ? undefined : [...(scope?.readableIds ?? [])]
    ),
    `/v1/organizations/${params.organizationId}/delivery/runs`
  )
}

export async function createRun(req: Request, res: Response) {
  const params = issueRunsParamsSchema.parse(req.params)
  const parsed = createRunBodySchema.parse(req.body)
  const actorUserId = await resolveRunCreatorUserId(req, res)
  // A delegated caller inherits its recorded Run identity, never a body override.
  const createdByUserId =
    actorUserId ??
    (res.locals.projectsAuth?.role === 'service' &&
    !res.locals.projectsDelegation
      ? (parsed.createdByUserId ?? null)
      : null)
  const result = await service.createRun(
    params.organizationId,
    params.issueRef,
    {
      ...parsed,
      createdByUserId,
    }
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
    await service.retrieveRun(
      params.organizationId,
      params.runId,
      isOperatorRead(req, res) ? 'operator' : 'product'
    )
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
  const humanUserId = getSessionUserId(res)
  if (!humanUserId) {
    const admission = await admitRunCompletion({
      organizationId: params.organizationId,
      runId: params.runId,
      finalizingExecutionId: body.finalizingExecutionId,
      callerIds: callerSessionIds(req, res),
      requestUserId:
        res.locals.projectsAuth?.userId ?? getActorUserId(req, res),
    })
    if (admission.error)
      return sendProjectsResult(res, { data: null, error: admission.error })
    if (admission.closedByExecutionId) {
      // The caller is not on the Run, so there is no root of it to finalize.
      const { finalizingExecutionId: _caller, ...closing } = body
      return sendProjectsResult(
        res,
        await service.completeRun(
          params.organizationId,
          params.runId,
          closing,
          null,
          false,
          undefined,
          true,
          admission.closedByExecutionId
        )
      )
    }
  }
  return sendProjectsResult(
    res,
    await service.completeRun(
      params.organizationId,
      params.runId,
      body,
      humanUserId
    )
  )
}

/** Only an organization admin or a service credential may close Runs in bulk. */
export async function closeFinishedRuns(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const actor = await resolveProjectActor(req, res)
  if (!isPlainService(actor) && !isEffectiveAdmin(actor))
    return sendProjectsError(res, 'projects/forbidden')
  return sendProjectsResult(
    res,
    await autoCloseService.closeFinishedRuns(
      params.organizationId,
      closeFinishedRunsBodySchema.parse(req.body ?? {})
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
      ...(query.kind ? { kind: query.kind } : {}),
      ...(query.actor ? { actor: query.actor } : {}),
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
      updateBriefBodySchema.parse(req.body),
      { actorUserId: actorUserId(req, res) }
    )
  )
}

export async function listBriefRevisions(req: Request, res: Response) {
  const params = briefParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await planService.listBriefRevisions(params.organizationId, params.briefId),
    `/v1/organizations/${params.organizationId}/delivery/briefs/${params.briefId}/revisions`
  )
}

export async function listBriefAttempts(req: Request, res: Response) {
  const params = briefParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await planService.listBriefAttempts(params.organizationId, params.briefId),
    `/v1/organizations/${params.organizationId}/delivery/briefs/${params.briefId}/executions`
  )
}

export async function listBriefNotes(req: Request, res: Response) {
  const params = briefParamsSchema.parse(req.params)
  const query = briefNotesQuerySchema.parse(req.query)
  return sendProjectsList(
    res,
    await planService.listBriefNotes(
      params.organizationId,
      params.briefId,
      query.limit
    ),
    `/v1/organizations/${params.organizationId}/delivery/briefs/${params.briefId}/notes`
  )
}

export async function createBriefNote(req: Request, res: Response) {
  const params = briefParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await planService.addBriefNote(
      params.organizationId,
      params.briefId,
      createBriefNoteBodySchema.parse(req.body),
      { actorUserId: actorUserId(req, res) }
    ),
    201
  )
}

export async function resolveBriefNote(req: Request, res: Response) {
  const params = briefParamsSchema
    .extend({ noteId: z.string().trim().min(1).max(320) })
    .parse(req.params)
  return sendProjectsResult(
    res,
    await planService.resolveBriefNote(
      params.organizationId,
      params.briefId,
      params.noteId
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
  const query = z
    .object({
      executionId: z.string().min(1).optional(),
      correction: z.string().min(1).optional(),
    })
    .parse(req.query)
  return sendProjectsResult(
    res,
    await contextService.getBriefContext(
      params.organizationId,
      params.briefId,
      query
    )
  )
}

export async function joinBriefAttempt(req: Request, res: Response) {
  const params = briefParamsSchema.parse(req.params)
  const body =
    req.body === undefined || req.body === null
      ? joinBriefAttemptBodySchema.parse({})
      : joinBriefAttemptBodySchema.parse(req.body)
  const result = await executionService.joinBriefAttempt(
    params.organizationId,
    params.briefId,
    {
      ...body,
      proof: await personProof(req, res, params.organizationId),
      askParent: parentQuestion(
        req,
        res,
        params.organizationId,
        params.briefId
      ),
      askSession: attemptQuestion(req, res, params.organizationId),
    }
  )
  return sendProjectsResult(
    res,
    result,
    !result.error && result.data.created ? 201 : 200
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

export async function listProjectDecisions(req: Request, res: Response) {
  const params = projectDevelopmentPolicyParamsSchema.parse(req.params)
  const query = decisionInboxQuerySchema.parse(req.query)
  return sendProjectsList(
    res,
    await listProjectDecisionsService(
      params.organizationId,
      params.projectId,
      query
    ),
    `/v1/organizations/${params.organizationId}/delivery/projects/${params.projectId}/decisions`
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

const agentCaller = (req: Request, res: Response) =>
  isAgentCaller((name) => req.header(name), res.locals)

const actorUserId = (req: Request, res: Response) => getActorUserId(req, res)

export async function createDecision(req: Request, res: Response) {
  const params = runIssueParamsSchema.parse(req.params)
  const verifiedPersonId = getSessionUserId(res)
  return sendProjectsResult(
    res,
    await planService.createDecision(
      params.organizationId,
      params.runId,
      createDecisionBodySchema.parse(req.body),
      {
        agentCaller: agentCaller(req, res),
        // Only the server-verified person; `x-actor-user-id` proves nothing.
        actorUserId: verifiedPersonId,
        verifiedPersonId,
      }
    ),
    201
  )
}

export async function listPlanDecisions(req: Request, res: Response) {
  const params = planDecisionParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await phaseService.listScopedDecisions(params.organizationId, {
      planId: params.planId,
    }),
    `/v1/organizations/${params.organizationId}/delivery/plans/${params.planId}/decisions`
  )
}

export async function createPlanDecision(req: Request, res: Response) {
  const params = planDecisionParamsSchema.parse(req.params)
  const verifiedPersonId = getSessionUserId(res)
  return sendProjectsResult(
    res,
    await phaseService.createScopedDecision(
      params.organizationId,
      { planId: params.planId },
      createScopedDecisionBodySchema.parse(req.body),
      {
        agentCaller: agentCaller(req, res),
        // Only the server-verified person; `x-actor-user-id` proves nothing.
        actorUserId: verifiedPersonId,
        verifiedPersonId,
      }
    ),
    201
  )
}

export async function listPhaseDecisions(req: Request, res: Response) {
  const params = phaseParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await phaseService.listScopedDecisions(params.organizationId, {
      phaseId: params.phaseId,
    }),
    `/v1/organizations/${params.organizationId}/delivery/phases/${params.phaseId}/decisions`
  )
}

export async function createPhaseDecision(req: Request, res: Response) {
  const params = phaseParamsSchema.parse(req.params)
  const verifiedPersonId = getSessionUserId(res)
  return sendProjectsResult(
    res,
    await phaseService.createScopedDecision(
      params.organizationId,
      { phaseId: params.phaseId },
      createScopedDecisionBodySchema.parse(req.body),
      {
        agentCaller: agentCaller(req, res),
        // Only the server-verified person; `x-actor-user-id` proves nothing.
        actorUserId: verifiedPersonId,
        verifiedPersonId,
      }
    ),
    201
  )
}

export async function listPhaseBriefs(req: Request, res: Response) {
  const params = phaseParamsSchema.parse(req.params)
  const query = phaseBriefsQuerySchema.parse(req.query)
  return sendProjectsList(
    res,
    await phaseService.listPhaseBriefs(params.organizationId, params.phaseId, {
      current: query.current,
    }),
    `/v1/organizations/${params.organizationId}/delivery/phases/${params.phaseId}/briefs`
  )
}

export async function createPhaseBrief(req: Request, res: Response) {
  const params = phaseParamsSchema.parse(req.params)
  const parsed = createBriefBodySchema.parse(req.body)
  const { phaseId: _ignoredPhase, stepId: _ignoredStep, ...rest } = parsed
  return sendProjectsResult(
    res,
    await planService.createPhaseBrief(
      params.organizationId,
      params.phaseId,
      rest
    ),
    201
  )
}

export async function getWorkContext(req: Request, res: Response) {
  const params = orgParamsSchema.parse(req.params)
  const query = workContextQuerySchema.parse(req.query)
  const scope = getRequestProjectAccessScope(res)
  if (scope && !scope.unrestricted) {
    const tenant = await tenants.resolveTenant(params.organizationId)
    if (tenant) {
      let projectId: string | null = null
      if (query.phaseId) {
        const phase = await prisma.planPhase.findFirst({
          where: { tenantId: tenant.id, id: query.phaseId },
          select: { projectId: true },
        })
        projectId = phase?.projectId ?? null
      } else if (query.planId) {
        projectId = await findPlanProjectId(tenant.id, query.planId)
      }
      if (!projectId || !scope.readableIds.has(projectId)) {
        return sendProjectsError(
          res,
          query.phaseId
            ? 'projects/plan-phase-not-found'
            : 'projects/plan-not-found'
        )
      }
    }
  }
  return sendProjectsResult(
    res,
    await workContextService.getWorkContext(
      params.organizationId,
      query.phaseId ? { phaseId: query.phaseId } : { planId: query.planId! }
    )
  )
}

export async function claimPlanCoordinator(req: Request, res: Response) {
  const params = planDecisionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await workContextService.claimPlanCoordinator(
      params.organizationId,
      params.planId,
      claimCoordinatorBodySchema.parse(req.body)
    ),
    201
  )
}

/**
 * Who asks about an approval, from what the request proves: a verified person,
 * or the session of an agent. Nothing in the body names either.
 */
function approvalCaller(
  req: Request,
  res: Response
): approvalService.ApprovalCaller {
  if (res.locals.projectsDelegation) return { kind: 'delegated' }
  const userId = getSessionUserId(res)
  if (userId && !agentCaller(req, res)) return { kind: 'person', userId }
  const sessionId = req.header('x-876-agent-session')?.trim()
  if (!sessionId) return { kind: 'service' }
  const actor = req.header('x-issue-actor-id')?.trim()
  return {
    kind: 'session',
    sessionId,
    actorSessionId: actor?.startsWith('agex_') ? actor : null,
    claimedUserId: getActorUserId(req, res),
  }
}

export async function listPlanApprovals(req: Request, res: Response) {
  const params = planDecisionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await approvalService.approvalState(params.organizationId, {
      planId: params.planId,
    })
  )
}

export async function recordPlanApproval(req: Request, res: Response) {
  const params = planDecisionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await approvalService.recordApproval(
      params.organizationId,
      { planId: params.planId },
      approvalCaller(req, res),
      recordApprovalBodySchema.parse(req.body ?? {})
    ),
    201
  )
}

export async function listGoalApprovals(req: Request, res: Response) {
  const params = goalApprovalParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await approvalService.approvalState(params.organizationId, {
      goalId: params.goalId,
    })
  )
}

export async function recordGoalApproval(req: Request, res: Response) {
  const params = goalApprovalParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await approvalService.recordApproval(
      params.organizationId,
      { goalId: params.goalId },
      approvalCaller(req, res),
      recordApprovalBodySchema.parse(req.body ?? {})
    ),
    201
  )
}

export async function retrieveApproval(req: Request, res: Response) {
  const params = approvalParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await approvalService.retrieveApproval(
      params.organizationId,
      params.approvalId
    )
  )
}

export async function withdrawApproval(req: Request, res: Response) {
  const params = approvalParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await approvalService.withdrawApproval(
      params.organizationId,
      params.approvalId,
      approvalCaller(req, res)
    )
  )
}

export async function retrieveDecision(req: Request, res: Response) {
  const params = decisionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await planService.retrieveDecision(params.organizationId, params.decisionId)
  )
}

export async function retrieveDecisionByNumber(req: Request, res: Response) {
  const params = planDecisionNumberParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await planService.retrieveDecisionByNumber(
      params.organizationId,
      params.planId,
      params.number
    )
  )
}

export async function retrieveProjectDecisionByNumber(
  req: Request,
  res: Response
) {
  const { organizationId, projectId, number } =
    projectDecisionNumberParamsSchema.parse(req.params)
  const { legacyPlanKey } = projectDecisionNumberQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await planService.retrieveProjectDecisionByNumber(
      organizationId,
      projectId,
      number,
      legacyPlanKey
    )
  )
}

export async function updateDecision(req: Request, res: Response) {
  const params = decisionParamsSchema.parse(req.params)
  const verifiedPersonId = getSessionUserId(res)
  return sendProjectsResult(
    res,
    await planService.updateDecision(
      params.organizationId,
      params.decisionId,
      updateDecisionBodySchema.parse(req.body),
      {
        agentCaller: agentCaller(req, res),
        // Only the server-verified person; `x-actor-user-id` proves nothing.
        actorUserId: verifiedPersonId,
        verifiedPersonId,
      }
    )
  )
}

const updateDecisionReferencesBodySchema = z.strictObject({
  add: z.array(decisionReferenceInputSchema).max(50).optional(),
  remove: z.array(decisionReferenceRemoveSchema).max(50).optional(),
  executionId: z.string().trim().min(1).max(200).nullable().optional(),
})

const listTargetDecisionReferencesQuerySchema = z.object({
  targetType: decisionTargetTypeSchema,
  targetId: z.string().trim().min(1).max(1000),
  relation: decisionRelationSchema.optional(),
})

export async function updateDecisionReferences(req: Request, res: Response) {
  const params = decisionParamsSchema.parse(req.params)
  const body = updateDecisionReferencesBodySchema.parse(req.body)
  const actor = {
    userId: actorUserId(req, res),
    executionId: body.executionId ?? null,
  }
  return sendProjectsResult(
    res,
    await decisionReferencesService.updateDecisionReferences(
      params.organizationId,
      params.decisionId,
      body,
      actor
    )
  )
}

export async function listDecisionReferences(req: Request, res: Response) {
  const params = decisionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await decisionReferencesService.listForDecision(
      params.organizationId,
      params.decisionId
    )
  )
}

export async function listTargetDecisionReferences(
  req: Request,
  res: Response
) {
  const params = orgParamsSchema.parse(req.params)
  const query = listTargetDecisionReferencesQuerySchema.parse(req.query)
  const result = await decisionReferencesService.listForTarget(
    params.organizationId,
    query
  )
  const scope = getRequestProjectAccessScope(res)
  if (result.error === null && scope && !scope.unrestricted) {
    const actor = await resolveProjectActor(req, res)
    const allowShared = canReadSharedScope(actor)
    result.data = result.data.filter((item) =>
      item.decision.projectId
        ? scope.readableIds.has(item.decision.projectId)
        : allowShared
    )
  }
  return sendProjectsResult(res, result)
}

export async function decisionHistory(req: Request, res: Response) {
  const params = decisionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await decisionInsightsService.decisionHistory(
      params.organizationId,
      params.decisionId
    )
  )
}

export async function decisionImpact(req: Request, res: Response) {
  const params = decisionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await decisionInsightsService.decisionImpact(
      params.organizationId,
      params.decisionId
    )
  )
}

export async function decisionChecks(req: Request, res: Response) {
  const params = projectDevelopmentPolicyParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await decisionInsightsService.decisionChecks(
      params.organizationId,
      params.projectId
    )
  )
}

export async function importPlan(req: Request, res: Response) {
  const params = projectDevelopmentPolicyParamsSchema.parse(req.params)
  const body = planImportInputSchema.parse(req.body)
  const result = await importPlanningFolder(
    params.organizationId,
    params.projectId,
    {
      ...body,
      verifiedPersonId: agentCaller(req, res) ? null : getSessionUserId(res),
      createdByUserId: await resolveRunCreatorUserId(req, res),
      canReadIssue: (id) => canReadIssueForRequest(req, res, id),
    }
  )
  const approval =
    result.data?.planId && !body.dryRun
      ? await approvalService.decisionsAddedSinceApproval(
          params.organizationId,
          result.data.planId
        )
      : null
  return sendProjectsResult(
    res,
    approval && result.error === null
      ? { data: { ...result.data, approval }, error: null }
      : result
  )
}

export async function reconcilePlans(req: Request, res: Response) {
  const params = projectDevelopmentPolicyParamsSchema.parse(req.params)
  const body = planReconcileInputSchema.parse(req.body ?? {})
  return sendProjectsResult(
    res,
    await reconcileProjectPlans(params.organizationId, params.projectId, body)
  )
}

/** The projects that the caller may read; undefined for every project. */
function readableProjectIdsOf(res: Response): string[] | undefined {
  const scope = getRequestProjectAccessScope(res)
  return scope && !scope.unrestricted ? [...scope.readableIds] : undefined
}

export async function getExecutionUsage(req: Request, res: Response) {
  const params = executionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await usageService.getExecutionUsage(
      params.organizationId,
      params.executionId,
      moneyViewerOf(await resolveProjectActor(req, res)),
      readableProjectIdsOf(res)
    )
  )
}

export async function recordUsage(req: Request, res: Response) {
  const params = executionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await recordUsageService(
      params.organizationId,
      params.executionId,
      recordUsageInputSchema.parse(req.body),
      { canWriteProject: projectWriteCheck(req, res, params.organizationId) }
    )
  )
}

export async function recordLimitSnapshots(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await usageService.recordLimitSnapshots(
      params.organizationId,
      recordLimitSnapshotsInputSchema.parse(req.body)
    )
  )
}

export async function usageSummary(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await usageService.usageSummary(
      params.organizationId,
      usageSummaryQuerySchema.parse(req.query),
      readableProjectIdsOf(res),
      { userId: getActorUserId(req, res) },
      moneyViewerOf(await resolveProjectActor(req, res))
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
  const body = createExecutionBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await executionService.createExecution(
      params.organizationId,
      params.runId,
      body,
      {
        proof: await personProof(req, res, params.organizationId),
        askParent: parentQuestion(
          req,
          res,
          params.organizationId,
          body.briefId ?? undefined
        ),
      }
    ),
    201
  )
}

export async function recordExternalExecution(req: Request, res: Response) {
  const params = runIssueParamsSchema.parse(req.params)
  const input = recordExternalExecutionSchema.parse(req.body)
  const actor = await resolveProjectActor(req, res)
  if (actor.denied || actor.delegatedProjectId)
    return sendProjectsError(res, 'projects/forbidden')
  return sendProjectsResult(
    res,
    await executionService.recordExternalExecution(
      params.organizationId,
      params.runId,
      input,
      {
        recordedByUserId: actor.userId ?? actor.attestedUserId ?? null,
        proof: await personProof(req, res, params.organizationId),
        canReadIssue: (id) => canReadIssueForRequest(req, res, id),
        askParent: parentQuestion(
          req,
          res,
          params.organizationId,
          input.briefId
        ),
      }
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
  const launcher = await resolveProjectActor(req, res)
  return sendProjectsResult(
    res,
    await delegationService.issueDelegationToken(
      params.organizationId,
      params.executionId,
      issueDelegationTokenBodySchema.parse(req.body ?? {}),
      { launcher }
    ),
    201
  )
}

export async function bindDelegationRuntime(req: Request, res: Response) {
  const params = parseRequestInput(executionParamsSchema, req.params, {
    rootParam: 'params',
  })
  if (params.error !== null) return sendProjectsResult(res, params)
  const body = parseRequestInput(bindDelegationRuntimeBodySchema, req.body)
  if (body.error !== null) return sendProjectsResult(res, body)
  return sendProjectsResult(
    res,
    await runtimeService.bindDelegationRuntime(
      params.data.organizationId,
      params.data.executionId,
      body.data
    )
  )
}

export async function updateDelegationRuntime(req: Request, res: Response) {
  const params = parseRequestInput(executionParamsSchema, req.params, {
    rootParam: 'params',
  })
  if (params.error !== null) return sendProjectsResult(res, params)
  const body = parseRequestInput(updateDelegationRuntimeBodySchema, req.body)
  if (body.error !== null) return sendProjectsResult(res, body)
  const principal = res.locals.projectsDelegation as
    { executionId?: string } | undefined
  return sendProjectsResult(
    res,
    await runtimeService.updateDelegationRuntime(
      params.data.organizationId,
      params.data.executionId,
      body.data,
      principal?.executionId
        ? { delegatedExecutionId: principal.executionId }
        : {}
    )
  )
}

export async function restartDelegationRuntime(req: Request, res: Response) {
  const params = parseRequestInput(executionParamsSchema, req.params, {
    rootParam: 'params',
  })
  if (params.error !== null) return sendProjectsResult(res, params)
  const body = parseRequestInput(
    restartDelegationRuntimeBodySchema,
    req.body ?? {}
  )
  if (body.error !== null) return sendProjectsResult(res, body)
  return sendProjectsResult(
    res,
    await runtimeService.restartDelegationRuntime(
      params.data.organizationId,
      params.data.executionId,
      body.data
    )
  )
}

export async function createAccessRequest(req: Request, res: Response) {
  const params = executionParamsSchema.parse(req.params)
  const principal = res.locals.projectsDelegation as
    { executionId?: string; tokenId?: string } | undefined
  if (!principal?.tokenId || principal.executionId !== params.executionId)
    return sendProjectsError(res, 'projects/forbidden')
  return sendProjectsResult(
    res,
    await accessService.createAccessRequest(
      params.organizationId,
      params.executionId,
      principal.tokenId,
      createAccessRequestBodySchema.parse(req.body)
    ),
    201
  )
}

export async function retrieveAccessRequest(req: Request, res: Response) {
  const params = z
    .object({ organizationId: z.string().min(1), requestId: z.string().min(1) })
    .parse(req.params)
  const session = getSessionPrincipal(res)
  if (session) {
    const admin = await isWorkspaceAdmin(params.organizationId, session.userId)
    if (admin !== true)
      return sendProjectsError(
        res,
        admin === null ? 'projects/identity-unavailable' : 'projects/forbidden'
      )
  }
  const result = await accessService.retrieveAccessRequest(
    params.organizationId,
    params.requestId
  )
  if (result.error) return sendProjectsResult(res, result)
  const {
    tokenId: _tokenId,
    tenantId: _tenantId,
    createdAt,
    decidedAt,
    ...request
  } = result.data
  return sendProjectsResult(res, {
    data: {
      ...request,
      createdAt: Number(createdAt),
      decidedAt: decidedAt === null ? null : Number(decidedAt),
    },
    error: null,
  })
}

export async function decideAccessRequest(req: Request, res: Response) {
  const params = z
    .object({ organizationId: z.string().min(1), requestId: z.string().min(1) })
    .parse(req.params)
  const session = getSessionPrincipal(res)
  if (session) {
    const admin = await isWorkspaceAdmin(params.organizationId, session.userId)
    if (admin !== true)
      return sendProjectsError(
        res,
        admin === null ? 'projects/identity-unavailable' : 'projects/forbidden'
      )
  }
  return sendProjectsResult(
    res,
    await accessService.decideAccessRequest(
      params.organizationId,
      params.requestId,
      decideAccessRequestBodySchema.parse(req.body)
    )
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

export async function refreshDelegationToken(req: Request, res: Response) {
  const params = delegationTokenParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await delegationService.refreshDelegationToken(
      params.organizationId,
      params.tokenId,
      refreshDelegationTokenBodySchema.parse(req.body)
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

export async function checkExecutionPolicyEligibility(
  req: Request,
  res: Response
) {
  const params = executionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await executionPolicyService.checkEligibility(
      params.organizationId,
      params.executionId,
      executionPolicyEligibilityBodySchema.parse(req.body)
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
  const query = listExecutionReportsQuerySchema.parse(req.query)
  const scope = getRequestProjectAccessScope(res)
  const readableProjectIds =
    scope && !scope.unrestricted ? [...scope.readableIds] : undefined
  return sendProjectsList(
    res,
    readableProjectIds
      ? await reportService.listExecutionReports(
          params.organizationId,
          query,
          readableProjectIds
        )
      : await reportService.listExecutionReports(params.organizationId, query),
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

/** Moves a report's docs receipts into its artifact metadata (D10). */
export function withDocsMetadata<
  T extends {
    docs?: unknown
    artifactMetadata?: Record<string, unknown> | null
  },
>(body: T): Omit<T, 'docs'> {
  const { docs, ...rest } = body
  if (docs == null) return rest
  return {
    ...rest,
    artifactMetadata: { ...(rest.artifactMetadata ?? {}), docs },
  }
}

export async function createExecutionReport(req: Request, res: Response) {
  const params = executionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await reportService.createExecutionReport(
      params.organizationId,
      params.executionId,
      withDocsMetadata(createExecutionReportBodySchema.parse(req.body))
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
  const query = listChecksQuerySchema.parse(req.query)
  return sendProjectsList(
    res,
    await executionService.listChecks(
      params.organizationId,
      params.runId,
      query
    ),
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
  const query = listChecksQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await executionService.retrieveCheck(
      params.organizationId,
      params.checkId,
      query
    )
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

export async function createDelegation(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const body = createDelegationBodySchema.parse(req.body)
  const principal = res.locals.projectsDelegation as
    | {
        executionId?: string
        claims?: { runId?: string; scopeRole?: 'worker' | 'orchestrator' }
      }
    | undefined
  const callerPrincipal = principal?.executionId
    ? {
        executionId: principal.executionId,
        runId: principal.claims?.runId ?? '',
        role: principal.claims?.scopeRole ?? 'orchestrator',
      }
    : null
  return sendProjectsResult(
    res,
    await managedDelegationService.createDelegation(
      params.organizationId,
      body,
      callerPrincipal,
      getActorUserId(req, res),
      await resolveRunCreatorUserId(req, res),
      parentQuestion(req, res, params.organizationId, body.briefId),
      await personProof(req, res, params.organizationId)
    ),
    201
  )
}

export async function buildLaunchRecipe(req: Request, res: Response) {
  const params = executionParamsSchema.parse(req.params)
  const body = launchRecipeInputSchema.parse(req.body)
  const principal = res.locals.projectsDelegation as
    | {
        executionId?: string
        claims?: { runId?: string; scopeRole?: 'worker' | 'orchestrator' }
      }
    | undefined
  return sendProjectsResult(
    res,
    await managedDelegationService.buildLaunchRecipe(
      params.organizationId,
      params.executionId,
      body,
      principal?.executionId
        ? {
            executionId: principal.executionId,
            runId: principal.claims?.runId ?? '',
            role: principal.claims?.scopeRole ?? 'orchestrator',
          }
        : null
    )
  )
}

export async function listDelegations(req: Request, res: Response) {
  const params = executionParamsSchema.parse(req.params)
  const query = listDelegationsQuerySchema.parse(req.query)
  const principal = res.locals.projectsDelegation as
    | {
        executionId?: string
        claims?: { runId?: string; scopeRole?: 'worker' | 'orchestrator' }
      }
    | undefined
  const callerPrincipal = principal?.executionId
    ? {
        executionId: principal.executionId,
        runId: principal.claims?.runId ?? '',
        role: principal.claims?.scopeRole ?? 'orchestrator',
      }
    : null
  return sendProjectsList(
    res,
    await managedDelegationService.listDelegations(
      params.organizationId,
      params.executionId,
      query,
      callerPrincipal
    ),
    `/v1/organizations/${params.organizationId}/delivery/executions/${params.executionId}/delegations`
  )
}

export async function upsertRouteHealth(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const body = upsertRouteHealthBodySchema.parse(req.body)
  const principal = res.locals.projectsDelegation as
    | {
        executionId?: string
        claims?: { runId?: string; scopeRole?: 'worker' | 'orchestrator' }
      }
    | undefined
  const callerPrincipal = principal?.executionId
    ? {
        executionId: principal.executionId,
        runId: principal.claims?.runId ?? '',
        role: principal.claims?.scopeRole ?? 'orchestrator',
      }
    : null
  return sendProjectsResult(
    res,
    await routeHealthService.upsertRouteHealth(
      params.organizationId,
      body,
      callerPrincipal
    )
  )
}

export async function listExecutionNotices(req: Request, res: Response) {
  const params = executionParamsSchema.parse(req.params)
  const query = listNoticesQuerySchema.parse(req.query)
  const principal = res.locals.projectsDelegation as
    | {
        executionId?: string
        claims?: { runId?: string; scopeRole?: 'worker' | 'orchestrator' }
      }
    | undefined
  const callerPrincipal = principal?.executionId
    ? {
        executionId: principal.executionId,
        runId: principal.claims?.runId ?? '',
        role: principal.claims?.scopeRole ?? 'orchestrator',
      }
    : null
  return sendProjectsList(
    res,
    await noticeService.listExecutionNotices(
      params.organizationId,
      params.executionId,
      query,
      callerPrincipal
    ),
    `/v1/organizations/${params.organizationId}/delivery/executions/${params.executionId}/notices`
  )
}

export async function markExecutionNoticesSeen(req: Request, res: Response) {
  const params = executionParamsSchema.parse(req.params)
  const body = markNoticesSeenBodySchema.parse(req.body)
  const principal = res.locals.projectsDelegation as
    | {
        executionId?: string
        claims?: { runId?: string; scopeRole?: 'worker' | 'orchestrator' }
      }
    | undefined
  const callerPrincipal = principal?.executionId
    ? {
        executionId: principal.executionId,
        runId: principal.claims?.runId ?? '',
        role: principal.claims?.scopeRole ?? 'orchestrator',
      }
    : null
  return sendProjectsResult(
    res,
    await noticeService.markExecutionNoticesSeen(
      params.organizationId,
      params.executionId,
      body.ids,
      callerPrincipal
    )
  )
}

export async function getRuntimeCapabilities(req: Request, res: Response) {
  const params = z
    .object({ organizationId: z.string().min(1) })
    .parse(req.params)
  const capabilities = await providers.runtimeFeatures.getCapabilities(
    params.organizationId
  )
  return sendProjectsResult(res, { data: capabilities, error: null })
}

export async function recordExecutionChange(req: Request, res: Response) {
  const params = executionParamsSchema.parse(req.params)
  const body = attributionService.recordExecutionChangeBodySchema.parse(
    req.body
  )
  const result = await attributionService.recordExecutionChange(
    params.organizationId,
    params.executionId,
    body
  )
  const status = result.data?.recorded ? 201 : 200
  return sendProjectsResult(res, result, status)
}

export async function recordCommit(req: Request, res: Response) {
  const params = runParamsSchema.parse(req.params)
  const body = attributionService.recordCommitBodySchema.parse(req.body)
  const result = await attributionService.recordCommit(
    params.organizationId,
    params.runId,
    body
  )
  return sendProjectsResult(res, result, 201)
}

export async function getAttribution(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = attributionService.attributionQuerySchema.parse(req.query)
  const scope = getRequestProjectAccessScope(res)
  if (scope && !scope.unrestricted && query.executionId) {
    const tenant = await tenants.resolveTenant(params.organizationId)
    if (tenant) {
      const exec = await prisma.execution.findFirst({
        where: { tenantId: tenant.id, id: query.executionId },
        select: { run: { select: { projectId: true } } },
      })
      if (exec?.run?.projectId && !scope.readableIds.has(exec.run.projectId)) {
        return sendProjectsError(res, 'projects/not-found')
      }
    }
  }
  const result = await attributionService.getAttribution(
    params.organizationId,
    query,
    scope && !scope.unrestricted ? scope.readableIds : undefined
  )
  return sendProjectsResult(res, result)
}

export async function getCleanupReceipt(req: Request, res: Response) {
  const params = runParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.getCleanupReceipt(
      params.organizationId,
      params.runId,
      isOperatorRead(req, res) ? 'operator' : 'product'
    )
  )
}

export async function retrieveCleanupReceipt(req: Request, res: Response) {
  const params = cleanupReceiptParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.retrieveCleanupReceipt(
      params.organizationId,
      params.receiptId,
      isOperatorRead(req, res) ? 'operator' : 'product'
    )
  )
}

export async function upsertCleanupReceipt(req: Request, res: Response) {
  const params = runParamsSchema.parse(req.params)
  const body = upsertCleanupReceiptBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.upsertCleanupReceipt(
      params.organizationId,
      params.runId,
      body
    )
  )
}

export async function finalizeRun(req: Request, res: Response) {
  const params = runParamsSchema.parse(req.params)
  const body =
    req.body === undefined || req.body === null
      ? {}
      : runFinalizeBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await finalizeRunService(params.organizationId, params.runId, body, {
      verifiedPersonId: agentCaller(req, res) ? null : getSessionUserId(res),
      canReadIssue: (id) => canReadIssueForRequest(req, res, id),
    })
  )
}
