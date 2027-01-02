import { requireModules } from '../../http/module-access.js'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import { Router, type Request } from 'express'

import {
  requireInternalKey,
  requireOperatorReadOrInternal,
} from '../../http/internal-auth.js'
import { routeResourceList } from '../list-views/resource-list.js'
import { planList } from '../plans/plan-view.js'
import {
  attachOrganizationProjectScope,
  requireProjectAccessByMethod,
  requireProjectAccessVia,
} from '../software/project-access.js'
import {
  guardAccessRequest,
  guardBrief,
  guardCleanupReceipt,
  guardCriterion,
  guardDecision,
  guardDelegationBody,
  guardDelegationToken,
  guardDependency,
  guardExecution,
  guardGoal,
  guardApproval,
  guardIssue,
  guardPhase,
  guardPlan,
  guardReport,
  guardRun,
  guardStep,
  guardVerification,
} from './delivery.access.js'
import { decisionList } from './decision-view.js'
import { executionReportList } from './execution-report-view.js'
import { runList } from './run-view.js'
import { verificationList } from './verification-view.js'
import * as controller from './delivery.controller.js'
import * as accounts from './delivery.accounts-controller.js'
import { requireSessionWriter } from '../agent-sessions/agent-session.access.js'
import * as planCatalog from './delivery.plan-catalog-controller.js'
import * as machines from './delivery.machine-controller.js'
import * as executionRequests from './delivery.execution-request-controller.js'
import { delegationRateLimit } from './delivery.delegation-rate-limit.js'
import { createReleaseQueueRouter } from './delivery.release-queue-routes.js'
import { createOperationLocksRouter } from './delivery.locks-routes.js'
import { createDaemonCommandsRouter } from './delivery.commands-routes.js'

