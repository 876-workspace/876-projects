import {
  invalidateRequestMemo,
  memoizeRequest,
} from '../../platform/request-memo.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { readRunMilestones } from './delivery.milestone-service.js'
import { readRunAttempts } from './delivery.attempt-service.js'
import {
  nowUnixSeconds,
  nullableToDbUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import * as issues from '../issues/index.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import * as plans from '../plans/index.js'
import { resolveTenantSession } from '../harness-sessions/index.js'
import * as repository from './delivery.repository.js'
import * as decisionNumbers from './delivery.decision-number.repository.js'
import * as decisionDependents from './delivery.decision-dependents.repository.js'
import { emitDeliveryEvent, resolveEventActor } from './delivery.event-write.js'
import {
  canTransitionRun,
  isTerminalRunStatus,
  runLifecycleCapabilities,
} from './delivery.lifecycle.js'
import { runStatusSchema } from './delivery.schemas.js'
import { completeRun } from './delivery.finalization-service.js'
export {
  completeRun,
  retryIssueLifecycle,
} from './delivery.finalization-service.js'
import { buildRunPolicySnapshot } from './delivery.policy-snapshot.js'
import { ensurePolicy } from './delivery.policy-repository.js'

const DECLARED_WAIT_MAX_SECONDS = 4 * 60 * 60
export type { CompletionBlocker } from '@876/projects/contracts'
import { redactSecretsIn } from '@876/projects/secret-shapes'

export function expirePendingAccessRequests(
  ...args: Parameters<typeof repository.expirePendingAccessRequests>
) {
  return repository.expirePendingAccessRequests(...args)
}

export function hasRecentActivity(
  ...args: Parameters<typeof repository.hasRecentActivity>
) {
  return repository.hasRecentActivity(...args)
}

export function takeOverExecutions(
  ...args: Parameters<typeof repository.takeOverExecutions>
) {
  return repository.takeOverExecutions(...args)
}

export function withRunTransaction<T>(
  ...args: Parameters<typeof repository.withRunTransaction<T>>
) {
  return repository.withRunTransaction<T>(...args)
}

export function reconcileExpiredDelegateCommands(
  ...args: Parameters<typeof repository.reconcileExpiredDelegateCommands>
) {
  return repository.reconcileExpiredDelegateCommands(...args)
}

export function allocateDecisionNumber(
  ...args: Parameters<typeof decisionNumbers.allocateDecisionNumber>
) {
  return decisionNumbers.allocateDecisionNumber(...args)
}

export function flagDecisionDependentsForReview(
  ...args: Parameters<typeof decisionDependents.flagDecisionDependentsForReview>
) {
  return decisionDependents.flagDecisionDependentsForReview(...args)
}

export function listModuleDecisionLinks(
  ...args: Parameters<typeof decisionDependents.listModuleDecisionLinks>
) {
  return decisionDependents.listModuleDecisionLinks(...args)
}
async function validateRunPlanPin(
  organizationId: string,
  projectId: string,
  issueId: string,
  planId: string | null | undefined,
  revisionId: string | null | undefined
) {
  if (!planId && !revisionId) return null
  if (!planId || !revisionId)
    return getError('projects/invalid-request', {
      description: 'Plan and revision must be supplied together.',
    })
  const snapshot = await plans.retrievePlanSnapshot(
    organizationId,
    projectId,
    planId,
    revisionId
  )
  if (snapshot.error !== null) return snapshot.error
  if (
    snapshot.data.page.issueId === issueId &&
    (snapshot.data.page.kind === 'plan' ||
      snapshot.data.page.kind === 'issue-plan')
  )
    return null
  // A delivery Plan can explicitly plan several Issues; the legacy page
  // projection contains only one primary Issue.
  const plan = await plans.retrieve(organizationId, projectId, planId)
  if (plan.error) return plan.error
  const issueLinks = plan.data.associations.filter(
    (link) =>
      link.targetType === 'issue' &&
      (link.relation === 'plans' || link.relation === 'primary_plan')
  )
  if (
    issueLinks.some((link) => link.targetId === issueId) ||
    (issueLinks.length === 0 && snapshot.data.page.issueId === null)
  )
    return null
  return getError('projects/invalid-request', {
    description: 'The pinned Plan must belong to the Run Issue.',
  })
}
import type {
  CreateCriterionBody,
  CreateRepositoryBody,
  CreateRunBody,
  UpdateCriterionBody,
  UpdateRepositoryBody,
  UpdateRunBody,
  UpsertCleanupReceiptBody,
} from './delivery.schemas.js'
import {
  buildCleanupRecovery,
  serializeAcceptanceCriterion,
  serializeCleanupReceipt,
  serializeDeliveryModuleState,
  serializeRun,
  serializeRunPlanAdoption,
  serializeProjectRepository,
  serializeRepository,
  type RunRow,
  type SerializedAcceptanceCriterion,
  type SerializedCleanupReceipt,
  type SerializedDeliveryModuleState,
  type SerializedRun,
  type SerializedProjectRepository,
  type SerializedRepository,
} from './delivery.serializers.js'

export const DELIVERY_MODULE_KEY = 'delivery'

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

type TenantRow = { id: string }

async function resolveTenant(
  organizationId: string
): Promise<ServiceResult<TenantRow>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  return { data: tenant, error: null }
}

