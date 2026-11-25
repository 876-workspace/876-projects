import { requireModules } from '../../http/module-access.js'
import { Router } from 'express'

import {
  requireInternalKey,
  requireOperatorReadOrInternal,
} from '../../http/internal-auth.js'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import * as controller from './delivery.controller.js'
import * as accounts from './delivery.accounts-controller.js'
import * as planCatalog from './delivery.plan-catalog-controller.js'
import * as machines from './delivery.machine-controller.js'
import { delegationRateLimit } from './delivery.delegation-rate-limit.js'
import { createOperationLocksRouter } from './delivery.locks-routes.js'
import { createDaemonCommandsRouter } from './delivery.commands-routes.js'

export function createDeliveryRouter(): Router {
  const router = Router({ mergeParams: true })
  const machineOperator = [requireInternalKey, requireModules('delivery')]
  router.post('/delivery/machines/enroll', machineOperator, machines.enroll)
  router.post('/delivery/machines/:machineId/heartbeat', machines.heartbeat)
  router.post(
    '/delivery/machines/:machineId/drain',
    machineOperator,
    machines.drain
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
    machineOperator,
    machines.runCleanup
  )
  router.get('/delivery/fleet', machineOperator, machines.fleet)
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
  router.post(
    '/delivery/runs/:runId/workflow',
    [requireInternalKey, requireModules('delivery')],
    controller.applyRunWorkflow
  )
  router.post(
    '/delivery/reports/:reportId/promote',
    [requireInternalKey, requireModules('delivery', 'documentation')],
    controller.promoteReport
  )
  router.post(
    '/delivery/runs/:runId/operator-finalize',
    [requireInternalKey, requireModules('delivery')],
    controller.operatorFinalizeRun
  )
  router.post(
    '/delivery/runs/:runId/retry-issue-lifecycle',
    [requireInternalKey, requireModules('delivery')],
    controller.retryIssueLifecycle
  )
  router.post(
    '/delivery/runs/:runId/resume',
    [requireInternalKey, requireModules('delivery')],
    controller.requestRunResume
  )
  router.get(
    '/delivery/lifecycle-health',
    [requireInternalKey, requireModules('delivery')],
    controller.getLifecycleDiagnostics
  )

  router.get(
    '/delivery/projects/:projectId/development-policy',
    [requireInternalKey, requireModules('delivery')],
    controller.getDevelopmentPolicy
  )
  router.patch(
    '/delivery/projects/:projectId/development-policy',
    [requireInternalKey, requireModules('delivery')],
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
  router.get(
    '/delivery/reports',
    [requireInternalKey, requireModules('delivery')],
    controller.listExecutionReports
  )
  router.get(
    '/delivery/reports/:reportId',
    [requireInternalKey, requireModules('delivery')],
    controller.retrieveExecutionReport
  )
  router.post(
    '/delivery/reports/:reportId/finalize',
    [requireInternalKey, requireModules('delivery')],
    controller.finalizeExecutionReport
  )
  router.get(
    '/delivery/runs/:runId/reports',
    [requireInternalKey, requireModules('delivery')],
    controller.listReportsByRun
  )
  router.get(
    '/delivery/executions/:executionId/reports',
    [requireInternalKey, requireModules('delivery')],
    controller.listReportsByExecution
  )
  router.post(
    '/delivery/executions/:executionId/reports',
    [requireInternalKey, requireModules('delivery')],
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
    [requireInternalKey, requireModules('delivery')],
    controller.linkProjectRepository
  )
  router.delete(
    '/delivery/repositories/:repositoryId/projects/:projectId',
    [requireInternalKey, requireModules('delivery')],
    controller.unlinkProjectRepository
  )
  router.get(
    '/delivery/projects/:projectId/repositories',
    [requireInternalKey, requireModules('delivery')],
    controller.listProjectRepositories
  )

  router.get(
    '/delivery/issues/:issueRef/runs',
    [requireOperatorReadOrInternal, requireModules('delivery')],
    controller.listRuns
  )
  router.post(
    '/delivery/issues/:issueRef/runs',
    [requireInternalKey, requireModules('delivery')],
    controller.createRun
  )
  router.get(
    '/delivery/issues/:issueRef/delivery-projection',
    [requireInternalKey, requireModules('delivery')],
    controller.getIssueDeliveryProjection
  )
  router.get(
    '/delivery/runs/:runId',
    [requireOperatorReadOrInternal, requireModules('delivery')],
    controller.retrieveRun
  )
  router.get(
    '/delivery/runs/:runId/plan-adoptions',
    [requireInternalKey, requireModules('delivery')],
    controller.listRunPlanAdoptions
  )
  router.patch(
    '/delivery/runs/:runId',
    [requireInternalKey, requireModules('delivery')],
    controller.updateRun
  )
  router.post(
    '/delivery/runs/:runId/complete',
    [requireInternalKey, requireModules('delivery')],
    controller.completeRun
  )
  router.post(
    '/delivery/runs/:runId/finalize',
    [requireInternalKey, requireModules('delivery')],
    controller.finalizeRun
  )
  router.get(
    '/delivery/runs/:runId/cleanup-receipt',
    [requireOperatorReadOrInternal, requireModules('delivery')],
    controller.getCleanupReceipt
  )
  router.put(
    '/delivery/runs/:runId/cleanup-receipt',
    [requireInternalKey, requireModules('delivery')],
    controller.upsertCleanupReceipt
  )
  router.get(
    '/delivery/cleanup-receipts/:receiptId',
    [requireOperatorReadOrInternal, requireModules('delivery')],
    controller.retrieveCleanupReceipt
  )
  router.get(
    '/delivery/runs/:runId/context/compact',
    [requireInternalKey, requireModules('delivery')],
    controller.getCompactRunContext
  )
  router.get(
    '/delivery/runs/:runId/context',
    [requireInternalKey, requireModules('delivery')],
    controller.getRunContext
  )
  router.get(
    '/delivery/runs/:runId/handoff',
    [requireInternalKey, requireModules('delivery')],
    controller.getRunHandoff
  )
  router.get(
    '/delivery/runs/:runId/activity',
    [requireInternalKey, requireModules('delivery')],
    controller.getRunActivity
  )

  router.get(
    '/delivery/runs/:runId/steps',
    [requireInternalKey, requireModules('delivery')],
    controller.listSteps
  )
  router.post(
    '/delivery/runs/:runId/steps',
    [requireInternalKey, requireModules('delivery')],
    controller.createStep
  )
  router.get(
    '/delivery/steps/:stepId',
    [requireInternalKey, requireModules('delivery')],
    controller.retrieveStep
  )
  router.patch(
    '/delivery/steps/:stepId',
    [requireInternalKey, requireModules('delivery')],
    controller.updateStep
  )
  router.delete(
    '/delivery/steps/:stepId',
    [requireInternalKey, requireModules('delivery')],
    controller.deleteStep
  )

  router.get(
    '/delivery/issues/:issueRef/plan',
    [requireInternalKey, requireModules('delivery')],
    controller.getIssuePlan
  )
  router.post(
    '/delivery/issues/:issueRef/plan',
    [requireInternalKey, requireModules('delivery')],
    controller.upsertIssuePlan
  )
  router.get(
    '/delivery/issues/:issueRef/plan/history',
    [requireInternalKey, requireModules('delivery')],
    controller.listIssuePlanHistory
  )

  router.get(
    '/delivery/runs/:runId/plan',
    [requireInternalKey, requireModules('delivery')],
    controller.getPlan
  )
  router.post(
    '/delivery/runs/:runId/plan',
    [requireInternalKey, requireModules('delivery')],
    controller.upsertPlan
  )
  router.get(
    '/delivery/runs/:runId/plan/history',
    [requireInternalKey, requireModules('delivery')],
    controller.listPlanHistory
  )

  router.get(
    '/delivery/runs/:runId/briefs',
    [requireInternalKey, requireModules('delivery')],
    controller.listBriefs
  )
  router.post(
    '/delivery/runs/:runId/briefs',
    [requireInternalKey, requireModules('delivery')],
    controller.createBrief
  )
  router.get(
    '/delivery/briefs/:briefId',
    [requireInternalKey, requireModules('delivery')],
    controller.retrieveBrief
  )
  router.patch(
    '/delivery/briefs/:briefId',
    [requireInternalKey, requireModules('delivery')],
    controller.updateBrief
  )
  router.delete(
    '/delivery/briefs/:briefId',
    [requireInternalKey, requireModules('delivery')],
    controller.deleteBrief
  )
  router.get(
    '/delivery/briefs/:briefId/context',
    [requireInternalKey, requireModules('delivery')],
    controller.getBriefContext
  )
  router.post(
    '/delivery/briefs/:briefId/attempts',
    [requireInternalKey, requireModules('delivery')],
    controller.joinBriefAttempt
  )
  router.get(
    '/delivery/briefs/:briefId/revisions',
    [requireInternalKey, requireModules('delivery')],
    controller.listBriefRevisions
  )
  router.get(
    '/delivery/briefs/:briefId/executions',
    [requireInternalKey, requireModules('delivery')],
    controller.listBriefAttempts
  )
  router.get(
    '/delivery/briefs/:briefId/notes',
    [requireInternalKey, requireModules('delivery')],
    controller.listBriefNotes
  )
  router.post(
    '/delivery/briefs/:briefId/notes',
    [requireInternalKey, requireModules('delivery')],
    controller.createBriefNote
  )
  router.post(
    '/delivery/briefs/:briefId/notes/:noteId/resolve',
    [requireInternalKey, requireModules('delivery')],
    controller.resolveBriefNote
  )

  router.get(
    '/delivery/runs/:runId/dependencies',
    [requireInternalKey, requireModules('delivery')],
    controller.listDependencies
  )
  router.post(
    '/delivery/runs/:runId/dependencies',
    [requireInternalKey, requireModules('delivery')],
    controller.createDependency
  )
  router.delete(
    '/delivery/dependencies/:dependencyId',
    [requireInternalKey, requireModules('delivery')],
    controller.deleteDependency
  )

  router.get(
    '/delivery/runs/:runId/decisions',
    [requireInternalKey, requireModules('delivery')],
    controller.listDecisions
  )
  router.post(
    '/delivery/runs/:runId/decisions',
    [requireInternalKey, requireModules('delivery')],
    controller.createDecision
  )
  router.get(
    '/delivery/plans/:planId/decisions',
    [requireInternalKey, requireModules('delivery')],
    controller.listPlanDecisions
  )
  router.post(
    '/delivery/plans/:planId/decisions',
    [requireInternalKey, requireModules('delivery')],
    controller.createPlanDecision
  )
  router.get(
    '/delivery/plans/:planId/decisions/by-number/:number',
    [requireInternalKey, requireModules('delivery')],
    controller.retrieveDecisionByNumber
  )
  router.get(
    '/delivery/phases/:phaseId/decisions',
    [requireInternalKey, requireModules('delivery')],
    controller.listPhaseDecisions
  )
  router.post(
    '/delivery/phases/:phaseId/decisions',
    [requireInternalKey, requireModules('delivery')],
    controller.createPhaseDecision
  )
  router.get(
    '/delivery/phases/:phaseId/briefs',
    [requireInternalKey, requireModules('delivery')],
    controller.listPhaseBriefs
  )
  router.post(
    '/delivery/phases/:phaseId/briefs',
    [requireInternalKey, requireModules('delivery')],
    controller.createPhaseBrief
  )
  router.get(
    '/delivery/work-context',
    [requireInternalKey, requireModules('delivery')],
    controller.getWorkContext
  )
  router.post(
    '/delivery/plans/:planId/coordinator',
    [requireInternalKey, requireModules('delivery')],
    controller.claimPlanCoordinator
  )
  router.get(
    '/delivery/projects/:projectId/decisions/checks',
    [requireInternalKey, requireModules('delivery')],
    controller.decisionChecks
  )
  router.get(
    '/delivery/projects/:projectId/decisions',
    [requireInternalKey, requireModules('delivery')],
    controller.listProjectDecisions
  )
  router.post(
    '/delivery/executions/:executionId/usage',
    [requireInternalKey, requireModules('delivery')],
    controller.recordUsage
  )
  router.post(
    '/delivery/limit-snapshots',
    [requireInternalKey, requireModules('delivery')],
    controller.recordLimitSnapshots
  )
  router.get(
    '/delivery/usage/summary',
    [requireInternalKey, requireModules('delivery')],
    controller.usageSummary
  )
  router.post(
    '/delivery/projects/:projectId/plan-imports',
    [requireInternalKey, requireModules('delivery')],
    controller.importPlan
  )
  router.post(
    '/delivery/projects/:projectId/plan-reconcile',
    [requireInternalKey, requireModules('delivery')],
    controller.reconcilePlans
  )
  router.get(
    '/delivery/decisions/:decisionId',
    [requireInternalKey, requireModules('delivery')],
    controller.retrieveDecision
  )
  router.patch(
    '/delivery/decisions/:decisionId',
    [requireInternalKey, requireModules('delivery')],
    controller.updateDecision
  )
  router.get(
    '/delivery/decisions/:decisionId/revisions',
    [requireInternalKey, requireModules('delivery')],
    controller.decisionHistory
  )
  router.get(
    '/delivery/decisions/:decisionId/impact',
    [requireInternalKey, requireModules('delivery')],
    controller.decisionImpact
  )
  router.get(
    '/delivery/decisions/:decisionId/references',
    [requireInternalKey, requireModules('delivery')],
    controller.listDecisionReferences
  )
  router.patch(
    '/delivery/decisions/:decisionId/references',
    [requireInternalKey, requireModules('delivery')],
    controller.updateDecisionReferences
  )
  router.get(
    '/delivery/decision-references',
    [requireInternalKey, requireModules('delivery')],
    controller.listTargetDecisionReferences
  )

  router.get(
    '/delivery/runs/:runId/executions',
    [requireInternalKey, requireModules('delivery')],
    controller.listExecutions
  )
  router.post(
    '/delivery/runs/:runId/executions',
    [requireInternalKey, requireModules('delivery')],
    controller.createExecution
  )
  router.get(
    '/delivery/executions/:executionId',
    [requireInternalKey, requireModules('delivery')],
    controller.retrieveExecution
  )
  router.patch(
    '/delivery/executions/:executionId',
    [requireInternalKey, requireModules('delivery')],
    controller.updateExecution
  )
  router.post(
    '/delivery/executions/:executionId/report',
    [requireInternalKey, requireModules('delivery')],
    controller.submitExecutionReport
  )
  router.post(
    '/delivery/executions/:executionId/policy-eligibility',
    [requireInternalKey, requireModules('delivery')],
    controller.checkExecutionPolicyEligibility
  )
  router.post(
    '/delivery/executions/:executionId/accept',
    [requireInternalKey, requireModules('delivery')],
    controller.acceptExecution
  )
  router.post(
    '/delivery/executions/:executionId/delegation-tokens',
    [requireInternalKey, requireModules('delivery')],
    delegationRateLimit('issue'),
    controller.issueDelegationToken
  )
  router.post(
    '/delivery/executions/:executionId/runtime-binding',
    [requireInternalKey, requireModules('delivery')],
    controller.bindDelegationRuntime
  )
  router.post(
    '/delivery/executions/:executionId/runtime-update',
    [requireInternalKey, requireModules('delivery')],
    controller.updateDelegationRuntime
  )
  router.post(
    '/delivery/executions/:executionId/access-requests',
    [requireInternalKey, requireModules('delivery')],
    controller.createAccessRequest
  )
  router.post(
    '/delivery/delegations',
    [requireInternalKey, requireModules('delivery')],
    controller.createDelegation
  )
  router.get(
    '/delivery/executions/:executionId/delegations',
    [requireInternalKey, requireModules('delivery')],
    controller.listDelegations
  )
  router.get(
    '/delivery/executions/:executionId/notices',
    [requireInternalKey, requireModules('delivery')],
    controller.listExecutionNotices
  )
  router.post(
    '/delivery/executions/:executionId/notices/seen',
    [requireInternalKey, requireModules('delivery')],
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
    [requireInternalKey, requireModules('delivery')],
    delegationRateLimit('revoke'),
    controller.revokeDelegationToken
  )
  router.post(
    '/delivery/delegation-tokens/:tokenId/refresh',
    [requireInternalKey, requireModules('delivery')],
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
    [requireInternalKey, requireModules('delivery')],
    controller.listChecks
  )
  router.post(
    '/delivery/runs/:runId/verifications',
    [requireInternalKey, requireModules('delivery')],
    controller.createCheck
  )
  router.get(
    '/delivery/verifications/:checkId',
    [requireInternalKey, requireModules('delivery')],
    controller.retrieveCheck
  )
  router.patch(
    '/delivery/verifications/:checkId',
    [requireInternalKey, requireModules('delivery')],
    controller.updateCheck
  )

  router.get(
    '/delivery/issues/:issueRef/acceptance-criteria',
    [requireInternalKey, requireModules('delivery')],
    controller.listCriteria
  )
  router.post(
    '/delivery/issues/:issueRef/acceptance-criteria',
    [requireInternalKey, requireModules('delivery')],
    controller.createCriterion
  )
  router.get(
    '/delivery/acceptance-criteria/:criterionId',
    [requireInternalKey, requireModules('delivery')],
    controller.retrieveCriterion
  )
  router.patch(
    '/delivery/acceptance-criteria/:criterionId',
    [requireInternalKey, requireModules('delivery')],
    controller.updateCriterion
  )
  router.delete(
    '/delivery/acceptance-criteria/:criterionId',
    [requireInternalKey, requireModules('delivery')],
    controller.deleteCriterion
  )

  router.post(
    '/delivery/executions/:executionId/changes',
    [requireInternalKey, requireModules('delivery')],
    controller.recordExecutionChange
  )
  router.post(
    '/delivery/runs/:runId/commits',
    [requireInternalKey, requireModules('delivery')],
    controller.recordCommit
  )
  router.get(
    '/delivery/attribution',
    [requireInternalKey, requireModules('delivery')],
    controller.getAttribution
  )

  return router
}