export function createDeliveryRouter(): Router {
  const router = Router({ mergeParams: true })
  const executionParam = (req: Request) => req.params.executionId
  const guardWriter = requireSessionWriter(executionParam)
  /** For what the machine that runs the Execution does for it. */
  const guardReporter = requireSessionWriter(executionParam, { report: true })
  const machineOperator = [requireInternalKey, requireModules('delivery')]
  router.post('/delivery/machines/enroll', machineOperator, machines.enroll)
  router.post('/delivery/machines/:machineId/heartbeat', machines.heartbeat)
  router.get(
    '/delivery/machines/:machineId/open-sessions',
    machines.openSessions
  )
  router.post(
    '/delivery/machines/:machineId/session-states',
    machines.sessionStates
  )
  router.post(
    '/delivery/machines/:machineId/collection-lease',
    machines.collectionLease
  )
  router.post(
    '/delivery/machines/:machineId/execution-requests',
    executionRequests.post
  )
  router.post(
    '/delivery/machines/:machineId/execution-requests/claim',
    executionRequests.claim
  )
  router.post(
    '/delivery/machines/:machineId/execution-requests/:key/acknowledge',
    executionRequests.acknowledge
  )
  router.post(
    '/delivery/machines/:machineId/execution-requests/:key/release',
    executionRequests.release
  )
  router.post(
    '/delivery/machines/:machineId/execution-requests/:key/finish',
    executionRequests.finish
  )
  router.get(
    '/delivery/execution-requests',
    machineOperator,
    executionRequests.board
  )
  router.get(
    '/delivery/execution-requests/queue',
    machineOperator,
    executionRequests.queue
  )
  router.post(
    '/delivery/execution-requests/:key/cancel',
    machineOperator,
    executionRequests.cancel
  )
  router.post(
    '/delivery/execution-requests/:key/move',
    machineOperator,
    executionRequests.move
  )
  router.post(
    '/delivery/machines/:machineId/drain',
    machineOperator,
    machines.drain
  )
  router.post(
    '/delivery/machines/:machineId/stuck-agents/end',
    machineOperator,
    machines.endStuckAgents
  )
  router.post(
    '/delivery/machines/:machineId/retire',
    machineOperator,
    machines.retire
  )
  router.post(
    '/delivery/machines/:machineId/revoke',
    machineOperator,
    machines.revoke
  )
  router.post(
    '/delivery/machines/:machineId/commands',
    machineOperator,
    machines.command
  )
  router.post(
    '/delivery/machines/:machineId/cleanup-report',
    machines.cleanupReport
  )
  router.post(
    '/delivery/runs/:runId/cleanup',
    [...machineOperator, guardRun],
    machines.runCleanup
  )
  router.get('/delivery/fleet', machineOperator, machines.fleet)
  router.get(
    '/delivery/fleet/accounts',
    machineOperator,
    machines.fleetAccounts
  )
  router.use(createDaemonCommandsRouter())
  router.post('/delivery/accounts', machineOperator, accounts.upsertAccount)
  router.get('/delivery/accounts', machineOperator, accounts.listAccounts)
  router.get(
    '/delivery/accounts/:accountRef',
    machineOperator,
    accounts.retrieveAccount
  )
  router.patch(
    '/delivery/accounts/:accountRef',
    machineOperator,
    accounts.updateAccount
  )
  router.put(
    '/delivery/accounts/:accountRef/keep-alive',
    machineOperator,
    accounts.updateAccountKeepAlive
  )
  router.post(
    '/delivery/accounts/:accountRef/claim',
    machineOperator,
    accounts.claimAccount
  )
  router.post(
    '/delivery/account-instances',
    machineOperator,
    accounts.upsertAccountInstance
  )
  router.post('/delivery/ai-plans', machineOperator, planCatalog.upsertAiPlan)
  router.post(
    '/delivery/ai-plans/import',
    machineOperator,
    planCatalog.importAiPlans
  )
  router.get('/delivery/ai-plans', machineOperator, planCatalog.listAiPlans)
  router.get(
    '/delivery/ai-plans/:planId',
    machineOperator,
    planCatalog.retrieveAiPlan
  )
  router.patch(
    '/delivery/ai-plans/:planId',
    machineOperator,
    planCatalog.updateAiPlan
  )
  router.post(
    '/delivery/ai-plans/:planId/retire',
    machineOperator,
    planCatalog.retireAiPlan
  )
  router.post(
    '/delivery/subscriptions',
    machineOperator,
    planCatalog.createSubscription
  )
  router.get(
    '/delivery/subscriptions',
    machineOperator,
    planCatalog.listSubscriptions
  )
  router.get(
    '/delivery/subscriptions/:subscriptionId',
    machineOperator,
    planCatalog.retrieveSubscription
  )
  router.patch(
    '/delivery/subscriptions/:subscriptionId',
    machineOperator,
    planCatalog.updateSubscription
  )
  router.use(createOperationLocksRouter())
  router.use(createReleaseQueueRouter())
  router.post(
    '/delivery/runs/:runId/workflow',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.applyRunWorkflow
  )
  router.post(
    '/delivery/reports/:reportId/promote',
    [
      requireInternalKey,
      requireModules('delivery', 'documentation'),
      guardReport,
    ],
    controller.promoteReport
  )
  router.post(
    '/delivery/runs/:runId/operator-finalize',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.operatorFinalizeRun
  )
  router.post(
    '/delivery/runs/:runId/retry-issue-lifecycle',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.retryIssueLifecycle
  )
  router.post(
    '/delivery/runs/:runId/resume',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.requestRunResume
  )
  router.get(
    '/delivery/lifecycle-health',
    [requireInternalKey, requireModules('delivery')],
    controller.getLifecycleDiagnostics
  )

  router.get(
    '/delivery/projects/:projectId/development-policy',
    [
      requireInternalKey,
      requireModules('delivery'),
      requireProjectAccessByMethod,
    ],
    controller.getDevelopmentPolicy
  )
  router.patch(
    '/delivery/projects/:projectId/development-policy',
    [
      requireInternalKey,
      requireModules('delivery'),
      requireProjectAccessByMethod,
    ],
    controller.updateDevelopmentPolicy
  )

  router.get(
    '/delivery/runtime-capabilities',
    [requireInternalKey, requireModules('delivery')],
    controller.getRuntimeCapabilities
  )

  router.get(
    '/delivery/module-state',
    [requireInternalKey, requireModules('projects')],
    controller.getModuleState
  )
  // Before the records below, whose IDs would match `counts` too.
  const listGuards = [
    requireInternalKey,
    requireModules('delivery'),
    attachOrganizationProjectScope(),
  ]
  routeResourceList(
    router,
    '/delivery/reports',
    listGuards,
    executionReportList,
    controller.listExecutionReports
  )
  router.get('/delivery/runs/neighbours', listGuards, runList.neighbours)
  routeResourceList(
    router,
    '/delivery/runs',
    listGuards,
    runList,
    controller.listOrganizationRuns
  )
  routeResourceList(router, '/delivery/plans', listGuards, planList)
  routeResourceList(router, '/delivery/decisions', listGuards, decisionList)
  routeResourceList(
    router,
    '/delivery/verifications',
    listGuards,
    verificationList
  )
  router.get(
    '/delivery/reports/:reportId',
    [requireInternalKey, requireModules('delivery'), guardReport],
    controller.retrieveExecutionReport
  )
  router.post(
    '/delivery/reports/:reportId/finalize',
    [requireInternalKey, requireModules('delivery'), guardReport],
    controller.finalizeExecutionReport
  )
  router.get(
    '/delivery/runs/:runId/reports',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.listReportsByRun
  )
  router.get(
    '/delivery/executions/:executionId/reports',
    [requireInternalKey, requireModules('delivery'), guardExecution],
    controller.listReportsByExecution
  )
  router.post(
    '/delivery/executions/:executionId/reports',
    [
      requireInternalKey,
      requireModules('delivery'),
      guardExecution,
      guardReporter,
    ],
    controller.createExecutionReport
  )
  router.patch(
    '/delivery/module-state',
    [requireInternalKey, requireModules('projects')],
    controller.setModuleState
  )

  router.get(
    '/delivery/repositories',
    [requireInternalKey, requireModules('delivery')],
    controller.listRepositories
  )
  router.post(
    '/delivery/repositories',
    [requireInternalKey, requireModules('delivery')],
    controller.createRepository
  )
  router.get(
    '/delivery/repositories/:repositoryId',
    [requireInternalKey, requireModules('delivery')],
    controller.retrieveRepository
  )
  router.patch(
    '/delivery/repositories/:repositoryId',
    [requireInternalKey, requireModules('delivery')],
    controller.updateRepository
  )
  router.delete(
    '/delivery/repositories/:repositoryId',
    [requireInternalKey, requireModules('delivery')],
    controller.deleteRepository
  )
  router.post(
    '/delivery/repositories/:repositoryId/projects',
    [
      requireInternalKey,
      requireModules('delivery'),
      requireProjectAccessVia(async (req) => {
        const pid = (req.body as { projectId?: unknown } | undefined)?.projectId
        return typeof pid === 'string' && pid.trim() ? pid.trim() : null
      }, 'write'),
    ],
    controller.linkProjectRepository
  )
  router.delete(
    '/delivery/repositories/:repositoryId/projects/:projectId',
    [
      requireInternalKey,
      requireModules('delivery'),
      requireProjectAccessByMethod,
    ],
    controller.unlinkProjectRepository
  )
  router.get(
    '/delivery/projects/:projectId/repositories',
    [
      requireInternalKey,
      requireModules('delivery'),
      requireProjectAccessByMethod,
    ],
    controller.listProjectRepositories
  )

  router.get(
    '/delivery/issues/:issueRef/runs',
    [requireOperatorReadOrInternal, requireModules('delivery'), guardIssue],
    controller.listRuns
  )
  router.post(
    '/delivery/issues/:issueRef/runs',
    [requireInternalKey, requireModules('delivery'), guardIssue],
    controller.createRun
  )
  router.get(
    '/delivery/issues/:issueRef/delivery-projection',
    [requireInternalKey, requireModules('delivery'), guardIssue],
    controller.getIssueDeliveryProjection
  )
  router.get(
    '/delivery/runs/:runId',
    [requireOperatorReadOrInternal, requireModules('delivery'), guardRun],
    controller.retrieveRun
  )
  router.get(
    '/delivery/runs/:runId/plan-adoptions',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.listRunPlanAdoptions
  )
  router.patch(
    '/delivery/runs/:runId',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.updateRun
  )
  router.post(
    '/delivery/runs/close-finished',
    [requireInternalKey, requireModules('delivery')],
    controller.closeFinishedRuns
  )
  router.post(
    '/delivery/runs/:runId/complete',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.completeRun
  )
  router.post(
    '/delivery/runs/:runId/finalize',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.finalizeRun
  )
  router.get(
    '/delivery/runs/:runId/cleanup-receipt',
    [requireOperatorReadOrInternal, requireModules('delivery'), guardRun],
    controller.getCleanupReceipt
  )
  router.put(
    '/delivery/runs/:runId/cleanup-receipt',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.upsertCleanupReceipt
  )
  router.get(
    '/delivery/cleanup-receipts/:receiptId',
    [
      requireOperatorReadOrInternal,
      requireModules('delivery'),
      guardCleanupReceipt,
    ],
    controller.retrieveCleanupReceipt
  )
  router.get(
    '/delivery/runs/:runId/context/compact',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.getCompactRunContext
  )
  router.get(
    '/delivery/runs/:runId/context',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.getRunContext
  )
  router.get(
    '/delivery/runs/:runId/handoff',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.getRunHandoff
  )
  router.get(
    '/delivery/runs/:runId/activity',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.getRunActivity
  )

  router.get(
    '/delivery/runs/:runId/steps',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.listSteps
  )
  router.post(
    '/delivery/runs/:runId/steps',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.createStep
  )
  router.get(
    '/delivery/steps/:stepId',
    [requireInternalKey, requireModules('delivery'), guardStep],
    controller.retrieveStep
  )
  router.patch(
    '/delivery/steps/:stepId',
    [requireInternalKey, requireModules('delivery'), guardStep],
    controller.updateStep
  )
  router.delete(
    '/delivery/steps/:stepId',
    [requireInternalKey, requireModules('delivery'), guardStep],
    controller.deleteStep
  )

  router.get(
    '/delivery/issues/:issueRef/plan',
    [requireInternalKey, requireModules('delivery'), guardIssue],
    controller.getIssuePlan
  )
  router.post(
    '/delivery/issues/:issueRef/plan',
    [requireInternalKey, requireModules('delivery'), guardIssue],
    controller.upsertIssuePlan
  )
  router.get(
    '/delivery/issues/:issueRef/plan/history',
    [requireInternalKey, requireModules('delivery'), guardIssue],
    controller.listIssuePlanHistory
  )

  router.get(
    '/delivery/runs/:runId/plan',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.getPlan
  )
  router.post(
    '/delivery/runs/:runId/plan',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.upsertPlan
  )
  router.get(
    '/delivery/runs/:runId/plan/history',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.listPlanHistory
  )

  router.get(
    '/delivery/runs/:runId/briefs',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.listBriefs
  )
  router.post(
    '/delivery/runs/:runId/briefs',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.createBrief
  )
  router.get(
    '/delivery/briefs/:briefId',
    [requireInternalKey, requireModules('delivery'), guardBrief],
    controller.retrieveBrief
  )
  router.patch(
    '/delivery/briefs/:briefId',
    [requireInternalKey, requireModules('delivery'), guardBrief],
    controller.updateBrief
  )
  router.delete(
    '/delivery/briefs/:briefId',
    [requireInternalKey, requireModules('delivery'), guardBrief],
    controller.deleteBrief
  )
  router.get(
    '/delivery/briefs/:briefId/context',
    [requireInternalKey, requireModules('delivery'), guardBrief],
    controller.getBriefContext
  )
  router.post(
    '/delivery/briefs/:briefId/attempts',
    [requireInternalKey, requireModules('delivery'), guardBrief],
    controller.joinBriefAttempt
  )
  router.get(
    '/delivery/briefs/:briefId/revisions',
    [requireInternalKey, requireModules('delivery'), guardBrief],
    controller.listBriefRevisions
  )
  router.get(
    '/delivery/briefs/:briefId/executions',
    [requireInternalKey, requireModules('delivery'), guardBrief],
    controller.listBriefAttempts
  )
  router.get(
    '/delivery/briefs/:briefId/notes',
    [requireInternalKey, requireModules('delivery'), guardBrief],
    controller.listBriefNotes
  )
  router.post(
    '/delivery/briefs/:briefId/notes',
    [requireInternalKey, requireModules('delivery'), guardBrief],
    controller.createBriefNote
  )
  router.post(
    '/delivery/briefs/:briefId/notes/:noteId/resolve',
    [requireInternalKey, requireModules('delivery'), guardBrief],
    controller.resolveBriefNote
  )

  router.get(
    '/delivery/runs/:runId/dependencies',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.listDependencies
  )
  router.post(
    '/delivery/runs/:runId/dependencies',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.createDependency
  )
  router.delete(
    '/delivery/dependencies/:dependencyId',
    [requireInternalKey, requireModules('delivery'), guardDependency],
    controller.deleteDependency
  )

  router.get(
    '/delivery/runs/:runId/decisions',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.listDecisions
  )
  router.post(
    '/delivery/runs/:runId/decisions',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.createDecision
  )
  router.get(
    '/delivery/plans/:planId/decisions',
    [requireInternalKey, requireModules('delivery'), guardPlan],
    controller.listPlanDecisions
  )
  router.post(
    '/delivery/plans/:planId/decisions',
    [requireInternalKey, requireModules('delivery'), guardPlan],
    controller.createPlanDecision
  )
  router.get(
    '/delivery/plans/:planId/decisions/by-number/:number',
    [requireInternalKey, requireModules('delivery'), guardPlan],
    controller.retrieveDecisionByNumber
  )
  router.get(
    '/delivery/plans/:planId/approvals',
    [requireInternalKey, requireModules('delivery'), guardPlan],
    controller.listPlanApprovals
  )
  router.post(
    '/delivery/plans/:planId/approvals',
    [requireInternalKey, requireModules('delivery'), guardPlan],
    controller.recordPlanApproval
  )
  router.get(
    '/delivery/goals/:goalId/approvals',
    [requireInternalKey, requireModules('delivery'), guardGoal],
    controller.listGoalApprovals
  )
  router.post(
    '/delivery/goals/:goalId/approvals',
    [requireInternalKey, requireModules('delivery'), guardGoal],
    controller.recordGoalApproval
  )
  router.get(
    '/delivery/approvals/:approvalId',
    [requireInternalKey, requireModules('delivery'), guardApproval],
    controller.retrieveApproval
  )
  router.post(
    '/delivery/approvals/:approvalId/withdraw',
    [requireInternalKey, requireModules('delivery'), guardApproval],
    controller.withdrawApproval
  )
  router.get(
    '/delivery/phases/:phaseId/decisions',
    [requireInternalKey, requireModules('delivery'), guardPhase],
    controller.listPhaseDecisions
  )
  router.post(
    '/delivery/phases/:phaseId/decisions',
    [requireInternalKey, requireModules('delivery'), guardPhase],
    controller.createPhaseDecision
  )
  router.get(
    '/delivery/phases/:phaseId/briefs',
    [requireInternalKey, requireModules('delivery'), guardPhase],
    controller.listPhaseBriefs
  )
  router.post(
    '/delivery/phases/:phaseId/briefs',
    [requireInternalKey, requireModules('delivery'), guardPhase],
    controller.createPhaseBrief
  )
  router.get(
    '/delivery/work-context',
    [
      requireInternalKey,
      requireModules('delivery'),
      attachOrganizationProjectScope(),
    ],
    controller.getWorkContext
  )
  router.post(
    '/delivery/plans/:planId/coordinator',
    [requireInternalKey, requireModules('delivery'), guardPlan],
    controller.claimPlanCoordinator
  )
  router.get(
    '/delivery/projects/:projectId/decisions/checks',
    [
      requireInternalKey,
      requireModules('delivery'),
      requireProjectAccessByMethod,
    ],
    controller.decisionChecks
  )
  router.get(
    '/delivery/projects/:projectId/decisions',
    [
      requireInternalKey,
      requireModules('delivery'),
      requireProjectAccessByMethod,
    ],
    controller.listProjectDecisions
  )
  router.get(
    '/delivery/projects/:projectId/decisions/by-number/:number',
    [
      requireInternalKey,
      requireModules('delivery'),
      requireProjectAccessByMethod,
    ],
    controller.retrieveProjectDecisionByNumber
  )
  router.get(
    '/delivery/executions/:executionId/usage',
    [
      requireInternalKey,
      requireModules('delivery'),
      guardExecution,
      // What it started can be in a project that the caller may not read.
      attachOrganizationProjectScope(),
    ],
    controller.getExecutionUsage
  )
  router.post(
    '/delivery/executions/:executionId/usage',
    [
      requireInternalKey,
      requireModules('delivery'),
      guardExecution,
      guardReporter,
    ],
    controller.recordUsage
  )
  router.post(
    '/delivery/limit-snapshots',
    [requireInternalKey, requireModules('delivery')],
    controller.recordLimitSnapshots
  )
  router.get(
    '/delivery/usage/summary',
    [
      requireInternalKey,
      requireModules('delivery'),
      attachOrganizationProjectScope(),
    ],
    controller.usageSummary
  )
  router.post(
    '/delivery/projects/:projectId/plan-imports',
    [
      requireInternalKey,
      requireModules('delivery'),
      requireProjectAccessByMethod,
    ],
    controller.importPlan
  )
  router.post(
    '/delivery/projects/:projectId/plan-reconcile',
    [
      requireInternalKey,
      requireModules('delivery'),
      requireProjectAccessByMethod,
    ],
    controller.reconcilePlans
  )
  router.get(
    '/delivery/decisions/:decisionId',
    [requireInternalKey, requireModules('delivery'), guardDecision],
    controller.retrieveDecision
  )
  router.patch(
    '/delivery/decisions/:decisionId',
    [requireInternalKey, requireModules('delivery'), guardDecision],
    controller.updateDecision
  )
  router.get(
    '/delivery/decisions/:decisionId/revisions',
    [requireInternalKey, requireModules('delivery'), guardDecision],
    controller.decisionHistory
  )
  router.get(
    '/delivery/decisions/:decisionId/impact',
    [requireInternalKey, requireModules('delivery'), guardDecision],
    controller.decisionImpact
  )
  router.get(
    '/delivery/decisions/:decisionId/references',
    [requireInternalKey, requireModules('delivery'), guardDecision],
    controller.listDecisionReferences
  )
  router.patch(
    '/delivery/decisions/:decisionId/references',
    [requireInternalKey, requireModules('delivery'), guardDecision],
    controller.updateDecisionReferences
  )
  router.get(
    '/delivery/decision-references',
    [
      requireInternalKey,
      requireModules('delivery'),
      attachOrganizationProjectScope(),
    ],
    controller.listTargetDecisionReferences
  )

  router.get(
    '/delivery/runs/:runId/executions',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.listExecutions
  )
  router.post(
    '/delivery/runs/:runId/executions',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.createExecution
  )
  router.post(
    '/delivery/runs/:runId/external-executions',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.recordExternalExecution
  )
  router.get(
    '/delivery/executions/:executionId',
    [requireInternalKey, requireModules('delivery'), guardExecution],
    controller.retrieveExecution
  )
  router.patch(
    '/delivery/executions/:executionId',
    [
      requireInternalKey,
      requireModules('delivery'),
      guardExecution,
      guardWriter,
    ],
    controller.updateExecution
  )
  router.post(
    '/delivery/executions/:executionId/report',
    [
      requireInternalKey,
      requireModules('delivery'),
      guardExecution,
      guardReporter,
    ],
    controller.submitExecutionReport
  )
  router.post(
    '/delivery/executions/:executionId/policy-eligibility',
    [requireInternalKey, requireModules('delivery'), guardExecution],
    controller.checkExecutionPolicyEligibility
  )
  router.post(
    '/delivery/executions/:executionId/accept',
    [
      requireInternalKey,
      requireModules('delivery'),
      guardExecution,
      guardWriter,
    ],
    controller.acceptExecution
  )
  router.post(
    '/delivery/executions/:executionId/delegation-tokens',
    [
      requireInternalKey,
      requireModules('delivery'),
      guardExecution,
      guardReporter,
    ],
    delegationRateLimit('issue'),
    controller.issueDelegationToken
  )
  router.post(
    '/delivery/executions/:executionId/runtime-binding',
    [
      requireInternalKey,
      requireModules('delivery'),
      guardExecution,
      guardReporter,
    ],
    controller.bindDelegationRuntime
  )
  router.post(
    '/delivery/executions/:executionId/runtime-update',
    [
      requireInternalKey,
      requireModules('delivery'),
      guardExecution,
      guardReporter,
    ],
    controller.updateDelegationRuntime
  )
  router.post(
    '/delivery/executions/:executionId/restart',
    [
      requireInternalKeyOrSession({
        permission: 'projects.edit',
        module: 'delivery',
      }),
      requireModules('delivery'),
      guardExecution,
      guardWriter,
    ],
    controller.restartDelegationRuntime
  )
  router.post(
    '/delivery/executions/:executionId/access-requests',
    [
      requireInternalKey,
      requireModules('delivery'),
      guardExecution,
      guardWriter,
    ],
    controller.createAccessRequest
  )
  router.post(
    '/delivery/delegations',
    [requireInternalKey, requireModules('delivery'), guardDelegationBody],
    controller.createDelegation
  )
  router.post(
    '/delivery/executions/:executionId/launch-recipes',
    [requireInternalKey, requireModules('delivery'), guardExecution],
    controller.buildLaunchRecipe
  )
  router.get(
    '/delivery/executions/:executionId/delegations',
    [requireInternalKey, requireModules('delivery'), guardExecution],
    controller.listDelegations
  )
  router.get(
    '/delivery/executions/:executionId/notices',
    [requireInternalKey, requireModules('delivery'), guardExecution],
    controller.listExecutionNotices
  )
  router.post(
    '/delivery/executions/:executionId/notices/seen',
    [
      requireInternalKey,
      requireModules('delivery'),
      guardExecution,
      guardWriter,
    ],
    controller.markExecutionNoticesSeen
  )
  router.post(
    '/delivery/route-health',
    [requireInternalKey, requireModules('delivery')],
    controller.upsertRouteHealth
  )
  router.get(
    '/delivery/access-requests/:requestId',
    [
      requireInternalKeyOrSession({
        permission: 'settings.edit',
        module: 'delivery',
      }),
      guardAccessRequest,
    ],
    controller.retrieveAccessRequest
  )
  router.post(
    '/delivery/access-requests/:requestId/decision',
    [
      requireInternalKeyOrSession({
        permission: 'settings.edit',
        module: 'delivery',
      }),
      guardAccessRequest,
    ],
    controller.decideAccessRequest
  )
  router.post(
    '/delivery/delegation-tokens/verify',
    [requireInternalKey, requireModules('delivery')],
    delegationRateLimit('verify'),
    controller.verifyDelegationToken
  )
  router.post(
    '/delivery/delegation-tokens/:tokenId/revoke',
    [requireInternalKey, requireModules('delivery'), guardDelegationToken],
    delegationRateLimit('revoke'),
    controller.revokeDelegationToken
  )
  router.post(
    '/delivery/delegation-tokens/:tokenId/refresh',
    [requireInternalKey, requireModules('delivery'), guardDelegationToken],
    controller.refreshDelegationToken
  )
  router.post(
    '/delivery/delegation-tokens/purge-expired',
    [requireInternalKey, requireModules('delivery')],
    delegationRateLimit('purge'),
    controller.purgeExpiredDelegationTokens
  )

  router.get(
    '/delivery/runs/:runId/verifications',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.listChecks
  )
  router.post(
    '/delivery/runs/:runId/verifications',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.createCheck
  )
  router.get(
    '/delivery/verifications/:checkId',
    [requireInternalKey, requireModules('delivery'), guardVerification],
    controller.retrieveCheck
  )
  router.patch(
    '/delivery/verifications/:checkId',
    [requireInternalKey, requireModules('delivery'), guardVerification],
    controller.updateCheck
  )

  router.get(
    '/delivery/issues/:issueRef/acceptance-criteria',
    [requireInternalKey, requireModules('delivery'), guardIssue],
    controller.listCriteria
  )
  router.post(
    '/delivery/issues/:issueRef/acceptance-criteria',
    [requireInternalKey, requireModules('delivery'), guardIssue],
    controller.createCriterion
  )
  router.get(
    '/delivery/acceptance-criteria/:criterionId',
    [requireInternalKey, requireModules('delivery'), guardCriterion],
    controller.retrieveCriterion
  )
  router.patch(
    '/delivery/acceptance-criteria/:criterionId',
    [requireInternalKey, requireModules('delivery'), guardCriterion],
    controller.updateCriterion
  )
  router.delete(
    '/delivery/acceptance-criteria/:criterionId',
    [requireInternalKey, requireModules('delivery'), guardCriterion],
    controller.deleteCriterion
  )

  router.post(
    '/delivery/executions/:executionId/changes',
    [
      requireInternalKey,
      requireModules('delivery'),
      guardExecution,
      guardReporter,
    ],
    controller.recordExecutionChange
  )
  router.post(
    '/delivery/runs/:runId/commits',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.recordCommit
  )
  router.get(
    '/delivery/attribution',
    [
      requireInternalKey,
      requireModules('delivery'),
      attachOrganizationProjectScope(),
    ],
    controller.getAttribution
  )

  return router
}