export async function requireDeliveryEnabled(
  tenantId: string
): Promise<ProjectsError | null> {
  const state = await memoizeRequest(`delivery-module:${tenantId}`, () =>
    repository.getModuleState(tenantId, DELIVERY_MODULE_KEY)
  )
  if (state && !state.isEnabled) return getError('projects/delivery-disabled')
  return null
}

export async function resolveEnabledTenant(
  organizationId: string
): Promise<ServiceResult<TenantRow>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error !== null) return resolved
  const disabled = await requireDeliveryEnabled(resolved.data.id)
  if (disabled !== null) return { data: null, error: disabled }
  return resolved
}

export async function ensureTenantAccountRefSalt(
  tenantId: string
): Promise<string> {
  return tenants.ensureAccountRefSalt(tenantId)
}

export async function resolveRun(
  tenantId: string,
  runId: string
): Promise<ServiceResult<RunRow>> {
  const run = await repository.retrieveRun(tenantId, runId)
  if (!run)
    return {
      data: null,
      error: getError('projects/run-not-found'),
    }
  return { data: run, error: null }
}

export function runIsMutable(run: { status: string }): boolean {
  return !isTerminalRunStatus(run.status)
}

export function assertRunMutable(run: {
  status: string
}): ProjectsError | null {
  if (!runIsMutable(run)) return getError('projects/run-immutable')
  return null
}

export async function validateExecution(
  tenantId: string,
  runId: string,
  executionId: string | null | undefined
): Promise<ProjectsError | null> {
  if (executionId === null || executionId === undefined) return null
  const execution = await repository.retrieveExecution(tenantId, executionId)
  if (!execution || execution.runId !== runId)
    return getError('projects/execution-not-found')
  return null
}

async function resolveIssue(organizationId: string, issueRef: string) {
  const result = await issues.retrieve(organizationId, issueRef)
  return result.error === null && result.data.projectId
    ? { ...result.data, projectId: result.data.projectId }
    : null
}

function now() {
  return toDbUnixSeconds(nowUnixSeconds())
}

export async function getModuleState(
  organizationId: string
): Promise<ServiceResult<SerializedDeliveryModuleState>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const row = await repository.getModuleState(
    resolved.data.id,
    DELIVERY_MODULE_KEY
  )
  return {
    data: serializeDeliveryModuleState(row, DELIVERY_MODULE_KEY),
    error: null,
  }
}

export async function setModuleState(
  organizationId: string,
  isEnabled: boolean
): Promise<ServiceResult<SerializedDeliveryModuleState>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const timestamp = now()
  invalidateRequestMemo()
  const row = await repository.saveModuleState({
    id: generateId('organizationModule'),
    tenantId: resolved.data.id,
    module: DELIVERY_MODULE_KEY,
    isEnabled,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  return {
    data: serializeDeliveryModuleState(row, DELIVERY_MODULE_KEY),
    error: null,
  }
}

export async function listRepositories(
  organizationId: string
): Promise<ServiceResult<SerializedRepository[]>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const rows = await repository.listRepositories(resolved.data.id)
  return { data: rows.map(serializeRepository), error: null }
}

export async function createRepository(
  organizationId: string,
  body: CreateRepositoryBody
): Promise<ServiceResult<SerializedRepository>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const timestamp = now()
  const row = await repository.createRepository({
    id: generateId('repository'),
    tenantId: resolved.data.id,
    name: body.name,
    url: body.url ?? null,
    providerKey: body.providerKey ?? null,
    defaultBranch: body.defaultBranch ?? null,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  return { data: serializeRepository(row), error: null }
}

export async function retrieveRepository(
  organizationId: string,
  repositoryId: string
): Promise<ServiceResult<SerializedRepository>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const row = await repository.retrieveRepository(
    resolved.data.id,
    repositoryId
  )
  if (!row)
    return { data: null, error: getError('projects/repository-not-found') }
  return { data: serializeRepository(row), error: null }
}

export async function updateRepository(
  organizationId: string,
  repositoryId: string,
  body: UpdateRepositoryBody
): Promise<ServiceResult<SerializedRepository>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const existing = await repository.retrieveRepository(
    resolved.data.id,
    repositoryId
  )
  if (!existing)
    return { data: null, error: getError('projects/repository-not-found') }
  const row = await repository.updateRepository(existing.id, {
    ...(body.name !== undefined ? { name: body.name } : {}),
    ...(body.url !== undefined ? { url: body.url } : {}),
    ...(body.providerKey !== undefined
      ? { providerKey: body.providerKey }
      : {}),
    ...(body.defaultBranch !== undefined
      ? { defaultBranch: body.defaultBranch }
      : {}),
    updatedAt: now(),
  })
  return { data: serializeRepository(row), error: null }
}

export async function deleteRepository(
  organizationId: string,
  repositoryId: string
): Promise<
  ServiceResult<{ object: 'projects.repository'; id: string; deleted: true }>
> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const existing = await repository.retrieveRepository(
    resolved.data.id,
    repositoryId
  )
  if (!existing)
    return { data: null, error: getError('projects/repository-not-found') }
  await repository.deleteRepository(existing.id)
  return {
    data: { object: 'projects.repository', id: repositoryId, deleted: true },
    error: null,
  }
}

export async function listProjectRepositories(
  organizationId: string,
  projectId: string
): Promise<ServiceResult<SerializedProjectRepository[]>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const project = await projects.resolveProject(resolved.data.id, projectId)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const rows = await repository.listProjectRepositoriesByProject(
    resolved.data.id,
    project.id
  )
  return { data: rows.map(serializeProjectRepository), error: null }
}

export async function linkProjectRepository(
  organizationId: string,
  repositoryId: string,
  projectId: string,
  rootPath?: string
): Promise<ServiceResult<SerializedProjectRepository>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const repoRow = await repository.retrieveRepository(
    resolved.data.id,
    repositoryId
  )
  if (!repoRow)
    return { data: null, error: getError('projects/repository-not-found') }
  const project = await projects.resolveProject(resolved.data.id, projectId)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const existing = await repository.retrieveProjectRepository(
    resolved.data.id,
    project.id,
    repoRow.id
  )
  if (existing) {
    const row =
      rootPath !== undefined && rootPath !== (existing.rootPath ?? '')
        ? await repository.updateProjectRepositoryRoot(
            resolved.data.id,
            existing.id,
            rootPath,
            now()
          )
        : existing
    return { data: serializeProjectRepository(row), error: null }
  }
  const timestamp = now()
  const row = await repository.createProjectRepository({
    rootPath: rootPath ?? '',
    id: generateId('projectRepository'),
    tenantId: resolved.data.id,
    projectId: project.id,
    repositoryId: repoRow.id,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  return { data: serializeProjectRepository(row), error: null }
}

export async function unlinkProjectRepository(
  organizationId: string,
  repositoryId: string,
  projectId: string
): Promise<
  ServiceResult<{
    object: 'projects.project-repository'
    id: string
    deleted: true
  }>
> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const project = await projects.resolveProject(resolved.data.id, projectId)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const existing = await repository.retrieveProjectRepository(
    resolved.data.id,
    project.id,
    repositoryId
  )
  if (!existing)
    return {
      data: null,
      error: getError('projects/project-repository-not-found'),
    }
  await repository.deleteProjectRepository(existing.id)
  return {
    data: {
      object: 'projects.project-repository',
      id: existing.id,
      deleted: true,
    },
    error: null,
  }
}

export async function listRuns(
  organizationId: string,
  issueRef: string,
  readAuthority: 'product' | 'operator' = 'product',
  limit?: number
): Promise<ServiceResult<SerializedRun[]>> {
  const resolved = await (
    readAuthority === 'operator' ? resolveTenant : resolveEnabledTenant
  )(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const issue = await resolveIssue(organizationId, issueRef)
  if (!issue) return { data: null, error: getError('projects/issue-not-found') }
  const rows = await repository.listRunsByIssue(
    resolved.data.id,
    issue.id,
    limit
  )
  const milestones = await readRunMilestones(
    resolved.data.id,
    rows.map((row) => row.id)
  )
  const attempts = await readRunAttempts(
    resolved.data.id,
    rows.map((row) => row.id)
  )
  return {
    data: rows.map((row) => ({
      ...serializeRun(row),
      milestones: milestones.get(row.id) ?? [],
      attempts: attempts.get(row.id) ?? [],
    })),
    error: null,
  }
}

export type CreateRunResult = {
  run: SerializedRun
  created: boolean
}

class SupersessionRejected extends Error {
  constructor(readonly failure: ProjectsError) {
    super(failure.message)
  }
}

export async function createRun(
  organizationId: string,
  issueRef: string,
  body: CreateRunBody
): Promise<ServiceResult<CreateRunResult>> {
  if (!body.title?.trim() || /^run\s*#?\s*\d+$/i.test(body.title.trim())) {
    return { data: null, error: getError('projects/run-title-required') }
  }
  const resolved = await resolveEnabledTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const issue = await resolveIssue(organizationId, issueRef)
  if (!issue) return { data: null, error: getError('projects/issue-not-found') }
  if (body.sourceRef) {
    const existing = await repository.retrieveRunBySourceRef(
      resolved.data.id,
      body.sourceRef
    )
    if (existing)
      return {
        data: { run: serializeRun(existing), created: false },
        error: null,
      }
  }
  if (body.supersedesRunId) {
    const predecessor = await repository.retrieveRun(
      resolved.data.id,
      body.supersedesRunId
    )
    if (
      !predecessor ||
      predecessor.issueId !== issue.id ||
      isTerminalRunStatus(predecessor.status)
    )
      return {
        data: null,
        error: getError('projects/invalid-request', {
          description: 'Supersession requires an unfinished Run on this Issue.',
        }),
      }
  }
  const timestamp = now()
  const sessionError = await resolveTenantSession(
    resolved.data.id,
    body.harnessSessionId,
    issue.projectId
  )
  if (sessionError !== null) return { data: null, error: sessionError }
  const pinError = await validateRunPlanPin(
    organizationId,
    issue.projectId,
    issue.id,
    body.planId,
    body.planRevisionId
  )
  if (pinError !== null) return { data: null, error: pinError }
  // New Runs always pin their expectations. If policy state cannot be read,
  // do not create a v2 Run that would later be misclassified as legacy.
  const policyRow = await ensurePolicy({
    id: generateId('developmentTrackingPolicy'),
    tenantId: resolved.data.id,
    projectId: issue.projectId,
    timestamp,
  })
  const trackingPolicySnapshot = JSON.stringify(
    buildRunPolicySnapshot({
      trackingMode: policyRow.trackingMode,
      planPolicy: policyRow.planPolicy,
      reportPolicy: policyRow.reportPolicy,
      verificationPolicy: policyRow.verificationPolicy,
      docsImpactPolicy: policyRow.docsImpactPolicy,
      docsEnforcementPolicy: policyRow.docsEnforcementPolicy ?? undefined,
      reconciliationPolicy: policyRow.reconciliationPolicy ?? undefined,
      developmentLinkPolicy: policyRow.developmentLinkPolicy ?? undefined,
    })
  )
  const successorInput = {
    id: generateId('run'),
    tenantId: resolved.data.id,
    issueId: issue.id,
    projectId: issue.projectId,
    title: body.title,
    strategy: body.strategy ?? 'direct',
    baseBranch: body.baseBranch ?? null,
    workingBranch: body.workingBranch ?? null,
    targets: body.targets ?? [],
    sourceRef: body.sourceRef ?? null,
    createdByUserId: body.createdByUserId ?? null,
    planId: body.planId ?? null,
    planRevisionId: body.planRevisionId ?? null,
    harnessSessionId: body.harnessSessionId ?? null,
    executionPattern: body.executionPattern ?? null,
    baseRevision: body.baseRevision ?? null,
    result: body.result ?? null,
    completionSummary: redactSecretsIn(body.completionSummary ?? null),
    trackingPolicySnapshot,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  const createSuccessor = (transaction?: Prisma.TransactionClient) =>
    transaction
      ? repository.createNumberedRun(successorInput, transaction)
      : repository.createNumberedRun(successorInput)
  let row: RunRow
  if (body.supersedesRunId) {
    try {
      const successor = await repository.withRunTransaction(
        resolved.data.id,
        body.supersedesRunId,
        async (transaction, predecessor) => {
          if (
            predecessor.issueId !== issue.id ||
            isTerminalRunStatus(predecessor.status)
          )
            throw new SupersessionRejected(getError('projects/run-immutable'))
          const successor = await createSuccessor(transaction)
          const superseded = await completeRun(
            organizationId,
            predecessor.id,
            {
              result: 'interrupted',
              supersededByRunId: successor.id,
              completionSummary:
                'Explicitly superseded by a new authorized implementation attempt. The previous attempt ended without a trustworthy recorded outcome.',
            },
            null,
            true,
            transaction
          )
          if (superseded.error) throw new SupersessionRejected(superseded.error)
          return successor
        }
      )
      if (!successor)
        return { data: null, error: getError('projects/run-not-found') }
      row = successor
    } catch (error) {
      if (error instanceof SupersessionRejected)
        return { data: null, error: error.failure }
      throw error
    }
  } else row = await createSuccessor()
  await emitDeliveryEvent(resolved.data.id, {
    projectId: issue.projectId,
    issueId: issue.id,
    runId: row.id,
    subjectType: 'run',
    subjectId: row.id,
    eventType: 'run.created',
    actorType: body.createdByUserId ? 'user' : 'system',
    actorUserId: body.createdByUserId ?? null,
    actorExecutionId: null,
    metadata: { strategy: row.strategy },
  })
  if (row.createdByUserId) {
    await issues.update(
      organizationId,
      issue.id,
      {},
      {
        actor: { type: 'system' },
        createSource: 'api',
        autoAssign: {
          reason: 'run-started',
          runId: row.id,
          runCreatorUserId: row.createdByUserId,
        },
      }
    )
  }
  return {
    data: { run: serializeRun(row), created: true },
    error: null,
  }
}

export async function retrieveRun(
  organizationId: string,
  runId: string,
  readAuthority: 'product' | 'operator' = 'product'
): Promise<ServiceResult<SerializedRun>> {
  const resolved = await (
    readAuthority === 'operator' ? resolveTenant : resolveEnabledTenant
  )(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const run = await resolveRun(resolved.data.id, runId)
  if (run.error !== null) return run
  const milestones = await readRunMilestones(resolved.data.id, [runId])
  const attempts = await readRunAttempts(resolved.data.id, [runId])
  return {
    data: {
      ...serializeRun(run.data),
      milestones: milestones.get(runId) ?? [],
      attempts: attempts.get(runId) ?? [],
    },
    error: null,
  }
}

export async function listRunPlanAdoptions(
  organizationId: string,
  runId: string
) {
  const resolved = await resolveEnabledTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const run = await resolveRun(resolved.data.id, runId)
  if (run.error !== null) return run
  const rows = await repository.listRunPlanAdoptions(
    resolved.data.id,
    run.data.id
  )
  return { data: rows.map(serializeRunPlanAdoption), error: null }
}

/** Reopens a Run that completed while Briefs were unfinished. */
async function reopenRun(
  tenantId: string,
  run: { id: string; projectId: string; issueId: string },
  executionId: string | null | undefined
): Promise<ServiceResult<SerializedRun>> {
  const attribution = await validateExecution(tenantId, run.id, executionId)
  if (attribution !== null) return { data: null, error: attribution }
  const row = await repository.reopenCompletedRun(tenantId, run.id, {
    executionId: executionId ?? null,
    timestamp: toDbUnixSeconds(nowUnixSeconds()),
  })
  if (!row)
    return {
      data: null,
      error: getError('projects/run-immutable', {
        description:
          'Only a completed Run with unfinished Briefs can be reopened.',
      }),
    }
  await emitDeliveryEvent(tenantId, {
    projectId: run.projectId,
    issueId: run.issueId,
    runId: row.id,
    subjectType: 'run',
    subjectId: row.id,
    eventType: 'run.status-changed',
    ...resolveEventActor({ executionId }),
    metadata: { fromStatus: 'completed', toStatus: 'implementing' },
  })
  return { data: serializeRun(row), error: null }
}

export async function updateRun(
  organizationId: string,
  runId: string,
  body: UpdateRunBody,
  /**
   * The server is moving a finished Run to completion: nobody is starting
   * implementation, so it needs no running root and starts no work.
   */
  closingFinishedRun = false
): Promise<ServiceResult<SerializedRun>> {
  if (
    body.title !== undefined &&
    (!body.title.trim() || /^run\s*#?\s*\d+$/i.test(body.title.trim()))
  ) {
    return { data: null, error: getError('projects/run-title-required') }
  }
  if (
    body.declaredWait &&
    (body.declaredWait.expectedUntil <= nowUnixSeconds() ||
      body.declaredWait.expectedUntil >
        nowUnixSeconds() + DECLARED_WAIT_MAX_SECONDS)
  ) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'Declared waits must end within the next four hours.',
      }),
    }
  }
  const resolved = await resolveEnabledTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const run = await resolveRun(resolved.data.id, runId)
  if (run.error !== null) return run
  // PROJ-266: the one write a completed Run accepts.
  if (run.data.status === 'completed' && body.status === 'implementing')
    return reopenRun(resolved.data.id, run.data, body.executionId)
  const immutable = assertRunMutable(run.data)
  if (immutable !== null) return { data: null, error: immutable }
  if (body.status !== undefined && body.status !== run.data.status) {
    if (isTerminalRunStatus(body.status))
      return {
        data: null,
        error: getError('projects/completion-blocked', {
          description:
            'Finalize every terminal result through the run.complete workflow with a truthful summary.',
        }),
      }
    if (!canTransitionRun(runStatusSchema.parse(run.data.status), body.status))
      return {
        data: null,
        error: getError('projects/invalid-run-transition', {
          details: {
            allowed: runLifecycleCapabilities(
              runStatusSchema.parse(run.data.status)
            ).allowedTransitions.join(', '),
            received: body.status,
            remediation:
              'Use an allowed transition; completion requires the run.complete workflow.',
          },
        }),
      }
  }
  const attribution = await validateExecution(
    resolved.data.id,
    run.data.id,
    body.executionId
  )
  if (attribution !== null) return { data: null, error: attribution }
  const sessionError = await resolveTenantSession(
    resolved.data.id,
    body.harnessSessionId,
    run.data.projectId
  )
  if (sessionError !== null) return { data: null, error: sessionError }
  if (body.planId !== undefined || body.planRevisionId !== undefined) {
    const pinError = await validateRunPlanPin(
      organizationId,
      run.data.projectId,
      run.data.issueId,
      body.planId !== undefined ? body.planId : run.data.planId,
      body.planRevisionId !== undefined
        ? body.planRevisionId
        : run.data.planRevisionId
    )
    if (pinError !== null) return { data: null, error: pinError }
  }
  if (body.stepId) {
    const step = await repository.retrieveStep(resolved.data.id, body.stepId)
    if (!step || step.runId !== run.data.id)
      return {
        data: null,
        error: getError('projects/run-step-not-found'),
      }
  }
  let issueTransitionError: ProjectsError | null = null
  const row = await repository.updateRun(
    resolved.data.id,
    run.data.id,
    run.data.status,
    {
      ...(body.title !== undefined ? { title: body.title } : {}),
      ...(body.status !== undefined ? { status: body.status } : {}),
      ...(body.strategy !== undefined ? { strategy: body.strategy } : {}),
      ...(body.baseBranch !== undefined ? { baseBranch: body.baseBranch } : {}),
      ...(body.workingBranch !== undefined
        ? { workingBranch: body.workingBranch }
        : {}),
      ...(body.targets !== undefined ? { targets: body.targets } : {}),
      ...(body.startedAt !== undefined
        ? { startedAt: nullableToDbUnixSeconds(body.startedAt) }
        : {}),
      ...(body.completedAt !== undefined
        ? { completedAt: nullableToDbUnixSeconds(body.completedAt) }
        : {}),
      ...(body.planId !== undefined ? { planId: body.planId } : {}),
      ...(body.planRevisionId !== undefined
        ? { planRevisionId: body.planRevisionId }
        : {}),
      ...(body.planRevisionId !== undefined
        ? {
            expectedCurrentRevisionId: body.expectedCurrentRevisionId,
            planAdoptionReason: body.planAdoptionReason ?? null,
            stepId: body.stepId ?? null,
            executionId: body.executionId ?? null,
          }
        : {}),
      ...(body.harnessSessionId !== undefined
        ? { harnessSessionId: body.harnessSessionId }
        : {}),
      ...(body.executionPattern !== undefined
        ? { executionPattern: body.executionPattern }
        : {}),
      ...(body.baseRevision !== undefined
        ? { baseRevision: body.baseRevision }
        : {}),
      ...(body.result !== undefined ? { result: body.result } : {}),
      ...(body.completionSummary !== undefined
        ? { completionSummary: redactSecretsIn(body.completionSummary) }
        : {}),
      ...(body.declaredWait !== undefined
        ? {
            waitReason: body.declaredWait?.reason ?? null,
            waitExpectedUntil: body.declaredWait
              ? BigInt(body.declaredWait.expectedUntil)
              : null,
          }
        : {}),
      updatedAt: now(),
    },
    body.status === 'implementing' && !closingFinishedRun
      ? async (transaction) => {
          const root = body.executionId
            ? await repository.retrieveExecution(
                resolved.data.id,
                body.executionId
              )
            : (
                await repository.listExecutionsByRun(
                  resolved.data.id,
                  run.data.id
                )
              ).find(
                (execution) =>
                  execution.parentExecutionId === null &&
                  execution.status === 'running'
              )
          if (
            !root ||
            root.parentExecutionId !== null ||
            root.runId !== run.data.id ||
            root.status !== 'running' ||
            !['implementer', 'orchestrator'].includes(root.role)
          ) {
            issueTransitionError = getError('projects/execution-required', {
              description:
                'Starting implementation requires a running root Execution on this Run.',
            })
            return false
          }
          const transition = await issues.transitionForDelivery(
            organizationId,
            run.data.issueId,
            'started',
            transaction,
            null,
            { type: 'agent', id: root.id },
            {
              reason: 'run-started',
              runId: run.data.id,
              sessionId: root.id,
              runCreatorUserId: run.data.createdByUserId ?? null,
            }
          )
          issueTransitionError = transition.error
          return transition.error === null
        }
      : undefined
  )
  if (!row) {
    if (issueTransitionError) return { data: null, error: issueTransitionError }
    if (body.planRevisionId !== undefined) {
      const current = await repository.retrieveRun(
        resolved.data.id,
        run.data.id
      )
      if (current?.planRevisionId !== body.expectedCurrentRevisionId)
        return {
          data: null,
          error: getError('projects/run-plan-revision-conflict'),
        }
    }
    return { data: null, error: getError('projects/invalid-run-transition') }
  }
  if (body.status !== undefined && body.status !== run.data.status)
    await emitDeliveryEvent(resolved.data.id, {
      projectId: run.data.projectId,
      issueId: run.data.issueId,
      runId: row.id,
      subjectType: 'run',
      subjectId: row.id,
      eventType: body.status === 'failed' ? 'run.failed' : 'run.status-changed',
      ...resolveEventActor({ executionId: body.executionId }),
      metadata: { fromStatus: run.data.status, toStatus: body.status },
    })
  if (
    body.status === 'implementing' &&
    body.status !== run.data.status &&
    !closingFinishedRun
  ) {
    const {
      cascadeGoalStatusForIssueSafely,
      cascadeImplementationStartSafely,
    } = await import('./delivery.status-cascade.js')
    await cascadeImplementationStartSafely(resolved.data.id, row.id, {
      organizationId,
    })
    await cascadeGoalStatusForIssueSafely(resolved.data.id, row.issueId, {
      organizationId,
    })
  }
  return { data: serializeRun(row), error: null }
}

export async function listCriteria(
  organizationId: string,
  issueRef: string
): Promise<ServiceResult<SerializedAcceptanceCriterion[]>> {
  const resolved = await resolveEnabledTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const issue = await resolveIssue(organizationId, issueRef)
  if (!issue) return { data: null, error: getError('projects/issue-not-found') }
  const rows = await repository.listCriteriaByIssue(resolved.data.id, issue.id)
  return { data: rows.map(serializeAcceptanceCriterion), error: null }
}

export async function createCriterion(
  organizationId: string,
  issueRef: string,
  body: CreateCriterionBody
): Promise<ServiceResult<SerializedAcceptanceCriterion>> {
  const resolved = await resolveEnabledTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const issue = await resolveIssue(organizationId, issueRef)
  if (!issue) return { data: null, error: getError('projects/issue-not-found') }
  const timestamp = now()
  const existing = await repository.listCriteriaByIssue(
    resolved.data.id,
    issue.id
  )
  const row = await repository.createCriterion({
    id: generateId('acceptanceCriterion'),
    tenantId: resolved.data.id,
    issueId: issue.id,
    description: body.description,
    position: body.position ?? existing.length,
    status: body.status ?? 'pending',
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  if (!row) return { data: null, error: getError('projects/issue-not-found') }
  return { data: serializeAcceptanceCriterion(row), error: null }
}

export async function retrieveCriterion(
  organizationId: string,
  criterionId: string
): Promise<ServiceResult<SerializedAcceptanceCriterion>> {
  const resolved = await resolveEnabledTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const row = await repository.retrieveCriterion(resolved.data.id, criterionId)
  if (!row)
    return {
      data: null,
      error: getError('projects/acceptance-criterion-not-found'),
    }
  return { data: serializeAcceptanceCriterion(row), error: null }
}

export async function updateCriterion(
  organizationId: string,
  criterionId: string,
  body: UpdateCriterionBody
): Promise<ServiceResult<SerializedAcceptanceCriterion>> {
  if (body.status === 'waived')
    return {
      data: null,
      error: getError('projects/waiver-authorization-required'),
    }
  const resolved = await resolveEnabledTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const existing = await repository.retrieveCriterion(
    resolved.data.id,
    criterionId
  )
  if (!existing)
    return {
      data: null,
      error: getError('projects/acceptance-criterion-not-found'),
    }
  if (body.executionId !== null && body.executionId !== undefined) {
    const execution = await repository.retrieveExecution(
      resolved.data.id,
      body.executionId
    )
    if (!execution)
      return {
        data: null,
        error: getError('projects/execution-not-found'),
      }
    const executionRun = await repository.retrieveRun(
      resolved.data.id,
      execution.runId
    )
    if (!executionRun || executionRun.issueId !== existing.issueId)
      return {
        data: null,
        error: getError('projects/execution-not-found'),
      }
  }
  if (
    body.verifiedByExecutionId !== null &&
    body.verifiedByExecutionId !== undefined
  ) {
    const execution = await repository.retrieveExecution(
      resolved.data.id,
      body.verifiedByExecutionId
    )
    if (!execution)
      return {
        data: null,
        error: getError('projects/execution-not-found'),
      }
    const executionRun = await repository.retrieveRun(
      resolved.data.id,
      execution.runId
    )
    if (!executionRun || executionRun.issueId !== existing.issueId)
      return {
        data: null,
        error: getError('projects/execution-not-found'),
      }
  }
  const marksVerified = body.status === 'passed' || body.status === 'failed'
  const row = await repository.updateCriterion(resolved.data.id, existing.id, {
    ...(body.description !== undefined
      ? { description: body.description }
      : {}),
    ...(body.position !== undefined ? { position: body.position } : {}),
    ...(body.status !== undefined ? { status: body.status } : {}),
    ...(marksVerified && body.status !== existing.status
      ? { verifiedAt: toDbUnixSeconds(nowUnixSeconds()) }
      : {}),
    ...(body.verifiedByUserId !== undefined
      ? { verifiedByUserId: body.verifiedByUserId }
      : {}),
    ...(body.verifiedByExecutionId !== undefined
      ? { verifiedByExecutionId: body.verifiedByExecutionId }
      : {}),
    updatedAt: now(),
  })
  if (!row)
    return {
      data: null,
      error: getError('projects/acceptance-criterion-not-found'),
    }
  return { data: serializeAcceptanceCriterion(row), error: null }
}

export async function deleteCriterion(
  organizationId: string,
  criterionId: string
): Promise<
  ServiceResult<{
    object: 'projects.acceptance-criterion'
    id: string
    deleted: true
  }>
> {
  const resolved = await resolveEnabledTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const existing = await repository.retrieveCriterion(
    resolved.data.id,
    criterionId
  )
  if (!existing)
    return {
      data: null,
      error: getError('projects/acceptance-criterion-not-found'),
    }
  const deleted = await repository.deleteCriterion(
    resolved.data.id,
    existing.id
  )
  if (!deleted)
    return {
      data: null,
      error: getError('projects/acceptance-criterion-not-found'),
    }
  return {
    data: {
      object: 'projects.acceptance-criterion',
      id: criterionId,
      deleted: true,
    },
    error: null,
  }
}

/** Atomic adapters for sibling workflows that already own a transaction. */
export function createRunInTransaction(
  params: Parameters<typeof repository.createNumberedRun>[0],
  transaction: Prisma.TransactionClient
) {
  return repository.createNumberedRun(params, transaction)
}
export function createExecutionInTransaction(
  params: Parameters<typeof repository.createExecution>[0],
  transaction: Prisma.TransactionClient
) {
  return repository.createExecution(params, transaction)
}

/** Brief row by id, for callers that must not import the delivery repository. */
export function retrieveBriefRecord(
  ...args: Parameters<typeof repository.retrieveBrief>
) {
  return repository.retrieveBrief(...args)
}

export async function getCleanupReceipt(
  organizationId: string,
  runId: string,
  readAuthority: 'product' | 'operator' = 'product'
): Promise<ServiceResult<SerializedCleanupReceipt>> {
  const resolved = await (
    readAuthority === 'operator' ? resolveTenant : resolveEnabledTenant
  )(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const run = await resolveRun(resolved.data.id, runId)
  if (run.error !== null) return run
  const row = await repository.findCleanupReceipt(resolved.data.id, run.data.id)
  if (!row)
    return {
      data: null,
      error: getError('projects/cleanup-receipt-not-found'),
    }
  return { data: serializeCleanupReceipt(row), error: null }
}

export async function retrieveCleanupReceipt(
  organizationId: string,
  ref: string,
  readAuthority: 'product' | 'operator' = 'product'
): Promise<ServiceResult<SerializedCleanupReceipt>> {
  const resolved = await (
    readAuthority === 'operator' ? resolveTenant : resolveEnabledTenant
  )(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const row = await repository.retrieveCleanupReceipt(resolved.data.id, ref)
  if (!row)
    return {
      data: null,
      error: getError('projects/cleanup-receipt-not-found'),
    }
  return { data: serializeCleanupReceipt(row), error: null }
}

export async function upsertCleanupReceipt(
  organizationId: string,
  runId: string,
  body: UpsertCleanupReceiptBody
): Promise<ServiceResult<SerializedCleanupReceipt>> {
  const resolved = await resolveEnabledTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const run = await resolveRun(resolved.data.id, runId)
  if (run.error !== null) return run
  const existing = await repository.findCleanupReceipt(
    resolved.data.id,
    run.data.id
  )
  const remaining = body.remaining ?? []
  const recovery =
    body.recovery !== undefined
      ? body.recovery
      : buildCleanupRecovery(run.data.id, body.steps, remaining)
  const timestamp = now()
  const row = await repository.upsertCleanupReceipt({
    id: existing?.id ?? generateId('runCleanupReceipt'),
    tenantId: resolved.data.id,
    runId: run.data.id,
    steps: body.steps,
    remaining,
    recovery,
    now: timestamp,
  })
  return { data: serializeCleanupReceipt(row), error: null }
}
