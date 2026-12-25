import { findPlanSummary, resolvePlanById } from '../plans/index.js'
import { findPageSummary } from '../docs/index.js'
import { getLogger } from '../../platform/logger.js'
import type { ExecutionRuntimeAttribution } from '../ai-catalog/ai-catalog.attribution.js'
import { Prisma } from '../../db/generated/prisma/client.js'
import { isDeepStrictEqual } from 'node:util'
import { briefCapabilities } from './delivery.brief-policy.js'
import {
  BriefAttemptConflictError,
  BriefAttemptRunConflictError,
  BriefClosedError,
  BriefLiveAttemptInOtherRunError,
  BriefParentChangedError,
  BriefRunKeyConflictError,
  BriefStructureLockedError,
  ExecutionTerminalError,
  OpenChildLimitReachedError,
  QueuedLaunchLimitReachedError,
} from './delivery.delegation-errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import type { BriefKind, WorkflowTemplate } from '@876/projects/contracts'
import { formatEndReason } from '@876/projects/agent-end-reason'
import { hasBoundExecutionIdentityChange } from '@876/projects/ai-execution-runtime'
import { ROLE_CAPABILITIES } from '@876/projects/agent-authority'
import { decodeRunFinalizationSnapshot } from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
import { listModules } from '../module-state/index.js'
import { recordEntityEvent } from '../projects/project-activity.js'
import { releaseForExecutions } from '../issue-claims/index.js'
import { resolveWorkerTask } from '../run-tasks/run-task.worker.repository.js'
import {
  deliveryEventCreateInput,
  deliveryEventData,
} from './delivery.event-repository.js'
import { EXECUTION_STATUS_EVENTS } from './delivery.lifecycle.js'
import { allocateDecisionNumber } from './delivery.decision-number.repository.js'
import { flagDecisionDependentsForReview } from './delivery.decision-dependents.repository.js'
import {
  RUNNING_LEASE_SECONDS,
  TERMINAL_STATES,
} from '../execution-requests/execution-request.policy.js'
import {
  isTerminalExecutionStatus,
  isTerminalRunStatus,
  TERMINAL_EXECUTION_STATUS_LIST,
  TERMINAL_RUN_STATUSES,
} from './delivery.lifecycle.js'
import {
  createIssueTransaction,
  type IssueTransaction,
} from '../issues/index.js'
import type {
  AcceptanceCriterionRow,
  ExecutionRow,
  BriefRow,
  DecisionRow,
  RunDependencyRow,
  RunRow,
  RunStepRow,
  OrganizationModuleRow,
  ProjectRepositoryRow,
  RepositoryRow,
  VerificationRow,
} from './delivery.serializers.js'
import {
  isBriefClosedForAttempts,
  sortBriefAttempts,
} from './brief-attempts.js'
import type { ExecutionReportRow } from './delivery.report-repository.js'

export async function getModuleState(
  tenantId: string,
  module: string
): Promise<OrganizationModuleRow | null> {
  // One read of the tenant's modules serves the route guard and this.
  const rows = await listModules(tenantId)
  return (rows.find((row) => row.module === module) ??
    null) as OrganizationModuleRow | null
}

export async function getHarnessSessionMetadata(
  tenantId: string,
  sessionId: string
): Promise<unknown> {
  const row = await prisma.harnessSession.findFirst({
    where: { id: sessionId, tenantId },
    select: { metadata: true },
  })
  return row?.metadata ?? null
}

export async function saveModuleState(params: {
  id: string
  tenantId: string
  module: string
  isEnabled: boolean
  createdAt: bigint
  updatedAt: bigint
}): Promise<OrganizationModuleRow> {
  const row = await prisma.organizationModule.upsert({
    where: {
      tenantId_module: { tenantId: params.tenantId, module: params.module },
    },
    create: params,
    update: { isEnabled: params.isEnabled, updatedAt: params.updatedAt },
  })
  return row as OrganizationModuleRow
}

export async function listRepositories(
  tenantId: string
): Promise<RepositoryRow[]> {
  const rows = await prisma.repository.findMany({
    where: { tenantId },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  })
  return rows as RepositoryRow[]
}

export async function retrieveRepository(
  tenantId: string,
  id: string
): Promise<RepositoryRow | null> {
  const row = await prisma.repository.findFirst({ where: { id, tenantId } })
  return row as RepositoryRow | null
}

export async function createRepository(params: {
  id: string
  tenantId: string
  name: string
  url: string | null
  providerKey: string | null
  defaultBranch: string | null
  createdAt: bigint
  updatedAt: bigint
}): Promise<RepositoryRow> {
  const row = await prisma.repository.create({ data: params })
  return row as RepositoryRow
}

export async function updateRepository(
  id: string,
  params: {
    name?: string
    url?: string | null
    providerKey?: string | null
    defaultBranch?: string | null
    updatedAt: bigint
  }
): Promise<RepositoryRow> {
  const row = await prisma.repository.update({ where: { id }, data: params })
  return row as RepositoryRow
}

export async function deleteRepository(id: string): Promise<void> {
  await prisma.repository.delete({ where: { id } })
}

export async function listProjectRepositoriesByProject(
  tenantId: string,
  projectId: string
): Promise<ProjectRepositoryRow[]> {
  const rows = await prisma.projectRepository.findMany({
    where: { tenantId, projectId },
    orderBy: { createdAt: 'asc' },
  })
  return rows as ProjectRepositoryRow[]
}

export async function retrieveProjectRepository(
  tenantId: string,
  projectId: string,
  repositoryId: string
): Promise<ProjectRepositoryRow | null> {
  const row = await prisma.projectRepository.findFirst({
    where: { tenantId, projectId, repositoryId },
  })
  return row as ProjectRepositoryRow | null
}

export async function createProjectRepository(params: {
  rootPath?: string
  id: string
  tenantId: string
  projectId: string
  repositoryId: string
  createdAt: bigint
  updatedAt: bigint
}): Promise<ProjectRepositoryRow> {
  const row = await prisma.projectRepository.create({ data: params })
  return row as ProjectRepositoryRow
}

export function updateProjectRepositoryRoot(
  tenantId: string,
  id: string,
  rootPath: string,
  updatedAt: bigint
) {
  return prisma.projectRepository.update({
    where: { id, tenantId },
    data: { rootPath, updatedAt },
  })
}

export async function deleteProjectRepository(id: string): Promise<void> {
  await prisma.projectRepository.delete({ where: { id } })
}

export async function listRunsByIssue(
  tenantId: string,
  issueId: string,
  limit?: number
): Promise<RunRow[]> {
  const rows = await prisma.run.findMany({
    where: { tenantId, issueId },
    ...(limit === undefined ? {} : { take: limit }),
    orderBy: [{ number: 'asc' }],
  })
  return rows as RunRow[]
}

export async function retrieveRun(
  tenantId: string,
  id: string
): Promise<RunRow | null> {
  const row = await prisma.run.findFirst({
    where: { id, tenantId },
  })
  if (row && isTerminalRunStatus(row.status)) {
    const event = await retrieveRunFinalization(tenantId, id)
    const metadata = event?.metadata
    if (metadata && typeof metadata === 'object' && !Array.isArray(metadata)) {
      const finalization =
        decodeRunFinalizationSnapshot(metadata).run.finalization
      const retry = await prisma.deliveryEvent.findFirst({
        where: {
          tenantId,
          runId: id,
          eventType: 'delivery.issue-lifecycle-retried',
        },
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      })
      const resolution = retry?.metadata
      if (
        finalization &&
        resolution &&
        typeof resolution === 'object' &&
        !Array.isArray(resolution) &&
        typeof resolution.finalIssueState === 'string'
      )
        return {
          ...row,
          finalization,
          issueLifecycleResolution: {
            state: 'completed' as const,
            finalIssueState: resolution.finalIssueState,
            resolvedAt: Number(retry!.occurredAt),
            resolvedByUserId: retry!.actorUserId,
          },
        }
      return { ...row, finalization }
    }
  }
  return row as RunRow | null
}

export async function listRunPlanAdoptions(tenantId: string, runId: string) {
  return prisma.runPlanAdoption.findMany({
    where: { tenantId, runId },
    orderBy: { sequence: 'asc' },
  })
}

export async function retrieveRunBySourceRef(
  tenantId: string,
  sourceRef: string
): Promise<RunRow | null> {
  const row = await prisma.run.findFirst({
    where: { tenantId, sourceRef },
  })
  return row as RunRow | null
}

export async function createNumberedRun(
  params: {
    id: string
    tenantId: string
    issueId: string
    projectId: string
    title: string
    strategy: string
    baseBranch: string | null
    workingBranch: string | null
    targets: string[]
    sourceRef: string | null
    createdByUserId: string | null
    planId: string | null
    planRevisionId: string | null
    harnessSessionId: string | null
    executionPattern: string | null
    baseRevision: string | null
    result: string | null
    completionSummary: string | null
    trackingPolicySnapshot?: string | null
    createdAt: bigint
    updatedAt: bigint
  },
  transaction?: Prisma.TransactionClient
): Promise<RunRow> {
  const write = async (tx: Prisma.TransactionClient) => {
    await tx.$queryRaw(Prisma.sql`
      SELECT id FROM projects_issues
      WHERE tenant_id = ${params.tenantId} AND id = ${params.issueId} FOR UPDATE
    `)
    const max = await tx.run.aggregate({
      where: { issueId: params.issueId },
      _max: { number: true },
    })
    const run = await tx.run.create({
      data: { ...params, number: (max._max.number ?? 0) + 1 },
    })
    if (run.planId && run.planRevisionId) {
      await tx.runPlanAdoption.create({
        data: {
          id: `rpa_${run.id}`,
          tenantId: run.tenantId,
          runId: run.id,
          sequence: 1,
          planId: run.planId,
          planRevisionId: run.planRevisionId,
          relation: 'initial',
          adoptedAt: run.startedAt ?? run.createdAt,
        },
      })
    }
    await recordEntityEvent(tx, {
      tenantId: run.tenantId,
      entityType: 'run',
      entityId: run.id,
      actor: run.createdByUserId
        ? { type: 'user', id: run.createdByUserId }
        : { type: 'system', id: null },
      createdAt: run.createdAt,
      type: 'created',
      to: run.status,
      metadata: { number: run.number },
    })
    return run
  }
  const row = transaction
    ? await write(transaction)
    : await prisma.$transaction(write)
  return row as RunRow
}

export async function findExecutionRunCreator(
  organizationId: string,
  executionId: string
): Promise<string | null> {
  const execution = await prisma.execution.findFirst({
    where: { id: executionId, tenant: { organizationId } },
    select: { run: { select: { createdByUserId: true } } },
  })
  return execution?.run.createdByUserId ?? null
}

export async function setOpenRunCreatorIfMissing(
  tx: Prisma.TransactionClient,
  tenantId: string,
  runId: string,
  createdByUserId: string
): Promise<void> {
  await tx.run.updateMany({
    where: {
      tenantId,
      id: runId,
      createdByUserId: null,
      status: { notIn: [...TERMINAL_RUN_STATUSES] },
    },
    data: { createdByUserId },
  })
}

/**
 * Returns the newest non-terminal Run on `issueId`, or atomically opens a new
 * `implementing` Run on that Issue under the Issue row lock so concurrent
 * delegations onto the same Issue share one open Run.
 */
export async function findOrCreateOpenRunForIssue(params: {
  tenantId: string
  issueId: string
  projectId: string
  title: string
  createdByUserId: string | null
  timestamp: bigint
}): Promise<RunRow> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`
      SELECT id FROM projects_issues
      WHERE tenant_id = ${params.tenantId} AND id = ${params.issueId} FOR UPDATE
    `)
    const existing = await tx.run.findFirst({
      where: {
        tenantId: params.tenantId,
        issueId: params.issueId,
        status: { notIn: [...TERMINAL_RUN_STATUSES] },
      },
      orderBy: [{ number: 'desc' }, { createdAt: 'desc' }],
    })
    if (existing) return existing as RunRow
    const run = await createNumberedRun(
      {
        id: generateId('run'),
        tenantId: params.tenantId,
        issueId: params.issueId,
        projectId: params.projectId,
        title: params.title,
        strategy: 'direct',
        baseBranch: null,
        workingBranch: null,
        targets: [],
        sourceRef: null,
        createdByUserId: params.createdByUserId,
        planId: null,
        planRevisionId: null,
        harnessSessionId: null,
        executionPattern: null,
        baseRevision: null,
        result: null,
        completionSummary: null,
        createdAt: params.timestamp,
        updatedAt: params.timestamp,
      },
      tx
    )
    const started = await tx.run.update({
      where: { id: run.id },
      data: { status: 'implementing', startedAt: params.timestamp },
    })
    return started as RunRow
  })
}

export async function updateRun(
  tenantId: string,
  id: string,
  expectedStatus: string,
  params: {
    title?: string
    status?: string
    strategy?: string
    baseBranch?: string | null
    workingBranch?: string | null
    targets?: string[]
    startedAt?: bigint | null
    completedAt?: bigint | null
    planId?: string | null
    planRevisionId?: string | null
    expectedCurrentRevisionId?: string | null
    planAdoptionReason?: string | null
    stepId?: string | null
    executionId?: string | null
    harnessSessionId?: string | null
    executionPattern?: string | null
    baseRevision?: string | null
    result?: string | null
    completionSummary?: string | null
    waitReason?: string | null
    waitExpectedUntil?: bigint | null
    updatedAt: bigint
  },
  beforeWrite?: (transaction: IssueTransaction) => Promise<boolean>
): Promise<RunRow | null> {
  const {
    expectedCurrentRevisionId,
    planAdoptionReason,
    stepId,
    executionId,
    ...fields
  } = params
  return withRunTransaction(tenantId, id, async (tx, run) => {
    if (run.status !== expectedStatus || isTerminalRunStatus(run.status))
      return null
    const adopting =
      params.planRevisionId !== undefined &&
      params.planRevisionId !== run.planRevisionId
    if (adopting && expectedCurrentRevisionId !== run.planRevisionId)
      return null
    if (beforeWrite && !(await beforeWrite(createIssueTransaction(tx))))
      return null
    const adoptedPageId = params.planId ?? run.planId
    if (adopting && params.planRevisionId && adoptedPageId) {
      const aggregate = await tx.runPlanAdoption.aggregate({
        where: { runId: id },
        _max: { sequence: true },
      })
      await tx.runPlanAdoption.create({
        data: {
          id: `rpa_${id}_${(aggregate._max.sequence ?? 0) + 1}`,
          tenantId,
          runId: id,
          sequence: (aggregate._max.sequence ?? 0) + 1,
          planId: adoptedPageId,
          planRevisionId: params.planRevisionId,
          relation: run.planRevisionId ? 'adopted' : 'initial',
          reason: planAdoptionReason ?? null,
          stepId: stepId ?? null,
          executionId: executionId ?? null,
          adoptedByExecutionId: executionId ?? null,
          adoptedAt: params.updatedAt,
        },
      })
    }
    const updated = await tx.run.update({
      where: { tenantId, id },
      data: fields,
    })
    if (updated.status !== run.status)
      await recordEntityEvent(tx, {
        tenantId,
        entityType: 'run',
        entityId: id,
        actor: executionId
          ? { type: 'agent', id: executionId }
          : { type: 'system', id: null },
        createdAt: params.updatedAt,
        type: 'status_changed',
        from: run.status,
        to: updated.status,
      })
    return updated
  })
}

/**
 * Puts a completed Run with unfinished Briefs back into implementing, and its
 * completed Plan back into active. `null` when the Run does not qualify.
 */
export async function reopenCompletedRun(
  tenantId: string,
  id: string,
  params: { executionId: string | null; timestamp: bigint }
): Promise<RunRow | null> {
  return withRunTransaction(tenantId, id, async (tx, run) => {
    // A failed or canceled Run stays closed, whatever its Briefs say.
    if (!isTerminalRunStatus(run.status)) return null
    if (run.status === 'failed' || run.status === 'canceled') return null
    const unfinished = await tx.brief.findFirst({
      where: { tenantId, runId: id, status: { not: 'completed' } },
      select: { id: true },
    })
    if (!unfinished) return null
    const updated = await tx.run.update({
      where: { tenantId, id },
      data: {
        status: 'implementing',
        result: null,
        completionSummary: null,
        completedAt: null,
        updatedAt: params.timestamp,
      },
    })
    if (run.planId)
      await tx.plan.updateMany({
        where: { tenantId, id: run.planId, status: 'completed' },
        data: { status: 'active', updatedAt: params.timestamp },
      })
    await recordEntityEvent(tx, {
      tenantId,
      entityType: 'run',
      entityId: id,
      actor: params.executionId
        ? { type: 'agent', id: params.executionId }
        : { type: 'system', id: null },
      createdAt: params.timestamp,
      type: 'status_changed',
      from: run.status,
      to: updated.status,
    })
    return updated
  })
}

// Large Runs with many Executions, tasks and verifications exceed Prisma's 5 s default interactive transaction timeout.
const RUN_TRANSACTION_MAX_WAIT_MS = 2_000
const RUN_TRANSACTION_TIMEOUT_MS = 20_000

// Repository-only transaction primitive. Services receive domain operations,
// never a Prisma client. Evidence writes serialize with run completion here.
export async function withRunTransaction<T>(
  tenantId: string,
  runId: string,
  operation: (tx: Prisma.TransactionClient, run: RunRow) => Promise<T>,
  transaction?: Prisma.TransactionClient,
  skipLocked = false
): Promise<T | null> {
  const write = async (tx: Prisma.TransactionClient) => {
    const owner = await tx.run.findFirst({
      where: { tenantId, id: runId },
      select: { issueId: true },
    })
    if (!owner) return null
    const issues = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT id FROM projects_issues
      WHERE tenant_id = ${tenantId} AND id = ${owner.issueId} FOR UPDATE ${skipLocked ? Prisma.sql`SKIP LOCKED` : Prisma.empty}
    `)
    if (!issues.length) {
      if (skipLocked) return null
      throw new Error('Delivery invariant: Run has no lockable Issue')
    }
    const locked = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT id FROM projects_runs
      WHERE tenant_id = ${tenantId} AND id = ${runId} FOR UPDATE ${skipLocked ? Prisma.sql`SKIP LOCKED` : Prisma.empty}
    `)
    if (!locked.length) return null
    const run = await tx.run.findFirst({
      where: { tenantId, id: runId },
    })
    if (!run) return null
    await tx.$queryRaw(Prisma.sql`
      SELECT id FROM projects_executions
      WHERE tenant_id = ${tenantId} AND run_id = ${runId}
      ORDER BY id FOR UPDATE
    `)
    return operation(tx, run)
  }
  return transaction
    ? write(transaction)
    : prisma.$transaction(write, {
        maxWait: RUN_TRANSACTION_MAX_WAIT_MS,
        timeout: RUN_TRANSACTION_TIMEOUT_MS,
      })
}

export function listCompletionReportsByRun(tenantId: string, runId: string) {
  return prisma.executionReport.findMany({
    where: { tenantId, execution: { tenantId, runId } },
    select: { executionId: true, kind: true, status: true },
  })
}

/** The latest one: a reopened Run can be finalized again. */
export function retrieveRunFinalization(tenantId: string, runId: string) {
  return prisma.deliveryEvent.findFirst({
    where: { tenantId, runId, eventType: 'delivery.finalized' },
    orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
  })
}

export async function getCompletionRequirements(
  tenantId: string,
  runId: string,
  projectId: string,
  run: RunRow
) {
  const [taskAttempts, policy, repositoryChangeCount, entityLinks] =
    await Promise.all([
      prisma.runTaskAttempt.findMany({
        where: {
          tenantId,
          runId,
          task: { OR: [{ taskClass: null }, { taskClass: { not: 'system' } }] },
        },
        orderBy: [{ taskId: 'asc' }, { attemptNumber: 'desc' }],
        distinct: ['taskId'],
        select: { taskId: true, status: true },
      }),
      prisma.projectDevelopmentPolicy.findFirst({
        where: { tenantId, projectId },
      }),
      prisma.repositoryChange.count({ where: { tenantId, runId } }),
      prisma.softwareEntityLink.findMany({
        where: { tenantId, subjectType: 'run', subjectId: runId },
        select: { entityId: true, docsStatus: true, docsReason: true },
      }),
    ])
  const entityIds = entityLinks.map((link) => link.entityId)
  const staleLinks =
    entityIds.length === 0
      ? []
      : await prisma.softwareBindingLink.findMany({
          where: {
            tenantId,
            projectId,
            ownerType: 'software-entity',
            ownerId: { in: entityIds },
            freshness: { in: ['possibly-stale', 'needs-review'] },
          },
          select: { freshness: true },
        })
  const staleBindings = {
    possiblyStale: staleLinks.filter((l) => l.freshness === 'possibly-stale')
      .length,
    needsReview: staleLinks.filter((l) => l.freshness === 'needs-review')
      .length,
  }
  const reconciliation = {
    performed:
      (run?.reconciledAt ?? null) !== null ||
      (!run.trackingPolicySnapshot && repositoryChangeCount > 0),
  }
  return {
    taskAttempts: taskAttempts.map((task) => ({
      id: task.taskId,
      status: task.status,
    })),
    policy,
    run,
    reconciliation,
    touchedEntities: entityLinks.map((link) => ({
      entityId: link.entityId,
      docsStatus: link.docsStatus,
      docsReason: link.docsReason,
    })),
    staleBindings,
  }
}

export { withRunCompletionWrite } from './delivery.finalization-repository.js'
export async function listStepsByRun(
  tenantId: string,
  runId: string
): Promise<RunStepRow[]> {
  const rows = await prisma.runStep.findMany({
    where: { tenantId, runId },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows as RunStepRow[]
}

export async function retrieveStep(
  tenantId: string,
  id: string
): Promise<RunStepRow | null> {
  const row = await prisma.runStep.findFirst({
    where: { id, tenantId },
  })
  return row as RunStepRow | null
}

export async function retrieveStepBySourceRef(
  tenantId: string,
  sourceRef: string
): Promise<RunStepRow | null> {
  const row = await prisma.runStep.findFirst({
    where: { tenantId, sourceRef },
  })
  return (row ?? null) as RunStepRow | null
}

export async function createStep(params: {
  id: string
  tenantId: string
  runId: string
  key: string
  title: string
  descriptionMarkdown: string
  status: string
  kind: string | null
  objectiveMarkdown: string | null
  completionCriteria: string[] | null
  sourceRef: string | null
  position: number
  startedAt: bigint | null
  createdAt: bigint
  updatedAt: bigint
}): Promise<RunStepRow | null> {
  const { completionCriteria, ...rest } = params
  return withRunTransaction(params.tenantId, params.runId, async (tx, run) => {
    if (['completed', 'failed', 'canceled'].includes(run.status)) return null
    const row = await tx.runStep.create({
      data: {
        ...rest,
        completionCriteria:
          completionCriteria === null || completionCriteria === undefined
            ? Prisma.DbNull
            : completionCriteria,
      },
    })
    return row as RunStepRow
  })
}

export async function updateStep(
  id: string,
  params: {
    title?: string
    descriptionMarkdown?: string | null
    status?: string
    kind?: string | null
    objectiveMarkdown?: string | null
    completionCriteria?: string[] | null
    sourceRef?: string | null
    position?: number
    startedAt?: bigint | null
    finishedAt?: bigint | null
    updatedAt: bigint
  }
): Promise<RunStepRow | null> {
  const { descriptionMarkdown, completionCriteria, ...rest } = params
  const step = await prisma.runStep.findUnique({ where: { id } })
  if (!step) return null
  return withRunTransaction(step.tenantId, step.runId, async (tx, run) => {
    if (['completed', 'failed', 'canceled'].includes(run.status)) return null
    const row = await tx.runStep.update({
      where: { id },
      data: {
        ...rest,
        ...(descriptionMarkdown !== undefined
          ? { descriptionMarkdown: descriptionMarkdown ?? '' }
          : {}),
        ...(completionCriteria !== undefined
          ? {
              completionCriteria:
                completionCriteria === null
                  ? Prisma.DbNull
                  : completionCriteria,
            }
          : {}),
      },
    })
    return row as RunStepRow
  })
}

export async function deleteStep(id: string): Promise<boolean> {
  const step = await prisma.runStep.findUnique({ where: { id } })
  if (!step) return false
  return (
    (await withRunTransaction(step.tenantId, step.runId, async (tx, run) => {
      if (['completed', 'failed', 'canceled'].includes(run.status)) return false
      await tx.runStep.delete({ where: { id } })
      return true
    })) ?? false
  )
}

export async function listBriefsByRun(
  tenantId: string,
  runId: string
): Promise<BriefRow[]> {
  // Include both Briefs currently placed in this Run and phase Briefs that ran
  // an attempt here before moving to a later retry Run (S2).
  const rows = await prisma.brief.findMany({
    where: {
      tenantId,
      OR: [{ runId }, { executions: { some: { tenantId, runId } } }],
    },
    include: { _count: { select: { executions: true } } },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows as BriefRow[]
}

const ACTIVE_BRIEF_EXCLUDED_STATUSES = ['draft', 'completed', 'failed']

/** Active (not draft, finished or closed) briefs of a project. */
export function listActiveProjectBriefs(tenantId: string, projectId: string) {
  return prisma.brief.findMany({
    where: {
      tenantId,
      closedAt: null,
      status: { notIn: ACTIVE_BRIEF_EXCLUDED_STATUSES },
      OR: [{ run: { projectId } }, { phase: { projectId } }],
    },
    select: {
      id: true,
      key: true,
      title: true,
      status: true,
      closedAt: true,
      phaseId: true,
      parentBriefId: true,
      scopePaths: true,
      forbiddenPaths: true,
      phase: { select: { number: true } },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 500,
  })
}

/** Parent edges of every Brief in a project, used to exclude a Brief's own family from overlap warnings. */
export function listProjectBriefParentEdges(
  tenantId: string,
  projectId: string
) {
  return prisma.brief.findMany({
    where: {
      tenantId,
      OR: [{ run: { projectId } }, { phase: { projectId } }],
    },
    select: { id: true, parentBriefId: true },
    take: 5000,
  })
}

export async function retrieveBrief(
  tenantId: string,
  id: string
): Promise<BriefRow | null> {
  const row = await prisma.brief.findFirst({
    where: { id, tenantId },
    include: { _count: { select: { executions: true } } },
  })
  return row as BriefRow | null
}

/** Look up an imported Brief by its file key and owning plan, not by basename alone. */
export async function findImportedBriefByPath(
  tenantId: string,
  projectId: string,
  key: string,
  planSourceRefs: string[]
): Promise<BriefRow | null> {
  const plan = { tenantId, projectId, sourceRef: { in: planSourceRefs } }
  const rows = await prisma.brief.findMany({
    where: {
      tenantId,
      key,
      OR: [{ phase: { plan } }, { run: { plan } }],
    },
    include: { _count: { select: { executions: true } } },
    take: 2,
  })
  return rows.length === 1 ? (rows[0] as BriefRow) : null
}

export async function retrieveBriefParentChain(
  tenantId: string,
  briefId: string,
  maxDepth = 10
): Promise<string[]> {
  const chain: string[] = []
  let currentId: string | null = briefId
  while (currentId && chain.length < maxDepth) {
    const brief: { parentBriefId: string | null } | null =
      await prisma.brief.findFirst({
        where: { id: currentId, tenantId },
        select: { parentBriefId: true },
      })
    if (!brief || !brief.parentBriefId) {
      break
    }
    if (chain.includes(brief.parentBriefId)) {
      break
    }
    chain.push(brief.parentBriefId)
    currentId = brief.parentBriefId
  }
  return chain
}

export async function listBriefExecutions(
  tenantId: string,
  briefId: string
): Promise<ExecutionRow[]> {
  const rows = await prisma.execution.findMany({
    where: { tenantId, briefId },
    include: { briefRevision: { select: { revision: true } } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  return sortBriefAttempts(rows)
}

export async function listBriefAttemptSummaries(
  tenantId: string,
  briefId: string
) {
  const rows = sortBriefAttempts(
    await prisma.execution.findMany({
      where: { tenantId, briefId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: {
        briefRevision: { select: { revision: true } },
        runtimeBinding: { select: { runtimeStatus: true } },
        reports: {
          orderBy: [{ submittedAt: 'desc' }, { sequence: 'desc' }],
          take: 1,
          select: { status: true },
        },
      },
    })
  )
  return rows
    .map((row, index) => ({
      executionId: row.id,
      attempt: index + 1,
      briefRevisionId: row.briefRevisionId ?? null,
      briefRevision: row.briefRevision?.revision ?? null,
      status: row.status,
      processStatus: row.runtimeBinding?.runtimeStatus ?? null,
      reportStatus: row.reports[0]?.status ?? null,
      continuationNote: row.continuationNote ?? null,
    }))
    .slice(-10)
}

export async function listBriefRevisions(tenantId: string, briefId: string) {
  return prisma.briefRevision.findMany({
    where: { tenantId, briefId },
    orderBy: [{ revision: 'asc' }, { id: 'asc' }],
  })
}

export async function retrieveBriefRevision(
  tenantId: string,
  revisionId: string
) {
  return prisma.briefRevision.findFirst({
    where: { tenantId, id: revisionId },
  })
}

export async function retrieveBriefRevisionByNumber(
  tenantId: string,
  briefId: string,
  revision: number
) {
  return prisma.briefRevision.findFirst({
    where: { tenantId, briefId, revision },
  })
}

export async function listLiveBriefExecutions(
  tenantId: string,
  briefId: string
) {
  return prisma.execution.findMany({
    where: {
      tenantId,
      briefId,
      finishedAt: null,
      status: { in: ['queued', 'running'] },
    },
    select: {
      id: true,
      runId: true,
      briefRevisionId: true,
      briefRevision: { select: { revision: true } },
    },
  })
}

/** Whether a Run already recorded at least one Execution attempt on a Brief. */
export async function hasBriefAttemptInRun(
  tenantId: string,
  briefId: string,
  runId: string
): Promise<boolean> {
  const row = await prisma.execution.findFirst({
    where: { tenantId, briefId, runId },
    select: { id: true },
  })
  return row !== null
}

/** Whether any Execution other than `excludeExecutionId` ever attempted a Brief. */
export async function hasBriefAttemptByOtherExecution(
  tenantId: string,
  briefId: string,
  excludeExecutionId: string
): Promise<boolean> {
  const row = await prisma.execution.findFirst({
    where: { tenantId, briefId, id: { not: excludeExecutionId } },
    select: { id: true },
  })
  return row !== null
}

/**
 * Whether a Plan is completed directly, or has a completed Run with no open
 * retry Run still active on the same Plan (D06 / Orchestrator Finding 1).
 */
export async function isPlanCompleted(
  tenantId: string,
  planId: string
): Promise<boolean> {
  const plan = await findPlanSummary(tenantId, planId)
  if (plan?.status === 'completed') return true
  const completedRun = await prisma.run.findFirst({
    where: { tenantId, planId, status: 'completed' },
    select: { id: true },
  })
  if (!completedRun) return false
  const openRun = await prisma.run.findFirst({
    where: {
      tenantId,
      planId,
      status: { notIn: ['completed', 'canceled', 'failed'] },
    },
    select: { id: true },
  })
  return !openRun
}

/**
 * Collects the full Brief family (walks ancestors up to the root, then all
 * descendants down from the root) so parent and child Briefs never split
 * across Runs (S3).
 */
async function collectBriefFamily(
  client: Prisma.TransactionClient | typeof prisma,
  tenantId: string,
  briefId: string
): Promise<{ rootId: string; ids: string[] }> {
  let rootId = briefId
  const seenAncestors = new Set<string>([briefId])
  while (true) {
    const row = await client.brief.findFirst({
      where: { tenantId, id: rootId },
      select: { parentBriefId: true },
    })
    if (!row?.parentBriefId || seenAncestors.has(row.parentBriefId)) break
    seenAncestors.add(row.parentBriefId)
    rootId = row.parentBriefId
  }
  const visited = new Set<string>([rootId])
  let frontier = [rootId]
  while (frontier.length > 0) {
    const children = await client.brief.findMany({
      where: { tenantId, parentBriefId: { in: frontier } },
      select: { id: true },
    })
    const next: string[] = []
    for (const child of children) {
      if (!visited.has(child.id)) {
        visited.add(child.id)
        next.push(child.id)
      }
    }
    frontier = next
  }
  visited.add(briefId)
  return { rootId, ids: [...visited].sort() }
}

async function collectBriefFamilyIds(
  client: Prisma.TransactionClient | typeof prisma,
  tenantId: string,
  briefId: string
): Promise<string[]> {
  return (await collectBriefFamily(client, tenantId, briefId)).ids
}

const BRIEF_FAMILY_LOCK_ATTEMPTS = 8

/**
 * The one Brief-family lock order (R3-B2, R3-S5): Issue, Run and Executions
 * first (`withRunTransaction`), then Brief rows in strictly ascending immutable
 * `id` order across every touched family — taken once per savepoint attempt.
 *
 * Runs precede Briefs because `withRunTransaction` (used by acceptance writes,
 * check creation, step deletion, and attempt creation) already locks Issue ->
 * Run -> Executions before touching `projects_briefs`. Locking `projects_briefs`
 * in global ascending `id` order (rather than mutable root-first order) ensures
 * concurrent re-parenting can never invert lock order between two transactions
 * whose snapshots straddle a parent change. When a concurrent re-parent changes
 * family membership or roots while locking, the savepoint rolls back all Brief
 * locks and retries cleanly.
 */
export async function lockBriefFamiliesTx(
  tx: Prisma.TransactionClient,
  tenantId: string,
  seedIds: string[]
): Promise<{ lockOrder: string[]; familyOf: Map<string, string[]> }> {
  const uniqueSeeds = [...new Set(seedIds)]
  const resolve = async () => {
    const familyOf = new Map<string, string[]>()
    const rootOf = new Map<string, string>()
    const allIds = new Set<string>()
    for (const seedId of uniqueSeeds) {
      const family = await collectBriefFamily(tx, tenantId, seedId)
      familyOf.set(seedId, family.ids)
      rootOf.set(seedId, family.rootId)
      for (const id of family.ids) allIds.add(id)
    }
    const lockOrder = [...allIds].sort()
    return { lockOrder, familyOf, rootOf }
  }
  for (let attempt = 0; attempt < BRIEF_FAMILY_LOCK_ATTEMPTS; attempt += 1) {
    await tx.$executeRawUnsafe('SAVEPOINT brief_family_lock')
    const before = await resolve()
    if (before.lockOrder.length > 0) {
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM projects_briefs WHERE tenant_id = ${tenantId} AND id = ANY(${before.lockOrder}::text[]) ORDER BY id ASC FOR UPDATE`
      )
    }
    const after = await resolve()
    const sameOrder =
      after.lockOrder.length === before.lockOrder.length &&
      after.lockOrder.every((id, index) => id === before.lockOrder[index])
    const sameRoots = uniqueSeeds.every(
      (seedId) => after.rootOf.get(seedId) === before.rootOf.get(seedId)
    )
    if (sameOrder && sameRoots) {
      await tx.$executeRawUnsafe('RELEASE SAVEPOINT brief_family_lock')
      return { lockOrder: after.lockOrder, familyOf: after.familyOf }
    }
    await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT brief_family_lock')
    await tx.$executeRawUnsafe('RELEASE SAVEPOINT brief_family_lock')
  }
  throw new Error('Brief family kept changing while it was being locked')
}

/**
 * Whether the Brief (or any ancestor/sibling/descendant Brief in its family
 * that would move with it) has a live attempt in a Run other than `targetRunId`.
 */
export async function hasLiveBriefAttemptInOtherRun(
  tenantId: string,
  briefId: string,
  targetRunId: string,
  options?: { includeDescendants?: boolean; excludeExecutionId?: string | null }
): Promise<boolean> {
  const ids = options?.includeDescendants
    ? await collectBriefFamilyIds(prisma, tenantId, briefId)
    : [briefId]
  const live = await prisma.execution.findFirst({
    where: {
      tenantId,
      briefId: { in: ids },
      runId: { not: targetRunId },
      finishedAt: null,
      status: { in: ['queued', 'running'] },
      ...(options?.excludeExecutionId
        ? { id: { not: options.excludeExecutionId } }
        : {}),
    },
    select: { id: true },
  })
  return live !== null
}

/**
 * Locks the full Brief family (`lockBriefFamiliesTx`: root first, then ids
 * ascending, re-locked when the family changed underneath), verifies
 * it is open and has no live attempt in another Run anywhere in the family,
 * moves the whole family to `targetRunId` when needed, and optionally advances
 * status / issuedAt — all inside the caller's attempt-creation transaction (S3).
 */
async function placeBriefTreeInRunTx(
  tx: Prisma.TransactionClient,
  params: {
    tenantId: string
    briefId: string
    targetRunId: string
    updatedAt: bigint
    excludeExecutionId?: string | null
    requireOpen?: boolean
    requireBriefRun?: boolean
    briefStatusUpdate?: {
      status: string
      issuedAt: bigint
    }
  }
): Promise<BriefRow> {
  const treeIds = (
    await lockBriefFamiliesTx(tx, params.tenantId, [params.briefId])
  ).familyOf.get(params.briefId)!
  const brief = await tx.brief.findFirstOrThrow({
    where: { id: params.briefId, tenantId: params.tenantId },
  })
  if (params.requireOpen && isBriefClosedForAttempts(brief)) {
    throw new BriefClosedError(brief.key, brief.status)
  }
  const moving = brief.runId !== params.targetRunId
  if (moving && params.requireBriefRun && brief.runId !== null) {
    throw new BriefAttemptRunConflictError(
      brief.key,
      params.targetRunId,
      brief.runId
    )
  }
  const liveCheckIds = moving ? treeIds : [params.briefId]
  const liveInOtherRun = await tx.execution.findFirst({
    where: {
      tenantId: params.tenantId,
      briefId: { in: liveCheckIds },
      runId: { not: params.targetRunId },
      finishedAt: null,
      status: { in: ['queued', 'running'] },
      ...(params.excludeExecutionId
        ? { id: { not: params.excludeExecutionId } }
        : {}),
    },
    select: { id: true },
  })
  if (liveInOtherRun) {
    throw new BriefLiveAttemptInOtherRunError(brief.key)
  }
  if (moving) {
    const rowsToMove = await tx.brief.findMany({
      where: {
        tenantId: params.tenantId,
        id: { in: treeIds },
        OR: [{ runId: null }, { runId: { not: params.targetRunId } }],
      },
      select: { id: true },
      orderBy: { id: 'asc' },
    })
    if (rowsToMove.length > 0) {
      try {
        await tx.brief.updateMany({
          where: {
            tenantId: params.tenantId,
            id: { in: rowsToMove.map((row) => row.id) },
          },
          data: {
            runId: params.targetRunId,
            stepId: null,
            updatedAt: params.updatedAt,
          },
        })
      } catch (error) {
        if ((error as { code?: unknown })?.code === 'P2002') {
          throw new BriefRunKeyConflictError()
        }
        throw error
      }
    }
  }
  if (params.briefStatusUpdate) {
    const updated = await tx.brief.update({
      where: { id: params.briefId },
      data: {
        status: params.briefStatusUpdate.status,
        issuedAt: brief.issuedAt ?? params.briefStatusUpdate.issuedAt,
        updatedAt: params.updatedAt,
      },
      include: { _count: { select: { executions: true } } },
    })
    return updated as BriefRow
  }
  const finalBrief = await tx.brief.findUniqueOrThrow({
    where: { id: params.briefId },
    include: { _count: { select: { executions: true } } },
  })
  return finalBrief as BriefRow
}

export type BriefNoteScope = {
  briefId: string
  phaseId: string | null
  parentBriefId: string | null
}

/**
 * A Brief owns its own notes. A Brief with no parent also owns the notes
 * written on its phase with no Brief; a child Brief never sees its siblings'.
 */
function briefNotesWhere(
  tenantId: string,
  scope: BriefNoteScope
): Prisma.PhaseNoteWhereInput {
  return scope.phaseId && !scope.parentBriefId
    ? {
        tenantId,
        OR: [
          { briefId: scope.briefId },
          { phaseId: scope.phaseId, briefId: null },
        ],
      }
    : { tenantId, briefId: scope.briefId }
}

export async function listBriefNotes(
  tenantId: string,
  scope: BriefNoteScope,
  limit = 50
) {
  return prisma.phaseNote.findMany({
    where: briefNotesWhere(tenantId, scope),
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit,
  })
}

const RESUME_BLOCKER_LIMIT = 20

/**
 * What a worker resuming a Brief must see however old it is: the latest
 * continuation note (a checkpoint when there is none) and every unresolved
 * blocker, newest first, up to a cap.
 */
export async function listResumeNotes(tenantId: string, scope: BriefNoteScope) {
  const where = briefNotesWhere(tenantId, scope)
  const order = [{ createdAt: 'desc' as const }, { id: 'desc' as const }]
  const [continuation, checkpoint, blockers] = await Promise.all([
    prisma.phaseNote.findFirst({
      where: { AND: [where, { kind: 'continuation' }] },
      orderBy: order,
    }),
    prisma.phaseNote.findFirst({
      where: { AND: [where, { kind: 'checkpoint' }] },
      orderBy: order,
    }),
    prisma.phaseNote.findMany({
      where: { AND: [where, { kind: 'blocker', resolvedAt: null }] },
      orderBy: order,
      take: RESUME_BLOCKER_LIMIT,
    }),
  ])
  return [continuation ?? checkpoint, ...blockers].filter(
    (note): note is NonNullable<typeof note> => note != null
  )
}

/** Marks an unresolved blocker note of this Brief resolved; resolving twice keeps the first time. */
export async function resolveBriefBlocker(
  tenantId: string,
  scope: BriefNoteScope,
  noteId: string,
  at: bigint
): Promise<'resolved' | 'not-found' | 'not-a-blocker'> {
  const note = await prisma.phaseNote.findFirst({
    where: { AND: [briefNotesWhere(tenantId, scope), { id: noteId }] },
    select: { id: true, kind: true, resolvedAt: true },
  })
  if (!note) return 'not-found'
  if (note.kind !== 'blocker') return 'not-a-blocker'
  if (note.resolvedAt === null) {
    await prisma.phaseNote.updateMany({
      where: { tenantId, id: note.id, resolvedAt: null },
      data: { resolvedAt: at },
    })
  }
  return 'resolved'
}

/** An imported note is found within this Brief's scope by its source reference(s) or id. */
export async function findBriefNoteByReference(
  tenantId: string,
  scope: BriefNoteScope,
  sourceRef: string | readonly string[],
  noteId: string | null
) {
  const refs = Array.isArray(sourceRef) ? [...sourceRef] : [sourceRef]
  return prisma.phaseNote.findFirst({
    where: {
      AND: [
        briefNotesWhere(tenantId, scope),
        {
          OR: [
            ...(refs.length === 1
              ? [{ sourceRef: refs[0]! }]
              : refs.length > 1
                ? [{ sourceRef: { in: refs } }]
                : []),
            ...(noteId ? [{ id: noteId }] : []),
          ],
        },
      ],
    },
  })
}

export async function createBriefNote(params: {
  id: string
  tenantId: string
  briefId: string
  phaseId: string | null
  briefRevisionId: string | null
  briefRevision: number | null
  kind: string
  bodyMarkdown: string
  issueId: string | null
  authorExecutionId: string | null
  authorUserId: string | null
  resolvedAt?: bigint | null
  sourceRef?: string | null
  createdAt: bigint
}) {
  return prisma.phaseNote.create({
    data: {
      id: params.id,
      tenantId: params.tenantId,
      briefId: params.briefId,
      phaseId: params.phaseId,
      briefRevisionId: params.briefRevisionId,
      briefRevision: params.briefRevision,
      kind: params.kind,
      bodyMarkdown: params.bodyMarkdown,
      issueId: params.issueId,
      authorExecutionId: params.authorExecutionId,
      authorUserId: params.authorUserId,
      resolvedAt: params.resolvedAt ?? null,
      sourceRef: params.sourceRef ?? null,
      createdAt: params.createdAt,
    },
  })
}

export async function findOpenExecutionByNativeRef(
  tenantId: string,
  nativeRef: string
): Promise<ExecutionRow | null> {
  return prisma.execution.findFirst({
    where: {
      tenantId,
      nativeRef,
      finishedAt: null,
      sessionOutcome: null,
      status: {
        notIn: [
          'completed',
          'failed',
          'cancelled',
          'canceled',
          'killed',
          'interrupted',
          'quota-exhausted',
        ],
      },
    },
    orderBy: [{ startedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
  })
}

export async function createBrief(params: {
  kind?: string
  id: string
  tenantId: string
  runId: string | null
  phaseId?: string | null
  stepId: string | null
  key: string
  title: string
  bodyMarkdown: string
  objective: string | null
  issuedAt?: bigint | null
  closedAt?: bigint | null
  authorExecutionId?: string | null
  status: string
  scopePaths: string[]
  forbiddenPaths: string[]
  recommendedCapability: string | null
  position: number
  size?: string | null
  dataLevel?: string | null
  parentBriefId?: string | null
  parentSections?: string[]
  authorUserId?: string | null
  createdAt: bigint
  updatedAt: bigint
}): Promise<BriefRow> {
  const insert = async (tx: Prisma.TransactionClient) => {
    if (params.parentBriefId) {
      // Same order as withRunTransaction -> placeBriefTreeInRunTx: Run first
      // (the caller), then the parent's whole family. After the lock, the
      // parent must still fit this child, or it would strand the child in a
      // Run the family left (R3-B2).
      await lockBriefFamiliesTx(tx, params.tenantId, [params.parentBriefId])
      const parent = await tx.brief.findFirst({
        where: { tenantId: params.tenantId, id: params.parentBriefId },
        select: { runId: true, phaseId: true },
      })
      const samePhase = Boolean(
        params.phaseId && parent?.phaseId === params.phaseId
      )
      if (
        !parent ||
        (!samePhase && (params.runId === null || parent.runId !== params.runId))
      ) {
        throw new BriefParentChangedError()
      }
    }
    const created = await tx.brief.create({
      data: params,
      include: { _count: { select: { executions: true } } },
    })
    await tx.briefRevision.create({
      data: briefRevisionData(created, 1, null, params.createdAt),
    })
    return created
  }
  const row =
    params.parentBriefId && params.runId
      ? await withRunTransaction(params.tenantId, params.runId, (tx) =>
          insert(tx)
        )
      : await prisma.$transaction(insert)
  if (!row) throw new BriefParentChangedError()
  return row as BriefRow
}

/** The revision of a Brief an Execution receives: the current one. */
async function currentBriefRevisionId(
  tx: Prisma.TransactionClient,
  tenantId: string,
  briefId: string | null | undefined
): Promise<string | null> {
  if (!briefId) return null
  const brief = await tx.brief.findFirst({
    where: { id: briefId, tenantId },
    select: { id: true, currentRevision: true },
  })
  if (!brief) return null
  const revision = await tx.briefRevision.findFirst({
    where: { briefId: brief.id, revision: brief.currentRevision },
    select: { id: true },
  })
  return revision?.id ?? null
}

type BriefContent = {
  id: string
  tenantId: string
  title: string
  objective: string | null
  bodyMarkdown: string
  scopePaths: string[]
  forbiddenPaths: string[]
  snapshot: unknown
  authorExecutionId: string | null
  authorUserId: string | null
}

function briefRevisionData(
  brief: BriefContent,
  revision: number,
  note: string | null,
  createdAt: bigint,
  author?: { userId?: string | null; executionId?: string | null }
) {
  return {
    id: generateId('briefRevision'),
    tenantId: brief.tenantId,
    briefId: brief.id,
    revision,
    title: brief.title,
    objective: brief.objective,
    bodyMarkdown: brief.bodyMarkdown,
    scopePaths: [...brief.scopePaths],
    forbiddenPaths: [...brief.forbiddenPaths],
    snapshot: (brief.snapshot ?? Prisma.DbNull) as Prisma.InputJsonValue,
    note,
    authorExecutionId: author?.executionId ?? brief.authorExecutionId,
    authorUserId: author?.userId ?? brief.authorUserId,
    createdAt,
  }
}

export async function listBriefsByPhase(
  tenantId: string,
  phaseId: string
): Promise<BriefRow[]> {
  const rows = await prisma.brief.findMany({
    where: { tenantId, phaseId },
    include: { _count: { select: { executions: true } } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  })
  return rows as BriefRow[]
}

export async function retrievePlanPhase(tenantId: string, phaseId: string) {
  return prisma.planPhase.findFirst({
    where: { id: phaseId, tenantId },
    select: { id: true, planId: true, projectId: true },
  })
}

/** Plan rows are read through the plans module, which owns those tables. */
export async function retrievePlanScope(tenantId: string, planId: string) {
  const plan = await resolvePlanById(tenantId, planId)
  return plan ? { id: plan.id, projectId: plan.projectId } : null
}

export async function retrieveProjectInTenant(
  tenantId: string,
  projectId: string
) {
  return prisma.project.findFirst({
    where: { id: projectId, tenantId },
    select: { id: true },
  })
}

/** Imported Run, scoped to the project that owns it. */
export async function retrieveProjectRunBySourceRef(
  tenantId: string,
  projectId: string,
  sourceRef: string
): Promise<RunRow | null> {
  const row = await prisma.run.findFirst({
    where: { tenantId, projectId, sourceRef },
  })
  return row as RunRow | null
}

/** Imported Decision, scoped to the Plan that owns it. */
export async function findPlanDecisionBySourceRef(
  tenantId: string,
  planId: string,
  sourceRef: string
): Promise<DecisionRow | null> {
  const row = await prisma.decision.findFirst({
    where: { tenantId, planId, sourceRef },
    include: { plan: { select: { key: true } } },
  })
  return row as DecisionRow | null
}

/** Imported Execution, scoped to the Run that owns it. */
export async function retrieveRunExecutionBySourceRef(
  tenantId: string,
  runId: string,
  sourceRef: string
): Promise<ExecutionRow | null> {
  const row = await prisma.execution.findFirst({
    where: { tenantId, runId, sourceRef },
  })
  return row as ExecutionRow | null
}

/** Reports an import wrote for one source path, newest first. */
export async function listImportedReports(
  tenantId: string,
  filter: { executionId: string } | { runId: string },
  sourceRefPrefix: string
) {
  return prisma.executionReport.findMany({
    where: {
      tenantId,
      sourceRef: { startsWith: sourceRefPrefix },
      ...('executionId' in filter
        ? { executionId: filter.executionId }
        : { execution: { runId: filter.runId } }),
    },
    orderBy: { sequence: 'desc' },
  })
}

export async function applyWorkflowBriefs(
  tenantId: string,
  runId: string,
  template: WorkflowTemplate,
  kinds: readonly BriefKind[],
  title: string
): Promise<BriefRow[] | null> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM projects_runs WHERE tenant_id=${tenantId} AND id=${runId} FOR UPDATE`
    )
    const run = await tx.run.findFirst({ where: { tenantId, id: runId } })
    if (!run || isTerminalRunStatus(run.status)) return null
    const existing = await tx.brief.findMany({
      where: { tenantId, runId },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
    })
    const keys = kinds.map(
      (kind, index) => `workflow-${template}-${index + 1}-${kind}`
    )
    const applied = existing.filter((brief) => keys.includes(brief.key))
    if (applied.length > 0) return applied
    const timestamp = BigInt(nowUnixSeconds())
    const rows: BriefRow[] = []
    const position =
      Math.max(-1, ...existing.map((brief) => brief.position)) + 1
    for (const [index, kind] of kinds.entries()) {
      const row = await tx.brief.create({
        data: {
          id: generateId('brief'),
          tenantId,
          runId,
          key: keys[index],
          kind,
          title: `${title.slice(0, 270)} — ${kind}`,
          bodyMarkdown: `${kind}: ${title}. Pull projects_context before starting and follow its report contract.`,
          status: 'draft',
          position: position + index,
          scopePaths: [],
          forbiddenPaths: [],
          recommendedCapability: briefCapabilities[kind] ?? null,
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      })
      await tx.briefRevision.create({
        data: briefRevisionData(row, 1, null, timestamp),
      })
      rows.push(row)
    }
    return rows
  })
}

export async function countBriefExecutions(tenantId: string, briefId: string) {
  return prisma.execution.count({ where: { tenantId, briefId } })
}

export async function updateBrief(
  id: string,
  params: {
    /** Places the Brief in a Run (an attempt started there); a step of the old Run no longer applies. */
    runId?: string
    kind?: string
    title?: string
    bodyMarkdown?: string
    objective?: string | null
    stepId?: string | null
    status?: string
    scopePaths?: string[]
    forbiddenPaths?: string[]
    recommendedCapability?: string | null
    position?: number
    size?: string | null
    dataLevel?: string | null
    parentBriefId?: string | null
    parentSections?: string[]
    snapshot?: Prisma.InputJsonValue | null
    issuedAt?: bigint | null
    closedAt?: bigint | null
    updatedAt: bigint
    /** Who changed the text, and why; recorded when the text changes. */
    revision?: {
      note?: string | null
      userId?: string | null
      executionId?: string | null
    }
  }
): Promise<BriefRow> {
  const { snapshot, revision, ...rest } = params
  const data = {
    ...rest,
    ...(snapshot === undefined ? {} : { snapshot: snapshot ?? Prisma.DbNull }),
  }
  // When a Brief update touches `runId` or `stepId`, lock Issue -> Run ->
  // Executions via `withRunTransaction` before locking Brief rows so this path
  // obeys the same global lock order as every Run transaction (R3-B2, R3-S5).
  const initialPeek = await prisma.brief.findUnique({
    where: { id },
    select: { tenantId: true, runId: true, parentBriefId: true },
  })
  const targetRunId =
    params.runId ??
    (params.stepId !== undefined ? (initialPeek?.runId ?? null) : null)
  const applyUpdate = async (tx: Prisma.TransactionClient) => {
    // Lock the touched Brief family (or both families on re-parent) once in
    // strictly ascending `id` order so structural-field locking, concurrent
    // identical text edits, re-parenting, and attempt launches serialize
    // without AB-BA deadlocks (S4, R3-B2, R3-S5).
    const peek = await tx.brief.findUnique({
      where: { id },
      select: { tenantId: true, parentBriefId: true },
    })
    if (peek) {
      const seedIds =
        params.parentBriefId !== undefined
          ? [
              id,
              ...(params.parentBriefId ? [params.parentBriefId] : []),
              ...(peek.parentBriefId ? [peek.parentBriefId] : []),
            ]
          : [id]
      await lockBriefFamiliesTx(tx, peek.tenantId, seedIds)
    }
    const current = await tx.brief.findUniqueOrThrow({ where: { id } })
    if (
      params.parentBriefId &&
      params.parentBriefId !== (current.parentBriefId ?? null)
    ) {
      // After the lock the new parent must still exist, fit this Brief's Run
      // or phase, and not descend from this Brief.
      const parent = await tx.brief.findFirst({
        where: { tenantId: current.tenantId, id: params.parentBriefId },
        select: { runId: true, phaseId: true, parentBriefId: true },
      })
      const samePhase = Boolean(
        current.phaseId && parent?.phaseId === current.phaseId
      )
      let cycle = params.parentBriefId === id
      let cursor = parent?.parentBriefId ?? null
      for (let depth = 0; cursor && !cycle && depth < 1000; depth += 1) {
        if (cursor === id) cycle = true
        const next = await tx.brief.findFirst({
          where: { tenantId: current.tenantId, id: cursor },
          select: { parentBriefId: true },
        })
        cursor = next?.parentBriefId ?? null
      }
      if (
        !parent ||
        cycle ||
        (!samePhase &&
          (current.runId === null || parent.runId !== current.runId))
      ) {
        throw new BriefParentChangedError()
      }
    }
    const structuralFields: string[] = []
    if (
      params.kind !== undefined &&
      params.kind !== (current.kind ?? 'implementation')
    )
      structuralFields.push('kind')
    if (params.size !== undefined && params.size !== (current.size ?? null))
      structuralFields.push('size')
    if (
      params.dataLevel !== undefined &&
      params.dataLevel !== (current.dataLevel ?? null)
    )
      structuralFields.push('dataLevel')
    if (
      params.parentBriefId !== undefined &&
      params.parentBriefId !== (current.parentBriefId ?? null)
    )
      structuralFields.push('parentBriefId')
    if (
      params.parentSections !== undefined &&
      JSON.stringify(params.parentSections) !==
        JSON.stringify(current.parentSections ?? [])
    )
      structuralFields.push('parentSections')
    if (
      params.stepId !== undefined &&
      params.stepId !== (current.stepId ?? null)
    )
      structuralFields.push('stepId')
    if (structuralFields.length > 0) {
      const live = await tx.execution.findFirst({
        where: {
          tenantId: current.tenantId,
          briefId: current.id,
          finishedAt: null,
          status: { in: ['queued', 'running'] },
        },
        select: { id: true },
      })
      if (live) {
        throw new BriefStructureLockedError(current.key, structuralFields)
      }
    }
    const changed =
      (params.title !== undefined && params.title !== current.title) ||
      (params.objective !== undefined &&
        params.objective !== current.objective) ||
      (params.bodyMarkdown !== undefined &&
        params.bodyMarkdown !== current.bodyMarkdown) ||
      (params.scopePaths !== undefined &&
        params.scopePaths.join('\n') !== current.scopePaths.join('\n')) ||
      (params.forbiddenPaths !== undefined &&
        params.forbiddenPaths.join('\n') !== current.forbiddenPaths.join('\n'))
    const updated = await tx.brief.update({
      where: { id },
      data: {
        ...data,
        ...(changed ? { currentRevision: { increment: 1 } } : {}),
      },
      include: { _count: { select: { executions: true } } },
    })
    if (changed) {
      await tx.briefRevision.create({
        data: briefRevisionData(
          updated,
          updated.currentRevision,
          revision?.note ?? null,
          params.updatedAt,
          revision
        ),
      })
    } else if (
      snapshot !== undefined &&
      current.currentRevision === 1 &&
      current.snapshot === null
    ) {
      await tx.briefRevision.updateMany({
        where: { tenantId: current.tenantId, briefId: current.id, revision: 1 },
        data: { snapshot: snapshot ?? Prisma.DbNull },
      })
    }
    return updated
  }
  const row =
    initialPeek && targetRunId
      ? await withRunTransaction(initialPeek.tenantId, targetRunId, (tx) =>
          applyUpdate(tx)
        )
      : await prisma.$transaction(applyUpdate)
  if (!row) {
    // Run disappeared before lock: fall back to direct transaction so the
    // caller gets the standard Prisma not-found or constraint behavior.
    return (await prisma.$transaction(applyUpdate)) as BriefRow
  }
  return row as BriefRow
}

export async function deleteBrief(
  tenantId: string,
  id: string
): Promise<'deleted' | 'has-attempts' | 'not-found'> {
  return prisma.$transaction(async (tx) => {
    await lockBriefFamiliesTx(tx, tenantId, [id])
    const existing = await tx.brief.findFirst({
      where: { id, tenantId },
      select: { id: true },
    })
    if (!existing) return 'not-found'
    const attempts = await tx.execution.count({
      where: { tenantId, briefId: id },
    })
    if (attempts > 0) return 'has-attempts'
    await tx.brief.delete({ where: { id } })
    return 'deleted'
  })
}

export async function listDependenciesByRun(
  tenantId: string,
  runId: string
): Promise<RunDependencyRow[]> {
  const rows = await prisma.runDependency.findMany({
    where: { tenantId, runId },
    orderBy: { createdAt: 'asc' },
  })
  return rows as RunDependencyRow[]
}

export async function retrieveDependency(
  tenantId: string,
  id: string
): Promise<RunDependencyRow | null> {
  const row = await prisma.runDependency.findFirst({
    where: { id, tenantId },
  })
  return row as RunDependencyRow | null
}

export async function createDependency(params: {
  id: string
  tenantId: string
  runId: string
  fromType: string
  fromId: string
  toType: string
  toId: string
  createdAt: bigint
}): Promise<RunDependencyRow> {
  const row = await prisma.runDependency.create({ data: params })
  return row as RunDependencyRow
}

export async function deleteDependency(id: string): Promise<void> {
  await prisma.runDependency.delete({ where: { id } })
}

export async function listDecisionsByRun(
  tenantId: string,
  runId: string
): Promise<DecisionRow[]> {
  const rows = await prisma.decision.findMany({
    where: { tenantId, runId },
    include: { plan: { select: { key: true } } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows as DecisionRow[]
}

export async function listDecisionsByScope(
  tenantId: string,
  scope: { planId: string } | { phaseId: string }
): Promise<DecisionRow[]> {
  const rows = await prisma.decision.findMany({
    where: { tenantId, ...scope },
    include: { plan: { select: { key: true } } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows as DecisionRow[]
}

export async function listDecisionsByIds(
  tenantId: string,
  ids: readonly string[]
): Promise<DecisionRow[]> {
  if (ids.length === 0) return []
  const rows = await prisma.decision.findMany({
    where: { tenantId, id: { in: [...ids] } },
    include: { plan: { select: { key: true } } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows as DecisionRow[]
}

export async function retrieveDecision(
  tenantId: string,
  id: string
): Promise<DecisionRow | null> {
  const row = await prisma.decision.findFirst({
    where: { id, tenantId },
    include: { plan: { select: { key: true } } },
  })
  return row as DecisionRow | null
}

export async function findDecisionKnowledgeSource(
  tenantId: string,
  decisionId: string
): Promise<{
  id: string
  repositoryId: string
  path: string
  commit: string | null
  state: string
} | null> {
  return prisma.knowledgeSource.findFirst({
    where: { tenantId, recordType: 'decision', recordId: decisionId },
    select: {
      id: true,
      repositoryId: true,
      path: true,
      commit: true,
      state: true,
    },
  })
}

export async function retrieveDecisionByNumber(
  tenantId: string,
  scope: string | { planId?: null; projectId: string },
  number: number
): Promise<DecisionRow | null> {
  const planScope =
    typeof scope === 'string' ? { tenantId, planId: scope } : null
  const include = { plan: { select: { key: true } } }
  if (planScope) {
    const legacy = await prisma.decision.findFirst({
      where: {
        ...planScope,
        OR: [
          { legacyPlanNumber: number },
          {
            provenance: 'imported',
            sourceRef: {
              startsWith: 'decision:',
              endsWith: `/D${String(number).padStart(2, '0')}`,
            },
          },
        ],
      },
      include,
      orderBy: [
        { legacyPlanNumber: { sort: 'asc', nulls: 'last' } },
        { id: 'asc' },
      ],
    })
    if (legacy) return legacy as DecisionRow
  }
  const row = await prisma.decision.findFirst({
    where:
      typeof scope === 'string'
        ? { tenantId, planId: scope, number }
        : { tenantId, projectId: scope.projectId, number },
    include,
  })
  return row as DecisionRow | null
}

export async function createDecision(params: {
  id: string
  tenantId: string
  projectId: string
  runId: string | null
  planId?: string | null
  phaseId?: string | null
  stepId: string | null
  title: string
  kind: string
  createdByExecutionId?: string | null
  bodyMarkdown: string
  category?: string | null
  alternatives?: unknown
  consequencesMarkdown?: string
  status: string
  decidedAt?: bigint | null
  decidedByUserId?: string | null
  decidedByExecutionId?: string | null
  provenance?: string
  sourceRef?: string | null
  revisionAuthor: { userId: string | null; executionId: string | null }
  createdAt: bigint
  updatedAt: bigint
}): Promise<DecisionRow> {
  return prisma.$transaction(async (tx) => {
    if (params.provenance === 'imported' && params.planId && params.sourceRef) {
      const lockKey = `decision-import:${params.tenantId}:${params.planId}:${params.sourceRef}`
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`
      const existing = await tx.decision.findFirst({
        where: {
          tenantId: params.tenantId,
          planId: params.planId,
          sourceRef: params.sourceRef,
        },
        include: { plan: { select: { key: true } } },
      })
      if (existing) return existing as DecisionRow
    }
    const chosenNumber = await allocateDecisionNumber(
      tx,
      params.tenantId,
      params.projectId
    )

    const row = await tx.decision.create({
      data: {
        id: params.id,
        tenantId: params.tenantId,
        projectId: params.projectId,
        number: chosenNumber,
        runId: params.runId,
        planId: params.planId ?? null,
        phaseId: params.phaseId ?? null,
        stepId: params.stepId,
        title: params.title,
        kind: params.kind,
        createdByUserId: params.revisionAuthor.userId ?? null,
        createdByExecutionId:
          params.revisionAuthor.executionId ??
          params.createdByExecutionId ??
          null,
        bodyMarkdown: params.bodyMarkdown,
        category: params.category ?? null,
        alternatives: (params.alternatives ?? []) as Prisma.InputJsonValue,
        consequencesMarkdown: params.consequencesMarkdown ?? '',
        status: params.status,
        decidedAt: params.decidedAt ?? null,
        decidedByUserId: params.decidedByUserId ?? null,
        decidedByExecutionId: params.decidedByExecutionId ?? null,
        provenance: params.provenance ?? 'native',
        sourceRef: params.sourceRef ?? null,
        currentRevision: 1,
        createdAt: params.createdAt,
        updatedAt: params.updatedAt,
      },
      include: {
        plan: {
          select: { key: true },
        },
      },
    })

    await tx.decisionRevision.create({
      data: {
        id: generateId('decisionRevision'),
        tenantId: params.tenantId,
        decisionId: params.id,
        revision: 1,
        title: params.title,
        bodyMarkdown: params.bodyMarkdown,
        alternatives: (params.alternatives ?? []) as Prisma.InputJsonValue,
        consequencesMarkdown: params.consequencesMarkdown ?? '',
        note: null,
        createdByUserId: params.revisionAuthor.userId ?? null,
        createdByExecutionId: params.revisionAuthor.executionId ?? null,
        createdAt: params.createdAt,
      },
    })

    return row as DecisionRow
  })
}

export async function updateDecision(
  id: string,
  params: {
    title?: string
    kind?: string
    bodyMarkdown?: string
    category?: string | null
    alternatives?: unknown
    consequencesMarkdown?: string
    stepId?: string | null
    status?: string
    supersededById?: string | null
    decidedAt?: bigint | null
    decidedByUserId?: string | null
    decidedByExecutionId?: string | null
    revision?: {
      note: string | null
      userId: string | null
      executionId: string | null
    }
    updatedAt: bigint
  }
): Promise<DecisionRow> {
  const { revision, ...rest } = params
  const updateData = {
    ...rest,
    ...(revision ? { currentRevision: { increment: 1 } } : {}),
  } as Prisma.DecisionUncheckedUpdateInput

  if (revision || params.status === 'superseded') {
    return await prisma.$transaction(async (tx) => {
      const previous =
        params.status === 'superseded'
          ? await tx.decision.findUnique({
              where: { id },
              select: { status: true },
            })
          : null
      const row = await tx.decision.update({
        where: { id },
        data: updateData,
        include: {
          plan: {
            select: { key: true },
          },
        },
      })
      if (revision)
        await tx.decisionRevision.create({
          data: {
            id: generateId('decisionRevision'),
            tenantId: row.tenantId,
            decisionId: row.id,
            revision: row.currentRevision,
            title: row.title,
            bodyMarkdown: row.bodyMarkdown,
            alternatives: row.alternatives as Prisma.InputJsonValue,
            consequencesMarkdown: row.consequencesMarkdown,
            note: revision.note ?? null,
            createdByUserId: revision.userId ?? null,
            createdByExecutionId: revision.executionId ?? null,
            createdAt: row.updatedAt,
          },
        })
      if (params.status === 'superseded' && previous?.status !== 'superseded') {
        await flagDecisionDependentsForReview(tx, row)
      }
      return row as DecisionRow
    })
  }

  const row = await prisma.decision.update({
    where: { id },
    data: updateData,
    include: {
      plan: {
        select: { key: true },
      },
    },
  })
  return row as DecisionRow
}

export type DecisionRevisionRow = {
  id: string
  tenantId: string
  decisionId: string
  revision: number
  title: string
  bodyMarkdown: string
  alternatives: unknown
  consequencesMarkdown: string
  note: string | null
  createdByUserId: string | null
  createdByExecutionId: string | null
  createdAt: bigint
}

export async function listDecisionRevisions(
  tenantId: string,
  decisionId: string
): Promise<DecisionRevisionRow[]> {
  const rows = await prisma.decisionRevision.findMany({
    where: { tenantId, decisionId },
    orderBy: { revision: 'desc' },
  })
  return rows as DecisionRevisionRow[]
}

export async function listProjectDecisionsWithReferences(
  tenantId: string,
  projectId: string
): Promise<(DecisionRow & { references: DecisionReferenceRow[] })[]> {
  const rows = await prisma.decision.findMany({
    where: { tenantId, projectId },
    include: {
      references: true,
      plan: {
        select: { key: true },
      },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows as (DecisionRow & { references: DecisionReferenceRow[] })[]
}

export type DecisionReferenceRow = {
  id: string
  tenantId: string
  decisionId: string
  targetType: string
  targetId: string
  targetBlockId: string
  relation: string
  pinnedRevision: number | null
  provenance: string
  createdByUserId: string | null
  createdByExecutionId: string | null
  createdAt: bigint
}

export async function upsertDecisionReference(row: {
  id?: string
  tenantId: string
  decisionId: string
  targetType: string
  targetId: string
  targetBlockId?: string
  relation: string
  pinnedRevision?: number | null
  provenance?: string
  createdByUserId?: string | null
  createdByExecutionId?: string | null
  createdAt?: bigint
}): Promise<DecisionReferenceRow> {
  const targetBlockId = row.targetBlockId ?? ''
  const result = await prisma.decisionReference.upsert({
    where: {
      decisionId_targetType_targetId_targetBlockId_relation: {
        decisionId: row.decisionId,
        targetType: row.targetType,
        targetId: row.targetId,
        targetBlockId,
        relation: row.relation,
      },
    },
    create: {
      id: row.id ?? generateId('decisionReference'),
      tenantId: row.tenantId,
      decisionId: row.decisionId,
      targetType: row.targetType,
      targetId: row.targetId,
      targetBlockId,
      relation: row.relation,
      pinnedRevision: row.pinnedRevision ?? null,
      provenance: row.provenance ?? 'native',
      createdByUserId: row.createdByUserId ?? null,
      createdByExecutionId: row.createdByExecutionId ?? null,
      createdAt: row.createdAt ?? BigInt(nowUnixSeconds()),
    },
    update: {
      pinnedRevision: row.pinnedRevision ?? null,
      provenance: row.provenance ?? 'native',
    },
  })
  return result as DecisionReferenceRow
}

export async function deleteDecisionReferences(
  tenantId: string,
  decisionId: string,
  targetType: string,
  targetId: string,
  relation: string
) {
  return prisma.decisionReference.deleteMany({
    where: {
      tenantId,
      decisionId,
      targetType,
      targetId,
      relation,
    },
  })
}

export async function listDecisionReferences(
  tenantId: string,
  decisionId: string
): Promise<DecisionReferenceRow[]> {
  const rows = await prisma.decisionReference.findMany({
    where: { tenantId, decisionId },
    orderBy: { createdAt: 'asc' },
  })
  return rows as DecisionReferenceRow[]
}

export async function listReferencesToTarget(
  tenantId: string,
  targetType: string,
  targetId: string,
  relation?: string
): Promise<DecisionReferenceRow[]> {
  const rows = await prisma.decisionReference.findMany({
    where: {
      tenantId,
      targetType,
      targetId,
      ...(relation ? { relation } : {}),
    },
    orderBy: { createdAt: 'asc' },
  })
  return rows as DecisionReferenceRow[]
}

export async function listCodePathReferences(
  tenantId: string,
  repositoryId: string
): Promise<DecisionReferenceRow[]> {
  const rows = await prisma.decisionReference.findMany({
    where: {
      tenantId,
      targetType: 'code-path',
      targetId: { startsWith: `${repositoryId}:` },
    },
    orderBy: { createdAt: 'asc' },
  })
  return rows as DecisionReferenceRow[]
}

export async function deleteParsedReferencesExcept(
  tenantId: string,
  targetType: string,
  targetId: string,
  keepDecisionIds: string[],
  relation?: string
) {
  return prisma.decisionReference.deleteMany({
    where: {
      tenantId,
      targetType,
      targetId,
      provenance: 'parsed',
      decisionId: { notIn: keepDecisionIds },
      ...(relation ? { relation } : {}),
    },
  })
}

export async function targetExists(
  tenantId: string,
  targetType: string,
  targetId: string,
  projectId?: string | null
): Promise<boolean> {
  switch (targetType) {
    case 'plan':
      return Boolean(await findPlanSummary(tenantId, targetId))
    case 'plan-document':
      return Boolean(await findPlanDocumentReference(tenantId, targetId))
    case 'phase':
      return Boolean(
        await prisma.planPhase.findFirst({
          where: { id: targetId, tenantId },
          select: { id: true },
        })
      )
    case 'brief':
      return Boolean(
        await prisma.brief.findFirst({
          where: { id: targetId, tenantId },
          select: { id: true },
        })
      )
    case 'issue':
      return Boolean(
        await prisma.issue.findFirst({
          where: { id: targetId, tenantId },
          select: { id: true },
        })
      )
    case 'goal':
      return Boolean(
        await prisma.goal.findFirst({
          where: { id: targetId, tenantId },
          select: { id: true },
        })
      )
    case 'doc': {
      const page = await findPageSummary(tenantId, targetId)
      return Boolean(
        page && (projectId === undefined || page.projectId === projectId)
      )
    }
    case 'software-setting':
    case 'software-setting-default':
      return Boolean(
        projectId !== null &&
        (await prisma.softwareSetting.findFirst({
          where: { id: targetId, tenantId, projectId },
          select: { id: true },
        }))
      )
    case 'software-entity':
      return Boolean(
        await prisma.softwareEntity.findFirst({
          where: { id: targetId, tenantId },
          select: { id: true },
        })
      )
    case 'pull-request':
      return Boolean(
        await prisma.codePullRequest.findFirst({
          where: { id: targetId, tenantId },
          select: { id: true },
        })
      )
    case 'decision':
      return Boolean(
        await prisma.decision.findFirst({
          where: { id: targetId, tenantId },
          select: { id: true },
        })
      )
    case 'execution':
      return Boolean(
        await prisma.execution.findFirst({
          where: { id: targetId, tenantId },
          select: { id: true },
        })
      )
    case 'report':
      return Boolean(
        await prisma.executionReport.findFirst({
          where: { id: targetId, tenantId },
          select: { id: true },
        })
      )
    case 'release':
      return Boolean(
        await prisma.release.findFirst({
          where: { id: targetId, tenantId },
          select: { id: true },
        })
      )
    case 'code-path': {
      const colonIndex = targetId.indexOf(':')
      if (colonIndex <= 0) return false
      const repoId = targetId.slice(0, colonIndex)
      const pathPart = targetId.slice(colonIndex + 1)
      if (!pathPart.trim()) return false
      return Boolean(
        await prisma.repository.findFirst({
          where: { id: repoId, tenantId },
          select: { id: true },
        })
      )
    }
    default:
      return false
  }
}

export function findPlanDocumentReference(tenantId: string, id: string) {
  return prisma.planDocument.findFirst({
    where: { tenantId, id },
    select: { id: true, planId: true, title: true, path: true },
  })
}

export async function listExecutionsByRun(
  tenantId: string,
  runId: string
): Promise<ExecutionRow[]> {
  const rows = await prisma.execution.findMany({
    where: { tenantId, runId },
    include: { briefRevision: { select: { revision: true } } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows as ExecutionRow[]
}

export async function listExecutionIdsByRunAndModel(
  tenantId: string,
  filter: { runId?: string; model?: string }
): Promise<string[]> {
  const rows = await prisma.execution.findMany({
    where: {
      tenantId,
      ...(filter.runId ? { runId: filter.runId } : {}),
      ...(filter.model
        ? {
            OR: [
              { modelKey: filter.model },
              { rawModelIdentifier: filter.model },
            ],
          }
        : {}),
    },
    select: { id: true },
  })
  return rows.map((row) => row.id)
}

export function retrieveExecutionPlace(tenantId: string, id: string) {
  return prisma.execution.findFirst({
    where: { id, tenantId },
    select: { runId: true, parentExecutionId: true },
  })
}

export async function retrieveExecution(
  tenantId: string,
  id: string
): Promise<ExecutionRow | null> {
  const row = await prisma.execution.findFirst({
    where: { id, tenantId },
    include: {
      briefRevision: { select: { revision: true } },
      launchProvenance: {
        select: {
          launchSource: true,
          requestedHarness: true,
          resolvedHarness: true,
          requestedModel: true,
          resolvedModel: true,
          requestedEffort: true,
          resolvedEffort: true,
          resolvedAccount: true,
        },
      },
    },
  })
  return row as ExecutionRow | null
}

/** Serialize binding writes with the Run so concurrent retries cannot change authority. */
export async function bindExecutionRuntime(params: {
  tenantId: string
  runId: string
  executionId: string
  parentExecutionId?: string
  binding: {
    provider: string
    authority: 'projects' | 'external' | 'observed'
    pid?: number | null
    pidStartTime?: string | null
    machineId?: string | null
    taskRef: string | null
    threadRef: string | null
    runRef: string | null
    nodeRef: string | null
    harness: string | null
    model: string | null
    reasoningEffort: string | null
    accessMode: string | null
    metadata: Prisma.InputJsonObject | null
  }
}): Promise<'bound' | 'conflict' | 'not-found'> {
  const result = await withRunTransaction(
    params.tenantId,
    params.runId,
    async (tx) => {
      const execution = await tx.execution.findFirst({
        where: {
          id: params.executionId,
          tenantId: params.tenantId,
          runId: params.runId,
          ...(params.parentExecutionId !== undefined
            ? { parentExecutionId: params.parentExecutionId }
            : {}),
        },
      })
      if (!execution) return 'not-found' as const
      const existing = await tx.executionRuntimeBinding.findUnique({
        where: {
          tenantId_executionId: {
            tenantId: params.tenantId,
            executionId: execution.id,
          },
        },
      })
      const {
        pid = null,
        pidStartTime = null,
        machineId = null,
        ...coreBinding
      } = params.binding
      if (existing) {
        if (params.parentExecutionId !== undefined) {
          const immutableBinding: Record<
            keyof typeof coreBinding | 'executionId',
            unknown
          > = {
            executionId: existing.executionId,
            provider: existing.provider,
            authority: existing.authority,
            taskRef: existing.taskRef,
            threadRef: existing.threadRef,
            runRef: existing.runRef,
            nodeRef: existing.nodeRef,
            harness: existing.harness,
            model: existing.model,
            reasoningEffort: existing.reasoningEffort,
            accessMode: existing.accessMode,
            metadata: existing.metadata,
          }
          const matches = isDeepStrictEqual(immutableBinding, {
            ...coreBinding,
            executionId: execution.id,
          })
          if (!matches) return 'conflict' as const
          if (pid !== null || pidStartTime !== null || machineId !== null) {
            await tx.executionRuntimeBinding.update({
              where: {
                tenantId_executionId: {
                  tenantId: params.tenantId,
                  executionId: execution.id,
                },
              },
              data: {
                ...(pid !== null ? { pid } : {}),
                ...(pidStartTime !== null ? { pidStartTime } : {}),
                ...(machineId !== null ? { machineId } : {}),
              },
            })
          }
          return 'bound' as const
        }
        if (
          existing.authority !== params.binding.authority ||
          existing.provider !== params.binding.provider
        )
          return 'conflict' as const
        await tx.executionRuntimeBinding.update({
          where: {
            tenantId_executionId: {
              tenantId: params.tenantId,
              executionId: execution.id,
            },
          },
          data: {
            ...coreBinding,
            ...(pid !== null ? { pid } : {}),
            ...(pidStartTime !== null ? { pidStartTime } : {}),
            ...(machineId !== null ? { machineId } : {}),
            metadata: params.binding.metadata ?? Prisma.DbNull,
          },
        })
        return 'bound' as const
      }
      await tx.executionRuntimeBinding.create({
        data: {
          ...coreBinding,
          pid,
          ...(pidStartTime !== null ? { pidStartTime } : {}),
          machineId,
          tenantId: params.tenantId,
          metadata: params.binding.metadata ?? Prisma.DbNull,
          executionId: execution.id,
        },
      })
      await tx.executionLaunchProvenance.updateMany({
        where: { tenantId: params.tenantId, executionId: execution.id },
        data: {
          resolvedHarness: params.binding.harness,
          resolvedModel: params.binding.model,
          resolvedEffort: params.binding.reasoningEffort,
          resolvedAccess: params.binding.accessMode,
        },
      })
      return 'bound' as const
    }
  )
  return result ?? 'not-found'
}

const TERMINAL_PROCESS_STATUSES = new Set([
  'exited',
  'lost',
  'startup_failed',
  'cancelled',
])
const NON_TERMINAL_ORDER: Record<string, number> = {
  pending: 0,
  starting: 1,
  connected: 2,
  running: 3,
}

/**
 * Records that the process of a running Execution is still alive, with the
 * effects a heartbeat has in `updateProcessRuntime`: it moves the heartbeat
 * unless the last one is under ten seconds old, and then also renews the
 * lease of an open dispatch request. False when the Execution is in any other
 * state, which only `updateProcessRuntime` can judge. The Execution is locked
 * before its state is read, so a heartbeat never revives one that just ended.
 */
export async function recordProcessHeartbeat(params: {
  tenantId: string
  executionId: string
  parentExecutionId?: string
  now: bigint
}): Promise<boolean> {
  const leaseExpiresAt = params.now + BigInt(RUNNING_LEASE_SECONDS)
  const alive = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
    WITH execution AS (
      SELECT id FROM projects_executions
      WHERE tenant_id = ${params.tenantId} AND id = ${params.executionId}
        AND status = 'running'
        AND session_outcome IS DISTINCT FROM 'cancelled'
        ${params.parentExecutionId === undefined ? Prisma.empty : Prisma.sql`AND parent_execution_id = ${params.parentExecutionId}`}
      FOR UPDATE
    ), alive AS (
      SELECT b.execution_id AS id, b.heartbeat_at
      FROM projects_execution_runtime_bindings b
      JOIN execution ON execution.id = b.execution_id
      WHERE b.tenant_id = ${params.tenantId}
        AND b.runtime_status IN ('connected', 'running')
        AND b.runtime_updated_at IS NOT NULL
      FOR UPDATE OF b
    ), beat AS (
      UPDATE projects_execution_runtime_bindings b
      SET heartbeat_at = ${params.now}
      FROM alive
      WHERE b.execution_id = alive.id
        AND (alive.heartbeat_at IS NULL OR alive.heartbeat_at <= ${params.now - 10n})
      RETURNING b.execution_id AS id
    ), renewed AS (
      UPDATE projects_run_dispatch_items item
      SET state = 'running', reason_code = NULL, reason_detail = NULL,
        lease_expires_at = ${leaseExpiresAt}, updated_at = ${params.now}
      FROM beat
      WHERE item.tenant_id = ${params.tenantId} AND item.task_id = beat.id
        AND item.state NOT IN (${Prisma.join([...TERMINAL_STATES])})
      RETURNING item.id
    ), attempts AS (
      UPDATE projects_run_dispatch_attempts attempt
      SET heartbeat_at = ${params.now}, lease_expires_at = ${leaseExpiresAt}
      FROM renewed
      WHERE attempt.tenant_id = ${params.tenantId}
        AND attempt.item_id = renewed.id AND attempt.finished_at IS NULL
      RETURNING attempt.id
    )
    SELECT id FROM alive
  `)
  return alive.length > 0
}

export async function updateProcessRuntime(params: {
  tenantId: string
  runId: string
  executionId: string
  parentExecutionId?: string
  runtimeStatus?: string
  unacceptedCommandId?: string
  exitCode?: number | null
  exitedAt?: bigint
  terminationReason?: string | null
  pid?: number | null
  pidStartTime?: string | null
  account?: string | null
  accountRef?: string | null
  model?: string | null
  machineId?: string | null
  provider?: string
  authority?: 'projects' | 'external' | 'observed'
  harness?: string
  threadRef?: string | null
  runRef?: string | null
  heartbeat?: true
  metadata?: Prisma.InputJsonObject | null
  signal?: string | null
  scopeViolations?: string[]
  recordedLaunch?: {
    source: 'offline-replay' | 'run-attach'
    harness: string
    model: string
    effort?: string
    account?: string
    attribution: ExecutionRuntimeAttribution
  }
  updatedAt: bigint
}): Promise<
  | { kind: 'updated'; runtimeStatus: string }
  | { kind: 'late-exit' }
  | { kind: 'unchanged' }
  | { kind: 'terminal'; currentStatus: string }
  | { kind: 'invalid-transition'; currentStatus: string }
  | { kind: 'launch-conflict' }
  | { kind: 'not-found' }
> {
  const result = await withRunTransaction(
    params.tenantId,
    params.runId,
    async (tx, run) => {
      const execution = await tx.execution.findFirst({
        where: {
          id: params.executionId,
          tenantId: params.tenantId,
          runId: params.runId,
          ...(params.parentExecutionId !== undefined
            ? { parentExecutionId: params.parentExecutionId }
            : {}),
        },
        include: { runtimeBinding: true, launchProvenance: true },
      })
      if (!execution) return { kind: 'not-found' as const }
      const binding = execution.runtimeBinding
      const currentStatus = binding?.runtimeStatus ?? 'pending'
      if (params.unacceptedCommandId) {
        // A daemon may have picked up the command since reconciliation read it.
        if (execution.status !== 'queued' || currentStatus !== 'pending')
          return { kind: 'unchanged' as const }
        const expired = await tx.daemonCommand.updateMany({
          where: {
            tenantId: params.tenantId,
            id: params.unacceptedCommandId,
            executionId: execution.id,
            status: { in: ['pending', 'expired'] },
            acknowledgedAt: null,
            expiresAt: { lte: params.updatedAt },
          },
          data: {
            status: 'expired',
            finishedAt: params.updatedAt,
            updatedAt: params.updatedAt,
          },
        })
        if (!expired.count) return { kind: 'unchanged' as const }
      }
      const requestedAttempt =
        params.metadata &&
        typeof params.metadata === 'object' &&
        !Array.isArray(params.metadata) &&
        typeof params.metadata.rexAttempt === 'number'
          ? params.metadata.rexAttempt
          : null
      if (
        requestedAttempt !== null &&
        requestedAttempt !== (binding?.attemptNumber ?? 1)
      ) {
        return { kind: 'late-exit' as const }
      }
      const canceled =
        currentStatus === 'cancelled' ||
        execution.status === 'canceled' ||
        execution.status === 'cancelled' ||
        execution.sessionOutcome === 'cancelled'
      const rexCancellation =
        params.provider === 'rex' &&
        params.runtimeStatus === 'exited' &&
        params.terminationReason === 'cancelled' &&
        !params.heartbeat
      const rexMaxRuntime =
        params.provider === 'rex' &&
        params.runtimeStatus === 'exited' &&
        params.terminationReason === 'max-runtime' &&
        !params.heartbeat
      const correctable =
        currentStatus === 'lost' ||
        currentStatus === 'startup_failed' ||
        currentStatus === 'interrupted' ||
        execution.status === 'interrupted'
      const terminal = {
        kind: 'terminal' as const,
        currentStatus: TERMINAL_PROCESS_STATUSES.has(currentStatus)
          ? currentStatus
          : execution.status,
      }
      if (params.runtimeStatus === 'exited' && !params.heartbeat) {
        if (rexCancellation && currentStatus === 'cancelled')
          return { kind: 'unchanged' as const }
        if (currentStatus === 'exited')
          return (params.exitCode ?? null) === (binding?.exitCode ?? null)
            ? { kind: 'unchanged' as const }
            : terminal
        // Older execution-end callers can record a real exit before the
        // process binding is updated. Do not replace a known terminal code.
        if (
          !canceled &&
          !correctable &&
          isTerminalExecutionStatus(execution.status) &&
          execution.finishedAt != null &&
          execution.exitCode != null
        )
          return params.exitCode === execution.exitCode
            ? { kind: 'unchanged' as const }
            : terminal

        // A Rex cancellation acknowledges a stop, including when the server
        // has already canceled the Execution. Other exits remain late facts.
        if ((canceled && !rexCancellation) || correctable) {
          // Use the protected, per-Execution journal entry to dedupe cancelled
          // executions too, whose runtime status must not be changed to exited.
          const eventId = `devt_late_exit_${execution.id}`
          const previous = await tx.deliveryEvent.findFirst({
            where: { tenantId: params.tenantId, id: eventId },
            select: { metadata: true },
          })
          if (previous) {
            const priorCode = (previous.metadata as Prisma.JsonObject | null)
              ?.exitCode
            return params.exitCode === priorCode
              ? { kind: 'unchanged' as const }
              : terminal
          }
          if (params.exitCode == null || params.exitedAt === undefined)
            return terminal

          const exitCode = params.exitCode
          const exitedAt = params.exitedAt
          const corrected =
            !canceled &&
            !execution.accepted &&
            !execution.sessionOutcome &&
            ['queued', 'running', 'interrupted', 'failed'].includes(
              execution.status
            ) &&
            !(await tx.executionReport.findFirst({
              where: {
                tenantId: params.tenantId,
                executionId: execution.id,
                status: 'final',
                kind: { not: 'recovery' },
              },
              select: { id: true },
            }))
          const nextExecutionStatus = corrected
            ? exitCode === 0
              ? 'completed'
              : 'failed'
            : execution.status
          const detail = {
            evidenceProvenance: 'process',
            message: corrected
              ? 'Execution corrected by late exit fact'
              : 'Late exit recorded without changing the execution verdict',
            previousStatus: execution.status,
            previousRuntimeStatus: currentStatus,
            previousFinishedAt:
              execution.finishedAt == null
                ? null
                : Number(execution.finishedAt),
            previousRuntimeUpdatedAt:
              binding?.runtimeUpdatedAt == null
                ? null
                : Number(binding.runtimeUpdatedAt),
            previousExitCode: execution.exitCode ?? null,
            previousRuntimeExitCode: binding?.exitCode ?? null,
            previousTerminationReason: execution.terminationReason ?? null,
            previousRuntimeTerminationReason:
              binding?.terminationReason ?? null,
            exitCode,
            exitedAt: Number(exitedAt),
            status: nextExecutionStatus,
          }
          if (binding) {
            await tx.executionRuntimeBinding.update({
              where: { executionId: execution.id },
              data: canceled
                ? { exitCode }
                : {
                    exitCode,
                    runtimeStatus: 'exited',
                    runtimeUpdatedAt: exitedAt,
                    terminationReason: null,
                  },
            })
          } else if (!canceled) {
            await tx.executionRuntimeBinding.create({
              data: {
                executionId: execution.id,
                tenantId: params.tenantId,
                provider: params.provider ?? 'local',
                authority: 'observed',
                runtimeStatus: 'exited',
                runtimeUpdatedAt: exitedAt,
                exitCode,
              },
            })
          }
          await tx.execution.update({
            where: { id: execution.id },
            data: {
              exitCode,
              ...(corrected
                ? {
                    status: nextExecutionStatus,
                    finishedAt: exitedAt,
                    terminationReason: null,
                  }
                : {}),
              updatedAt: params.updatedAt,
            },
          })
          if (corrected) {
            if (execution.status === 'queued' || execution.status === 'running')
              await expirePendingAccessRequests(
                tx,
                params.tenantId,
                [execution.id],
                params.updatedAt
              )
            // Only annotate a daemon-authored synthetic report; do not change
            // its result, finalization, or a worker's own report.
            const recovery = await tx.executionReport.findFirst({
              where: {
                tenantId: params.tenantId,
                executionId: execution.id,
                kind: 'recovery',
                title: { startsWith: 'Recovery report (synthetic):' },
                OR: [
                  { sourceRef: `daemon:recovery:${execution.id}` },
                  {
                    sourceRef: {
                      startsWith: `daemon:recovery:${execution.id}:quota:`,
                    },
                  },
                ],
              },
              orderBy: { sequence: 'desc' },
              select: { id: true, bodyMarkdown: true },
            })
            if (recovery) {
              const time = new Date(Number(exitedAt) * 1000).toISOString()
              await tx.executionReport.update({
                where: { id: recovery.id },
                data: {
                  bodyMarkdown: `${recovery.bodyMarkdown.trimEnd()}

## Late exit fact

The process exited with code ${exitCode} at ${time}. This is runtime evidence only; it does not verify the work.
`,
                  updatedAt: params.updatedAt,
                },
              })
            }
          }
          await tx.deliveryEvent.create({
            data: {
              ...deliveryEventData(
                params.tenantId,
                run.projectId,
                run.issueId,
                run.id,
                eventId,
                {
                  subjectType: 'execution',
                  subjectId: execution.id,
                  executionId: execution.id,
                  eventType: corrected
                    ? 'execution.corrected-by-late-exit-fact'
                    : 'execution.late-exit-recorded',
                  actorType: 'system',
                  occurredAt: params.updatedAt,
                }
              ),
              metadata: detail,
            },
          })
          return { kind: 'late-exit' as const }
        }
      }
      if (
        (canceled && !rexCancellation) ||
        correctable ||
        TERMINAL_PROCESS_STATUSES.has(currentStatus)
      ) {
        if (
          currentStatus === 'exited' &&
          params.runtimeStatus === undefined &&
          !params.heartbeat &&
          typeof params.metadata?.t3Stopped === 'boolean' &&
          binding
        ) {
          const existingMeta =
            binding.metadata &&
            typeof binding.metadata === 'object' &&
            !Array.isArray(binding.metadata)
              ? (binding.metadata as Record<string, Prisma.InputJsonValue>)
              : {}
          await tx.executionRuntimeBinding.update({
            where: { executionId: execution.id },
            data: {
              metadata: {
                ...existingMeta,
                t3Stopped: params.metadata.t3Stopped,
              },
            },
          })
          return { kind: 'updated' as const, runtimeStatus: currentStatus }
        }
        if (
          TERMINAL_PROCESS_STATUSES.has(currentStatus) &&
          params.runtimeStatus === currentStatus &&
          !params.heartbeat
        )
          return { kind: 'unchanged' as const }
        return terminal
      }
      const nextStatus = params.runtimeStatus ?? currentStatus
      if (
        params.runtimeStatus !== undefined &&
        params.runtimeStatus !== currentStatus &&
        !TERMINAL_PROCESS_STATUSES.has(params.runtimeStatus)
      ) {
        const fromRank = NON_TERMINAL_ORDER[currentStatus] ?? 0
        const toRank = NON_TERMINAL_ORDER[params.runtimeStatus] ?? -1
        if (toRank < fromRank)
          return { kind: 'invalid-transition' as const, currentStatus }
      }
      if (
        params.heartbeat &&
        execution.status === 'running' &&
        ['connected', 'running'].includes(currentStatus) &&
        binding?.heartbeatAt != null &&
        binding.heartbeatAt > params.updatedAt - 10n &&
        nextStatus === currentStatus &&
        Object.keys(params).every((key) =>
          [
            'tenantId',
            'runId',
            'executionId',
            'parentExecutionId',
            'updatedAt',
            'heartbeat',
            'runtimeStatus',
          ].includes(key)
        )
      ) {
        return { kind: 'updated' as const, runtimeStatus: currentStatus }
      }
      const selected = params.recordedLaunch
      if (selected) {
        if (binding?.authority === 'external')
          return { kind: 'launch-conflict' as const }
        const existing = execution.launchProvenance
        const { attribution } = selected
        const fields = {
          launchSource: selected.source,
          resolvedHarness: attribution.harnessKey ?? selected.harness,
          resolvedModel: attribution.canonicalModelKey ?? selected.model,
          resolvedEffort:
            attribution.reasoningCanonical ?? selected.effort ?? null,
          resolvedAccount: selected.account ?? null,
        }
        if (existing && existing.launchSource !== 'delegation') {
          if (
            Object.entries(fields).some(
              ([key, value]) => existing[key as keyof typeof fields] !== value
            )
          )
            return { kind: 'launch-conflict' as const }
        } else {
          await tx.executionLaunchProvenance.upsert({
            where: {
              tenantId_executionId: {
                tenantId: params.tenantId,
                executionId: execution.id,
              },
            },
            update: fields,
            create: {
              ...fields,
              tenantId: params.tenantId,
              executionId: execution.id,
              taskId: execution.taskId,
              briefId: execution.briefId,
            },
          })
          // Before its first running transition, the launch choice supersedes
          // the requested model. Do not rewrite a running worker's observed identity.
          if (execution.status === 'queued') {
            await tx.execution.update({
              where: { id: execution.id },
              data: { ...attribution, updatedAt: params.updatedAt },
            })
          }
        }
      }
      const existingMeta =
        binding?.metadata &&
        typeof binding.metadata === 'object' &&
        !Array.isArray(binding.metadata)
          ? (binding.metadata as Record<string, Prisma.InputJsonValue>)
          : {}
      const hasMetaPatch =
        params.metadata !== undefined ||
        params.signal !== undefined ||
        params.scopeViolations !== undefined
      const mergedMeta: Prisma.InputJsonObject | null = hasMetaPatch
        ? {
            ...existingMeta,
            ...(params.metadata ?? {}),
            ...(params.signal !== undefined ? { signal: params.signal } : {}),
            ...(params.scopeViolations !== undefined
              ? { scopeViolations: params.scopeViolations }
              : {}),
          }
        : ((binding?.metadata as Prisma.InputJsonObject | null) ?? null)
      const heartbeatAt = params.heartbeat
        ? params.updatedAt
        : (binding?.heartbeatAt ??
          (['starting', 'connected', 'running'].includes(nextStatus)
            ? params.updatedAt
            : null))
      const runtimeUpdatedAt =
        params.runtimeStatus !== undefined &&
        params.runtimeStatus !== currentStatus
          ? (params.exitedAt ?? params.updatedAt)
          : (binding?.runtimeUpdatedAt ?? params.updatedAt)
      const data = {
        runtimeStatus: nextStatus,
        runtimeUpdatedAt,
        heartbeatAt,
        ...(params.pid !== undefined ? { pid: params.pid } : {}),
        ...(params.pidStartTime !== undefined
          ? { pidStartTime: params.pidStartTime }
          : {}),
        ...(params.account !== undefined ? { account: params.account } : {}),
        ...(params.accountRef !== undefined
          ? { accountRef: params.accountRef }
          : {}),
        ...(selected
          ? {
              model: selected.model,
              harness: selected.harness,
              ...(selected.effort ? { reasoningEffort: selected.effort } : {}),
            }
          : params.model !== undefined
            ? { model: params.model }
            : {}),
        ...(params.machineId !== undefined
          ? { machineId: params.machineId }
          : {}),
        ...(params.provider !== undefined ? { provider: params.provider } : {}),
        ...(!selected && params.harness !== undefined
          ? { harness: params.harness }
          : {}),
        ...(params.threadRef !== undefined
          ? { threadRef: params.threadRef }
          : {}),
        ...(params.runRef !== undefined ? { runRef: params.runRef } : {}),
        ...(params.exitCode !== undefined ? { exitCode: params.exitCode } : {}),
        ...(params.terminationReason !== undefined
          ? { terminationReason: params.terminationReason }
          : {}),
        ...(hasMetaPatch ? { metadata: mergedMeta ?? Prisma.DbNull } : {}),
      }
      if (binding) {
        // A heartbeat moves its own clock. Everything else is written only
        // where it differs from what the binding holds.
        const changed = Object.fromEntries(
          Object.entries({
            ...data,
            ...(params.authority !== undefined &&
            binding.authority !== 'projects'
              ? { authority: params.authority }
              : {}),
          }).filter(
            ([column, value]) =>
              !isDeepStrictEqual(binding[column as keyof typeof binding], value)
          )
        ) as Prisma.ExecutionRuntimeBindingUncheckedUpdateInput
        if (Object.keys(changed).length > 0)
          await tx.executionRuntimeBinding.update({
            where: { executionId: execution.id },
            data: changed,
          })
      } else {
        await tx.executionRuntimeBinding.create({
          data: {
            executionId: execution.id,
            provider: params.provider ?? 'local',
            tenantId: params.tenantId,
            authority: params.authority ?? 'observed',
            ...data,
            metadata: mergedMeta ?? Prisma.DbNull,
          },
        })
      }
      const endedStatus =
        rexMaxRuntime &&
        (execution.status === 'queued' || execution.status === 'running')
          ? 'failed'
          : executionStatusForEndedRuntime(
              rexCancellation ? 'cancelled' : nextStatus,
              execution.status
            )
      if (endedStatus && nextStatus !== currentStatus) {
        // A launch that ended before or while running must leave the open set,
        // or it keeps counting against the delegation limit forever.
        // The reason goes on the Execution too, so wait, the board and the
        // session read it; the binding alone is not what they show.
        const endedReason = rexMaxRuntime
          ? 'max-runtime'
          : params.terminationReason
        await tx.execution.update({
          where: { id: execution.id },
          data: {
            status: endedStatus,
            ...(endedStatus === 'canceled'
              ? { sessionOutcome: 'cancelled' }
              : rexMaxRuntime
                ? { sessionOutcome: 'failed' }
                : {}),
            ...(endedReason != null ? { terminationReason: endedReason } : {}),
            ...(params.exitCode !== undefined
              ? { exitCode: params.exitCode }
              : {}),
            finishedAt: params.updatedAt,
            updatedAt: params.updatedAt,
          },
        })
        await tx.deliveryEvent.create({
          data: {
            ...deliveryEventData(
              params.tenantId,
              run.projectId,
              run.issueId,
              run.id,
              generateId('deliveryEvent'),
              {
                subjectType: 'execution',
                subjectId: execution.id,
                executionId: execution.id,
                eventType: EXECUTION_STATUS_EVENTS[endedStatus],
                actorType: 'system',
                occurredAt: params.updatedAt,
              }
            ),
            metadata: {
              runtimeStatus: nextStatus,
              ...(endedReason != null
                ? { terminationReason: endedReason }
                : {}),
            },
          },
        })
        await expirePendingAccessRequests(
          tx,
          params.tenantId,
          [execution.id],
          params.updatedAt
        )
        // A later session-end request sees the execution as already ended.
        // A launch that never started holds its Issue for no one.
        if (
          endedStatus === 'canceled' ||
          rexMaxRuntime ||
          nextStatus === 'startup_failed'
        )
          await releaseForExecutions(
            tx,
            params.tenantId,
            [execution.id],
            'ended',
            params.updatedAt
          )
        if (rexMaxRuntime)
          await tx.delegationToken.updateMany({
            where: {
              tenantId: params.tenantId,
              executionId: execution.id,
              revokedAt: null,
            },
            data: { revokedAt: params.updatedAt },
          })
      }
      // A launch that names no harness on the Execution; the daemon
      // reports it here so the live view never reads "Unknown harness".
      if (!selected && params.harness !== undefined && !execution.harnessKey) {
        await tx.execution.update({
          where: { id: execution.id },
          data: { harnessKey: params.harness, updatedAt: params.updatedAt },
        })
      }
      if (
        (nextStatus === 'connected' || nextStatus === 'running') &&
        execution.status === 'queued'
      ) {
        await tx.execution.update({
          where: { id: execution.id },
          data: {
            status: 'running',
            startedAt: execution.startedAt ?? params.updatedAt,
            updatedAt: params.updatedAt,
          },
        })
      }
      // A live runtime start, connected/running transition or heartbeat proves
      // the worker process has started: promote any queued/reserved request out
      // of the queue and renew its lease so it never stays queued or lapses
      // into recovering/MACHINE_OFFLINE.
      if (
        !TERMINAL_PROCESS_STATUSES.has(nextStatus) &&
        (params.heartbeat === true ||
          params.runtimeStatus === 'starting' ||
          params.runtimeStatus === 'connected' ||
          params.runtimeStatus === 'running')
      ) {
        const isStartingOnly =
          params.runtimeStatus === 'starting' && params.heartbeat !== true
        const leaseExpiresAt = params.updatedAt + BigInt(RUNNING_LEASE_SECONDS)
        const openItems = await tx.runDispatchItem.findMany({
          where: {
            tenantId: params.tenantId,
            taskId: execution.id,
            state: isStartingOnly
              ? { in: ['requested', 'queued', 'blocked', 'reserved'] }
              : { notIn: [...TERMINAL_STATES] },
          },
          select: { id: true },
        })
        if (openItems.length > 0) {
          const itemIds = openItems.map((item) => item.id)
          await tx.runDispatchItem.updateMany({
            where: { id: { in: itemIds } },
            data: {
              state: isStartingOnly ? 'starting' : 'running',
              reasonCode: null,
              reasonDetail: null,
              leaseExpiresAt,
              updatedAt: params.updatedAt,
            },
          })
          await tx.runDispatchAttempt.updateMany({
            where: {
              tenantId: params.tenantId,
              itemId: { in: itemIds },
              finishedAt: null,
            },
            data: {
              heartbeatAt: params.updatedAt,
              leaseExpiresAt,
              ...(params.pid != null ? { workerPid: params.pid } : {}),
            },
          })
        }
      }
      return { kind: 'updated' as const, runtimeStatus: nextStatus }
    }
  )
  return result ?? { kind: 'not-found' as const }
}

/** Reconcile remote launches whose daemon never accepted the latest command. */
export async function reconcileExpiredDelegateCommands(
  tenantId: string,
  timestamp: bigint
) {
  const commands = await prisma.$queryRaw<
    {
      id: string
      executionId: string
      runId: string
      machineLabel: string
      waited: bigint
    }[]
  >(Prisma.sql`
    SELECT c.id, e.id AS "executionId", e.run_id AS "runId",
      COALESCE(c.machine_label, c.machine_id) AS "machineLabel",
      c.expires_at - c.created_at AS waited
    FROM projects_daemon_commands c
    JOIN projects_executions e ON e.tenant_id = c.tenant_id AND e.id = c.execution_id
    LEFT JOIN projects_execution_runtime_bindings b ON b.tenant_id = e.tenant_id AND b.execution_id = e.id
    WHERE c.tenant_id = ${tenantId} AND c.kind = 'delegate_start'
      AND c.status IN ('pending', 'expired') AND c.acknowledged_at IS NULL
      AND c.expires_at <= ${timestamp} AND e.status = 'queued'
      AND e.finished_at IS NULL AND (b.runtime_status IS NULL OR b.runtime_status = 'pending')
      AND NOT EXISTS (
        SELECT 1 FROM projects_daemon_commands newer
        WHERE newer.tenant_id = c.tenant_id AND newer.execution_id = c.execution_id
          AND newer.kind = c.kind AND (newer.created_at, newer.id) > (c.created_at, c.id)
      )
    ORDER BY c.expires_at, c.id LIMIT 100
  `)
  const ended: string[] = []
  for (const command of commands) {
    const terminationReason = formatEndReason(
      'command-not-accepted',
      `${command.machineLabel} did not accept launch command ${command.id} within ${command.waited}s`
    )
    const result = await updateProcessRuntime({
      tenantId,
      runId: command.runId,
      executionId: command.executionId,
      runtimeStatus: 'startup_failed',
      unacceptedCommandId: command.id,
      terminationReason,
      updatedAt: timestamp,
    })
    if (result.kind === 'updated') ended.push(command.executionId)
  }
  return ended
}

/** The Execution status for a runtime that ended without a report, or null to leave it. */
export function executionStatusForEndedRuntime(
  runtimeStatus: string,
  executionStatus: string
): 'interrupted' | 'canceled' | 'failed' | null {
  if (executionStatus !== 'queued' && executionStatus !== 'running') return null
  if (runtimeStatus === 'cancelled') return 'canceled'
  if (runtimeStatus === 'lost') return 'interrupted'
  if (runtimeStatus === 'startup_failed')
    return executionStatus === 'queued' ? 'interrupted' : 'failed'
  return null
}

/** Apply external runtime observations while holding the Run lock shared by report writes. */
export async function updateExternalRuntime(params: {
  tenantId: string
  runId: string
  executionId: string
  parentExecutionId: string
  status: 'running' | 'completed' | 'failed' | 'canceled'
  exitCode: number | null
  terminationReason: string | null
  updatedAt: bigint
}): Promise<'updated' | 'ignored' | 'conflict' | 'not-found'> {
  const result = await withRunTransaction(
    params.tenantId,
    params.runId,
    async (tx) => {
      const execution = await tx.execution.findFirst({
        where: {
          id: params.executionId,
          tenantId: params.tenantId,
          runId: params.runId,
          parentExecutionId: params.parentExecutionId,
        },
        include: { runtimeBinding: true },
      })
      if (!execution || !execution.runtimeBinding) return 'not-found' as const
      const binding = execution.runtimeBinding
      if (binding.authority !== 'external') return 'conflict' as const
      if (isTerminalExecutionStatus(execution.status)) return 'ignored' as const
      const finalReport = await tx.executionReport.findFirst({
        where: {
          tenantId: params.tenantId,
          executionId: params.executionId,
          status: 'final',
        },
        select: { id: true },
      })
      if (finalReport) return 'ignored' as const
      if (['completed', 'failed', 'canceled'].includes(binding.runtimeStatus))
        return 'ignored' as const
      await tx.executionRuntimeBinding.update({
        where: { executionId: params.executionId },
        data: {
          runtimeStatus: params.status,
          runtimeUpdatedAt: params.updatedAt,
          exitCode: params.exitCode,
          terminationReason: params.terminationReason,
        },
      })
      return 'updated' as const
    }
  )
  return result ?? 'not-found'
}

export type DelegationTokenRow = {
  id: string
  tenantId: string
  executionId: string
  runId: string
  projectId: string
  briefId?: string | null
  phaseId?: string | null
  issueIds: unknown
  readIssueIds: unknown
  extraIssueGrants: unknown
  capabilities: unknown
  scopeRole: string
  tokenHash: string
  createdByExecutionId: string | null
  sourceRef: string | null
  expiresAt: bigint
  revokedAt: bigint | null
  createdAt: bigint
}

export function createAccessRequest(params: {
  id: string
  tenantId: string
  executionId: string
  parentExecutionId: string
  tokenId: string
  issueId: string
  capability: string
  access: string
  reason: string
  createdAt: bigint
}) {
  return prisma.delegationAccessRequest.create({ data: params })
}

export function retrieveAccessRequest(tenantId: string, id: string) {
  return prisma.delegationAccessRequest.findFirst({ where: { tenantId, id } })
}

export async function expirePendingAccessRequests(
  tx: Prisma.TransactionClient,
  tenantId: string,
  executionIds: readonly string[],
  timestamp: bigint
): Promise<number> {
  if (executionIds.length === 0) return 0
  const result = await tx.delegationAccessRequest.updateMany({
    where: {
      tenantId,
      executionId: { in: [...new Set(executionIds)] },
      status: 'pending',
    },
    data: {
      status: 'expired',
      decidedAt: timestamp,
    },
  })
  return result.count
}

export async function decideAccessRequest(params: {
  tenantId: string
  runId: string
  requestId: string
  parentExecutionId: string
  approve: boolean
  reason: string | null
  timestamp: bigint
}): Promise<'approved' | 'denied' | 'conflict' | 'not-found'> {
  const result = await withRunTransaction(
    params.tenantId,
    params.runId,
    async (tx) => {
      const request = await tx.delegationAccessRequest.findFirst({
        where: {
          id: params.requestId,
          tenantId: params.tenantId,
          parentExecutionId: params.parentExecutionId,
        },
      })
      if (!request) return 'not-found' as const
      if (request.status !== 'pending') return 'conflict' as const
      const execution = await tx.execution.findFirst({
        where: {
          id: request.executionId,
          tenantId: params.tenantId,
          runId: params.runId,
          parentExecutionId: params.parentExecutionId,
        },
      })
      const token = await tx.delegationToken.findFirst({
        where: {
          id: request.tokenId,
          tenantId: params.tenantId,
          executionId: request.executionId,
          revokedAt: null,
          expiresAt: { gt: params.timestamp },
        },
      })
      if (
        !execution ||
        !token ||
        execution.finishedAt !== null ||
        isTerminalExecutionStatus(execution.status)
      ) {
        await tx.delegationAccessRequest.update({
          where: { id: request.id },
          data: {
            status: 'expired',
            decidedAt: params.timestamp,
          },
        })
        return 'not-found' as const
      }
      if (params.approve) {
        if (request.access === 'read') {
          const readIssueIds = Array.isArray(token.readIssueIds)
            ? token.readIssueIds.filter(
                (id): id is string => typeof id === 'string'
              )
            : []
          await tx.delegationToken.update({
            where: { id: token.id },
            data: {
              readIssueIds: [...new Set([...readIssueIds, request.issueId])],
            },
          })
        } else if (request.access === 'write') {
          const grants = Array.isArray(token.extraIssueGrants)
            ? token.extraIssueGrants.filter(
                (entry): entry is { issueId: string; capability: string } =>
                  typeof entry === 'object' &&
                  entry !== null &&
                  !Array.isArray(entry) &&
                  typeof entry.issueId === 'string' &&
                  typeof entry.capability === 'string'
              )
            : []
          if (
            !grants.some(
              (entry) =>
                entry.issueId === request.issueId &&
                entry.capability === request.capability
            )
          )
            grants.push({
              issueId: request.issueId,
              capability: request.capability,
            })
          const readIssueIds = Array.isArray(token.readIssueIds)
            ? token.readIssueIds.filter(
                (id): id is string => typeof id === 'string'
              )
            : []
          await tx.delegationToken.update({
            where: { id: token.id },
            data: {
              extraIssueGrants: grants,
              readIssueIds: [...new Set([...readIssueIds, request.issueId])],
            },
          })
        } else if (request.access === 'capability') {
          const capabilities = Array.isArray(token.capabilities)
            ? token.capabilities.filter(
                (value): value is string => typeof value === 'string'
              )
            : ROLE_CAPABILITIES[
                token.scopeRole === 'orchestrator' ? 'orchestrator' : 'worker'
              ]
          await tx.delegationToken.update({
            where: { id: token.id },
            data: {
              capabilities: [...new Set([...capabilities, request.capability])],
            },
          })
        }
      }
      await tx.delegationAccessRequest.update({
        where: { id: request.id },
        data: {
          status: params.approve ? 'approved' : 'denied',
          decisionReason: params.reason,
          decidedAt: params.timestamp,
        },
      })
      return params.approve ? ('approved' as const) : ('denied' as const)
    }
  )
  return result ?? 'not-found'
}

export async function createDelegationToken(params: {
  id: string
  tenantId: string
  executionId: string
  runId: string
  projectId: string
  briefId?: string | null
  phaseId?: string | null
  issueIds: string[]
  /** Issues the worker may read but not change. */
  readIssueIds?: string[]
  capabilities: string[] | null
  scopeRole: 'worker' | 'orchestrator'
  tokenHash: string
  createdByExecutionId: string | null
  sourceRef: string | null
  expiresAt: bigint
  createdAt: bigint
}): Promise<DelegationTokenRow> {
  const { capabilities, ...rest } = params
  const row = await prisma.delegationToken.create({
    data: {
      ...rest,
      briefId: params.briefId ?? null,
      phaseId: params.phaseId ?? null,
      issueIds: params.issueIds,
      readIssueIds: params.readIssueIds ?? [],
      capabilities: capabilities ?? Prisma.DbNull,
    },
  })
  return row as DelegationTokenRow
}

/** The Issues linked to the plan phase a Brief belongs to, within one tenant. */
export async function listBriefPhaseIssueIds(
  tenantId: string,
  briefId: string
): Promise<string[]> {
  const brief = await prisma.brief.findFirst({
    where: { tenantId, id: briefId },
    select: { phaseId: true },
  })
  if (!brief?.phaseId) return []
  const links = await prisma.planPhaseIssue.findMany({
    where: { tenantId, phaseId: brief.phaseId },
    select: { issueId: true },
  })
  return links.map((link) => link.issueId)
}

/** A token with what decides whether it still holds, read in one statement. */
export async function retrieveDelegationGrant(
  tenantId: string,
  tokenHash: string
): Promise<{
  token: Pick<
    DelegationTokenRow,
    | 'id'
    | 'executionId'
    | 'runId'
    | 'projectId'
    | 'briefId'
    | 'phaseId'
    | 'issueIds'
    | 'readIssueIds'
    | 'extraIssueGrants'
    | 'capabilities'
    | 'scopeRole'
    | 'expiresAt'
    | 'revokedAt'
  >
  execution: Pick<
    ExecutionRow,
    'status' | 'parentExecutionId' | 'briefId' | 'role'
  > | null
  createdByUserId: string | null
} | null> {
  const [row] = await prisma.$queryRaw<
    {
      token: DelegationTokenRow
      expiresAt: bigint
      revokedAt: bigint | null
      executionStatus: string | null
      parentExecutionId: string | null
      executionBriefId: string | null
      executionRole: string | null
      createdByUserId: string | null
    }[]
  >(Prisma.sql`
    SELECT json_build_object(
        'id', t.id, 'executionId', t.execution_id, 'runId', t.run_id,
        'projectId', t.project_id, 'briefId', t.brief_id,
        'phaseId', t.phase_id, 'issueIds', t.issue_ids,
        'readIssueIds', t.read_issue_ids,
        'extraIssueGrants', t.extra_issue_grants,
        'capabilities', t.capabilities, 'scopeRole', t.scope_role
      ) AS token,
      t.expires_at AS "expiresAt", t.revoked_at AS "revokedAt",
      e.status AS "executionStatus",
      e.parent_execution_id AS "parentExecutionId",
      e.brief_id AS "executionBriefId",
      e.role AS "executionRole",
      r.created_by_user_id AS "createdByUserId"
    FROM projects_delegation_tokens t
    LEFT JOIN projects_executions e
      ON e.tenant_id = t.tenant_id AND e.id = t.execution_id
    LEFT JOIN projects_runs r
      ON r.tenant_id = t.tenant_id AND r.id = t.run_id
    WHERE t.tenant_id = ${tenantId} AND t.token_hash = ${tokenHash}
  `)
  if (!row) return null
  return {
    token: {
      ...row.token,
      expiresAt: row.expiresAt,
      revokedAt: row.revokedAt,
    },
    execution:
      row.executionStatus === null
        ? null
        : {
            status: row.executionStatus,
            parentExecutionId: row.parentExecutionId,
            briefId: row.executionBriefId,
            role: row.executionRole ?? '',
          },
    createdByUserId: row.createdByUserId,
  }
}

export async function retrieveDelegationTokenById(
  tenantId: string,
  id: string
): Promise<DelegationTokenRow | null> {
  return (await prisma.delegationToken.findFirst({
    where: { tenantId, id },
  })) as DelegationTokenRow | null
}

export async function retrieveDelegationTokenBySourceRef(
  tenantId: string,
  sourceRef: string
): Promise<DelegationTokenRow | null> {
  const row = await prisma.delegationToken.findFirst({
    where: { tenantId, sourceRef },
  })
  return row as DelegationTokenRow | null
}

export async function purgeExpiredDelegationTokens(
  tenantId: string,
  now: bigint
): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const expired = await tx.delegationToken.findMany({
      where: { tenantId, expiresAt: { lte: now } },
      select: { id: true },
    })
    if (expired.length === 0) return 0
    const tokenIds = expired.map((token) => token.id)
    await tx.delegationAccessRequest.updateMany({
      where: { tenantId, tokenId: { in: tokenIds }, status: 'pending' },
      data: { status: 'expired', decidedAt: now },
    })
    const result = await tx.delegationToken.deleteMany({
      where: { tenantId, id: { in: tokenIds } },
    })
    return result.count
  })
}

export async function releaseDelegationTokenSourceRef(
  tenantId: string,
  id: string
): Promise<void> {
  await prisma.delegationToken.updateMany({
    where: { id, tenantId },
    data: { sourceRef: null },
  })
}

export async function revokeDelegationToken(
  tenantId: string,
  id: string,
  revokedAt: bigint
): Promise<DelegationTokenRow | null> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.delegationToken.findFirst({
      where: { id, tenantId },
    })
    if (!existing) return null
    if (existing.revokedAt !== null) {
      await tx.delegationAccessRequest.updateMany({
        where: { tenantId, tokenId: id, status: 'pending' },
        data: { status: 'expired', decidedAt: existing.revokedAt },
      })
      return existing as DelegationTokenRow
    }
    const row = await tx.delegationToken.update({
      where: { id },
      data: { revokedAt },
    })
    await tx.delegationAccessRequest.updateMany({
      where: { tenantId, tokenId: id, status: 'pending' },
      data: { status: 'expired', decidedAt: revokedAt },
    })
    return row as DelegationTokenRow
  })
}

export async function refreshDelegationToken(
  tenantId: string,
  id: string,
  parentExecutionId: string | undefined,
  now: bigint,
  expiresAt: bigint
) {
  const rows = await prisma.delegationToken.updateManyAndReturn({
    where: {
      id,
      tenantId,
      createdByExecutionId: parentExecutionId ?? null,
      revokedAt: null,
      expiresAt: { gt: now },
      execution: {
        tenantId,
        status: { in: ['queued', 'running'] },
        // A worker moved to the top level keeps the token its launcher made.
        ...(parentExecutionId
          ? {
              OR: [
                { parentExecutionId },
                { launchedByExecutionId: parentExecutionId },
              ],
            }
          : { parentExecutionId: null }),
      },
    },
    data: { expiresAt },
  })
  return rows[0] ?? null
}

export async function listLiveDelegationTokensByExecution(
  tenantId: string,
  executionId: string,
  now: bigint
): Promise<DelegationTokenRow[]> {
  const rows = await prisma.delegationToken.findMany({
    where: { tenantId, executionId, revokedAt: null, expiresAt: { gt: now } },
    orderBy: { createdAt: 'desc' },
  })
  return rows as DelegationTokenRow[]
}

export async function retrieveExecutionBySourceRef(
  tenantId: string,
  sourceRef: string
): Promise<ExecutionRow | null> {
  const row = await prisma.execution.findFirst({
    where: { tenantId, sourceRef },
  })
  return row as ExecutionRow | null
}

export class TaskAlreadyDelegatedError extends Error {
  override name = 'TaskAlreadyDelegatedError'
}

export async function createExecution(
  params: {
    taskId?: string | null
    exclusiveTask?: boolean
    reuseNativeBriefAttempt?: true
    id: string
    tenantId: string
    runId: string
    assignedIssueId?: string | null
    stepId: string | null
    briefId: string | null
    briefSnapshot?: Prisma.InputJsonValue | null
    parentExecutionId: string | null
    delegationDepth: number
    sourceRef: string | null
    sessionTitle?: string | null
    sessionStage?: string | null
    lastServerActivityAt?: bigint | null
    nativeRef?: string | null
    continuationOfExecutionId?: string | null
    continuationNote?: string | null
    harnessSessionId: string | null
    role: string
    modelProviderKey?: string | null
    gatewayProviderKey?: string | null
    harnessKey: string | null
    harnessVersion: string | null
    routeKey: string | null
    modelKey: string | null
    rawModelIdentifier: string | null
    reasoningEffort: string | null
    rawReasoningEffort: string | null
    reasoningCanonical?: string | null
    canonicalModelKey?: string | null
    modelFamily?: string | null
    modelDeveloperOrgKey?: string | null
    harnessOrgKey?: string | null
    controllerHarnessKey?: string | null
    runtimeConfiguration?: Prisma.InputJsonValue
    /** Where each identity field came from, for Executions created outside a live session. */
    identitySources?: Prisma.InputJsonValue
    status: string
    startedAt: bigint | null
    finishedAt?: bigint | null
    reportResult?: string | null
    reportSummary?: string | null
    createdAt: bigint
    updatedAt: bigint
    launchProvenance?: {
      launchSource: string
      requestedHarness: string | null
      resolvedHarness: string | null
      requestedModel: string | null
      resolvedModel: string | null
      requestedEffort: string | null
      resolvedEffort: string | null
      requestedAccess: string | null
      resolvedAccess: string | null
    }
    placeBrief?: {
      briefId: string
      updatedAt: bigint
      requireOpen?: boolean
      requireBriefRun?: boolean
      excludeExecutionId?: string | null
      briefStatusUpdate?: {
        status: string
        issuedAt: bigint
      }
      supersedeRoot?: {
        id: string
        summary: string
        terminationReason: string
        timestamp: bigint
      }
    }
    event?: {
      id: string
      eventType: string
      actorType: string
      actorUserId?: string | null
      actorExecutionId?: string | null
      metadata?: Prisma.InputJsonObject | null
      occurredAt: bigint
    } | null
    /** Runs in the creating transaction once the Execution exists; a throw rolls it back (Issue claims). */
    afterCreate?: (tx: Prisma.TransactionClient) => Promise<void>
  },
  transaction?: Prisma.TransactionClient
): Promise<ExecutionRow | null> {
  return withRunTransaction(
    params.tenantId,
    params.runId,
    async (tx, run) => {
      if (isTerminalRunStatus(run.status)) return null
      const {
        event,
        launchProvenance,
        exclusiveTask,
        reuseNativeBriefAttempt,
        briefSnapshot,
        placeBrief,
        afterCreate,
        ...rest
      } = params
      const data = {
        ...rest,
        briefSnapshot: briefSnapshot ?? Prisma.DbNull,
      }
      if (
        data.taskId &&
        !(await resolveWorkerTask(
          data.tenantId,
          data.runId,
          data.parentExecutionId,
          data.taskId,
          tx
        ))
      )
        return null
      if (
        exclusiveTask &&
        data.taskId &&
        (await tx.execution.findFirst({
          where: {
            tenantId: data.tenantId,
            runId: data.runId,
            taskId: data.taskId,
            status: { in: ['queued', 'running'] },
          },
          select: { id: true },
        }))
      )
        throw new TaskAlreadyDelegatedError()
      // A live hook and the launcher can both reach the Brief attempt path.
      // Check after taking the Run lock so matching starts cannot race.
      if (reuseNativeBriefAttempt && data.nativeRef && data.briefId) {
        const existing = await tx.execution.findFirst({
          where: {
            tenantId: data.tenantId,
            runId: data.runId,
            briefId: data.briefId,
            nativeRef: data.nativeRef,
            parentExecutionId: data.parentExecutionId,
            finishedAt: null,
            sessionOutcome: null,
            status: { in: ['queued', 'running'] },
          },
        })
        if (existing) return existing
      }
      if (placeBrief) {
        await placeBriefTreeInRunTx(tx, {
          tenantId: data.tenantId,
          briefId: placeBrief.briefId,
          targetRunId: data.runId,
          updatedAt: placeBrief.updatedAt,
          excludeExecutionId: placeBrief.excludeExecutionId,
          requireOpen: placeBrief.requireOpen,
          requireBriefRun: placeBrief.requireBriefRun,
          briefStatusUpdate: placeBrief.briefStatusUpdate,
        })
        if (placeBrief.supersedeRoot) {
          await tx.execution.update({
            where: { id: placeBrief.supersedeRoot.id },
            data: {
              nativeRef: null,
              status: 'canceled',
              sessionOutcome: 'cancelled',
              finishedAt: placeBrief.supersedeRoot.timestamp,
              reportSummary: placeBrief.supersedeRoot.summary,
              terminationReason: placeBrief.supersedeRoot.terminationReason,
              updatedAt: placeBrief.supersedeRoot.timestamp,
            },
          })
          await expirePendingAccessRequests(
            tx,
            data.tenantId,
            [placeBrief.supersedeRoot.id],
            placeBrief.supersedeRoot.timestamp
          )
        }
      }
      const row = await tx.execution.create({
        data: {
          ...data,
          briefRevisionId: await currentBriefRevisionId(
            tx,
            data.tenantId,
            data.briefId
          ),
        },
      })
      if (launchProvenance) {
        await tx.executionLaunchProvenance.create({
          data: {
            ...launchProvenance,
            tenantId: data.tenantId,
            executionId: row.id,
            taskId: data.taskId ?? null,
            briefId: data.briefId,
          },
        })
      }
      await afterCreate?.(tx)
      if (event) {
        const { id, ...draft } = event
        await tx.deliveryEvent.create({
          data: {
            ...deliveryEventData(
              params.tenantId,
              run.projectId,
              run.issueId,
              params.runId,
              id,
              {
                ...draft,
                subjectType: 'execution',
                subjectId: row.id,
                stepId: data.stepId,
                briefId: data.briefId,
                executionId: row.id,
              }
            ),
            metadata: draft.metadata ?? undefined,
          },
        })
      }
      return row
    },
    transaction
  )
}

export async function findExternalExecutionReport(
  tenantId: string,
  executionId: string,
  sourceRef: string | null
) {
  return prisma.executionReport.findFirst({
    where: { tenantId, executionId, sourceRef, artifactType: 'external-work' },
    select: { bodyMarkdown: true },
  })
}

export async function attachChildExecutionToBrief(params: {
  tenantId: string
  id: string
  briefId: string
  runId: string
  assignedIssueId: string
  stepId: string | null
  continuationOfExecutionId: string | null
  continuationNote: string | null
  sessionTitle: string | null
  nativeRef?: string | null
  harnessKey?: string | null
  harnessVersion?: string | null
  rawModelIdentifier?: string | null
  rawReasoningEffort?: string | null
  role?: string
  requireBriefRun?: boolean
  briefStatusUpdate?: {
    status: string
    issuedAt: bigint
  }
  updatedAt: bigint
  /** Runs in the attaching transaction; a throw rolls the attach back (Issue claims). */
  afterAttach?: (tx: Prisma.TransactionClient) => Promise<void>
}): Promise<ExecutionRow | null> {
  const {
    tenantId,
    id,
    briefStatusUpdate,
    requireBriefRun,
    afterAttach,
    ...data
  } = params
  return withRunTransaction(tenantId, params.runId, async (tx, run) => {
    if (isTerminalRunStatus(run.status)) return null
    // Lock the child Execution row first so racing joins or a concurrent
    // finish cannot double-attach or move a Brief on behalf of a terminal child (S3).
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM projects_executions WHERE tenant_id = ${tenantId} AND id = ${id} FOR UPDATE`
    )
    const currentExec = await tx.execution.findFirst({
      where: { tenantId, id },
      include: { briefRevision: { select: { revision: true } } },
    })
    if (!currentExec) return null
    if (currentExec.briefId === params.briefId) {
      return currentExec as ExecutionRow
    }
    if (currentExec.briefId !== null) {
      const targetBrief = await tx.brief.findFirst({
        where: { tenantId, id: params.briefId },
        select: { key: true },
      })
      throw new BriefAttemptConflictError(
        id,
        currentExec.briefId,
        targetBrief?.key ?? params.briefId
      )
    }
    if (
      currentExec.finishedAt !== null ||
      isTerminalExecutionStatus(currentExec.status)
    ) {
      throw new ExecutionTerminalError(id)
    }
    await placeBriefTreeInRunTx(tx, {
      tenantId,
      briefId: params.briefId,
      targetRunId: params.runId,
      updatedAt: params.updatedAt,
      excludeExecutionId: id,
      requireOpen: true,
      requireBriefRun,
      briefStatusUpdate,
    })
    const briefRevisionId = await currentBriefRevisionId(
      tx,
      tenantId,
      params.briefId
    )
    const row = await tx.execution.update({
      where: { id },
      data: {
        ...data,
        briefRevisionId,
        ...(params.nativeRef !== undefined
          ? { nativeRef: params.nativeRef }
          : {}),
        ...(params.harnessKey !== undefined
          ? { harnessKey: params.harnessKey }
          : {}),
        ...(params.harnessVersion !== undefined
          ? { harnessVersion: params.harnessVersion }
          : {}),
        ...(params.rawModelIdentifier !== undefined
          ? { rawModelIdentifier: params.rawModelIdentifier }
          : {}),
        ...(params.rawReasoningEffort !== undefined
          ? { rawReasoningEffort: params.rawReasoningEffort }
          : {}),
        ...(params.role !== undefined ? { role: params.role } : {}),
      },
      include: { briefRevision: { select: { revision: true } } },
    })
    await afterAttach?.(tx)
    return row as ExecutionRow
  })
}

export async function supersedeRootExecutionForAttempt(params: {
  id: string
  summary: string
  terminationReason: string
  timestamp: bigint
}): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const updated = await tx.execution.update({
      where: { id: params.id },
      data: {
        nativeRef: null,
        status: 'canceled',
        sessionOutcome: 'cancelled',
        finishedAt: params.timestamp,
        reportSummary: params.summary,
        terminationReason: params.terminationReason,
        updatedAt: params.timestamp,
      },
      select: { tenantId: true },
    })
    await expirePendingAccessRequests(
      tx,
      updated.tenantId,
      [params.id],
      params.timestamp
    )
  })
}

export async function updateExecutionSnapshot(
  tenantId: string,
  id: string,
  briefSnapshot: Prisma.InputJsonValue | null
): Promise<ExecutionRow> {
  const row = await prisma.execution.update({
    where: { id, tenantId },
    data: { briefSnapshot: briefSnapshot ?? Prisma.DbNull },
  })
  return row as ExecutionRow
}

export type ExecutionUpdate = {
  modelProviderKey?: string | null
  gatewayProviderKey?: string | null
  harnessKey?: string | null
  modelKey?: string | null
  reasoningEffort?: string | null
  status?: string
  sessionOutcome?: string | null
  harnessSessionId?: string | null
  harnessVersion?: string | null
  controllerHarnessKey?: string | null
  routeKey?: string | null
  rawModelIdentifier?: string | null
  rawReasoningEffort?: string | null
  reasoningCanonical?: string | null
  canonicalModelKey?: string | null
  modelFamily?: string | null
  modelDeveloperOrgKey?: string | null
  harnessOrgKey?: string | null
  runtimeConfiguration?: Prisma.InputJsonValue
  startedAt?: bigint | null
  finishedAt?: bigint | null
  exitCode?: number | null
  terminationReason?: string | null
  reportMarkdown?: string | null
  reportSummary?: string | null
  reportResult?: string | null
  updatedAt: bigint
}

/** Record a new attempt on the existing Execution, fencing the old runtime. */
export async function restartExecutionRuntime(params: {
  tenantId: string
  runId: string
  executionId: string
  reason: string
  updatedAt: bigint
}): Promise<
  | {
      kind: 'restarted'
      attemptNumber: number
      previousRuntimeBindingId: string
    }
  | { kind: 'not-found' }
  | { kind: 'running'; currentStatus: string }
  | { kind: 'successful'; executionStatus: string }
> {
  const result = await withRunTransaction(
    params.tenantId,
    params.runId,
    async (tx) => {
      const execution = await tx.execution.findFirst({
        where: {
          id: params.executionId,
          tenantId: params.tenantId,
          runId: params.runId,
        },
        include: { runtimeBinding: true },
      })
      if (!execution) return { kind: 'not-found' as const }
      const binding = execution.runtimeBinding
      if (
        ['pending', 'starting', 'connected', 'running'].includes(
          binding?.runtimeStatus ?? 'pending'
        ) ||
        execution.status === 'running'
      ) {
        return {
          kind: 'running' as const,
          currentStatus: binding?.runtimeStatus ?? execution.status,
        }
      }
      if (
        execution.status === 'completed' ||
        execution.accepted ||
        execution.sessionOutcome === 'completed' ||
        execution.sessionOutcome === 'handed_off'
      ) {
        return {
          kind: 'successful' as const,
          executionStatus: execution.status,
        }
      }
      const attemptNumber = (binding?.attemptNumber ?? 1) + 1
      const previousRuntimeBindingId = binding
        ? `${execution.id}:${binding.attemptNumber ?? 1}`
        : execution.id
      if (binding) {
        await tx.executionRuntimeBinding.update({
          where: {
            tenantId_executionId: {
              tenantId: params.tenantId,
              executionId: execution.id,
            },
          },
          data: {
            attemptNumber,
            previousRuntimeBindingId,
            restartReason: params.reason,
            runtimeStatus: 'pending',
            runtimeUpdatedAt: params.updatedAt,
            exitCode: null,
            terminationReason: null,
            pid: null,
            pidStartTime: null,
            heartbeatAt: null,
          },
        })
      } else {
        await tx.executionRuntimeBinding.create({
          data: {
            tenantId: params.tenantId,
            executionId: execution.id,
            provider: 'rex',
            authority: 'projects',
            attemptNumber,
            previousRuntimeBindingId,
            restartReason: params.reason,
            runtimeStatus: 'pending',
            runtimeUpdatedAt: params.updatedAt,
          },
        })
      }
      const nextStatus = execution.status === 'queued' ? 'queued' : 'running'
      const updated = await tx.execution.updateManyAndReturn({
        where: {
          tenantId: params.tenantId,
          id: execution.id,
          status: execution.status,
          ...(execution.finishedAt !== null
            ? { finishedAt: execution.finishedAt }
            : {}),
        },
        data: {
          status: nextStatus,
          sessionOutcome: null,
          startedAt: execution.startedAt ?? params.updatedAt,
          finishedAt: null,
          exitCode: null,
          terminationReason: null,
          updatedAt: params.updatedAt,
        },
      })
      if (updated.length === 0)
        return {
          kind: 'running' as const,
          currentStatus: binding?.runtimeStatus ?? execution.status,
        }
      return {
        kind: 'restarted' as const,
        attemptNumber,
        previousRuntimeBindingId,
      }
    }
  )
  return result ?? { kind: 'not-found' }
}

export async function upsertExecutionUsage(
  params: {
    id: string
    tenantId: string
    executionId: string
    inputTokens: number
    cachedInputTokens: number
    outputTokens: number
    reasoningTokens: number
    cacheWrites: number
    cacheReads: number
    requestCount: number
    durationMs?: number
    reportedCost: Prisma.Decimal | null
    reportedCurrency?: string | null
    calculatedCost: Prisma.Decimal | null
    calculatedCurrency: string | null
    pricingId: string | null
    metadata: Prisma.InputJsonValue
    createdAt: bigint
    updatedAt: bigint
  },
  db: Prisma.TransactionClient | typeof prisma = prisma
): Promise<void> {
  const shared = {
    inputTokens: params.inputTokens,
    cachedInputTokens: params.cachedInputTokens,
    outputTokens: params.outputTokens,
    reasoningTokens: params.reasoningTokens,
    cacheWrites: params.cacheWrites,
    cacheReads: params.cacheReads,
    requestCount: params.requestCount,
    durationMs: params.durationMs,
    reportedCost: params.reportedCost,
    reportedCurrency: params.reportedCurrency,
    calculatedCost: params.calculatedCost,
    calculatedCurrency: params.calculatedCurrency,
    pricingId: params.pricingId,
    metadata: params.metadata,
    updatedAt: params.updatedAt,
  }
  await db.executionUsage.upsert({
    where: {
      tenantId_executionId: {
        tenantId: params.tenantId,
        executionId: params.executionId,
      },
    },
    create: {
      ...shared,
      id: params.id,
      tenantId: params.tenantId,
      executionId: params.executionId,
      reportedCurrency: params.reportedCurrency ?? null,
      durationMs: params.durationMs ?? null,
      createdAt: params.createdAt,
    },
    update: shared,
  })
}

export type UsageExecutionScopeFilter = {
  projectId?: string
  projectIds?: string[]
  runId?: string
  issueId?: string
  goalId?: string
}

/**
 * Resolves all execution IDs matching a usage scope filter plus every
 * delegated descendant via `parent_execution_id` (even across runs) in one
 * recursive CTE query.
 */
export async function findExecutionIdsWithDescendants(
  tenantId: string,
  filter: UsageExecutionScopeFilter,
  db: Prisma.TransactionClient | typeof prisma = prisma
): Promise<string[]> {
  if (filter.projectIds !== undefined && filter.projectIds.length === 0) {
    return []
  }
  if (
    filter.projectId &&
    filter.projectIds !== undefined &&
    !filter.projectIds.includes(filter.projectId)
  ) {
    return []
  }

  const conditions: Prisma.Sql[] = [Prisma.sql`e.tenant_id = ${tenantId}`]
  if (filter.projectId) {
    conditions.push(Prisma.sql`r.project_id = ${filter.projectId}`)
  } else if (filter.projectIds !== undefined) {
    conditions.push(
      Prisma.sql`r.project_id = ANY(${filter.projectIds}::text[])`
    )
  }
  if (filter.runId) {
    conditions.push(Prisma.sql`e.run_id = ${filter.runId}`)
  }
  if (filter.issueId) {
    conditions.push(
      Prisma.sql`(e.assigned_issue_id = ${filter.issueId} OR r.issue_id = ${filter.issueId})`
    )
  }
  if (filter.goalId) {
    conditions.push(
      Prisma.sql`(ri.goal_id = ${filter.goalId} OR ai.goal_id = ${filter.goalId})`
    )
  }

  const whereClause = Prisma.join(conditions, ' AND ')
  const rows = await db.$queryRaw<{ id: string }[]>(Prisma.sql`
    WITH RECURSIVE seed AS (
      SELECT e.id
      FROM projects_executions e
      INNER JOIN projects_runs r
        ON r.tenant_id = e.tenant_id AND r.id = e.run_id
      LEFT JOIN projects_issues ri
        ON ri.tenant_id = r.tenant_id AND ri.id = r.issue_id
      LEFT JOIN projects_issues ai
        ON ai.tenant_id = e.tenant_id AND ai.id = e.assigned_issue_id
      WHERE ${whereClause}
    ),
    tree AS (
      SELECT id, ARRAY[id] AS path
      FROM seed
      UNION ALL
      SELECT child.id, t.path || child.id
      FROM projects_executions child
      INNER JOIN tree t
        ON child.parent_execution_id = t.id
      WHERE child.tenant_id = ${tenantId}
        AND NOT (child.id = ANY(t.path))
    )
    SELECT DISTINCT id FROM tree
  `)
  return rows.map((row) => row.id)
}

type ExecutionMutationEvent = {
  id: string
  eventType: string
  actorType: string
  actorUserId?: string | null
  actorExecutionId?: string | null
  metadata?: Prisma.InputJsonObject | null
  occurredAt: bigint
}

export async function updateExecutionIfStatus(
  tenantId: string,
  id: string,
  expectedStatus: string,
  params: ExecutionUpdate,
  event?: ExecutionMutationEvent | ExecutionMutationEvent[] | null,
  expectedUpdatedAt?: bigint | null
): Promise<ExecutionRow | null> {
  const execution = await prisma.execution.findFirst({
    where: { tenantId, id },
    select: { runId: true, stepId: true, briefId: true },
  })
  if (!execution) return null
  return withRunTransaction(tenantId, execution.runId, async (tx, run) => {
    const terminalRun = isTerminalRunStatus(run.status)
    if (!terminalRun && params.status === 'running') {
      const candidate = await tx.execution.findFirst({
        where: { tenantId, id },
      })
      if (candidate?.parentExecutionId === null) {
        const predecessors = await tx.execution.findMany({
          where: {
            tenantId,
            runId: run.id,
            parentExecutionId: null,
            id: { not: id },
            status: { in: ['queued', 'running'] },
          },
          include: { harnessSession: true },
        })
        for (const predecessor of predecessors) {
          const observedAt = Number(predecessor.lastServerActivityAt ?? 0)
          if (
            !(
              candidate.harnessSessionId !== null &&
              candidate.harnessSessionId === predecessor.harnessSessionId &&
              hasBoundExecutionIdentityChange(predecessor, candidate)
            ) &&
            Number(params.updatedAt) -
              Math.max(
                observedAt,
                Number(predecessor.startedAt ?? predecessor.createdAt)
              ) <=
              90
          )
            return null
        }
        for (const predecessor of predecessors) {
          await tx.execution.update({
            where: { id: predecessor.id, tenantId },
            data: {
              status: 'interrupted',
              finishedAt: params.updatedAt,
              updatedAt: params.updatedAt,
              terminationReason: `Taken over by Execution ${id}; previous outcome was not recorded.`,
            },
          })
          await expirePendingAccessRequests(
            tx,
            tenantId,
            [predecessor.id],
            params.updatedAt
          )
          const takeoverEvent = deliveryEventData(
            tenantId,
            run.projectId,
            run.issueId,
            run.id,
            `devt_takeover_${id}_${predecessor.id}`,
            {
              subjectType: 'execution',
              subjectId: predecessor.id,
              eventType: 'execution.interrupted',
              actorType: 'execution',
              actorExecutionId: id,
              occurredAt: params.updatedAt,
            }
          )
          await tx.deliveryEvent.create({
            data: { ...takeoverEvent, metadata: Prisma.DbNull },
          })
        }
      }
    }
    const finalizerCompletion =
      expectedStatus === 'running' &&
      params.status === 'completed' &&
      Object.keys(params).every((key) =>
        ['status', 'finishedAt', 'updatedAt'].includes(key)
      )
    if (terminalRun && !finalizerCompletion) return null
    const rows = await tx.execution.updateManyAndReturn({
      where: {
        tenantId,
        id,
        status: expectedStatus,
        ...(terminalRun ? { parentExecutionId: null } : {}),
        ...(params.startedAt !== undefined ? { startedAt: null } : {}),
        ...(params.finishedAt !== undefined ? { finishedAt: null } : {}),
        ...(expectedUpdatedAt != null ? { updatedAt: expectedUpdatedAt } : {}),
      },
      data: params,
    })
    const row = rows[0] ?? null
    if (!row) return null
    if (params.status && isTerminalExecutionStatus(params.status)) {
      const status = params.status === 'completed' ? 'completed' : 'skipped'
      const taskData = {
        status,
        ...(status === 'completed' ? { completedAt: params.updatedAt } : {}),
        updatedAt: params.updatedAt,
      }
      await tx.runTask.updateMany({
        where: {
          tenantId,
          assignedExecutionId: id,
          status: { in: ['pending', 'in-progress', 'in_progress'] },
        },
        data: { ...taskData, revision: { increment: 1 } },
      })
      await tx.runTaskAttempt.updateMany({
        where: {
          tenantId,
          runId: execution.runId,
          executionId: id,
          status: { in: ['pending', 'in-progress', 'in_progress'] },
        },
        data: taskData,
      })
      await expirePendingAccessRequests(tx, tenantId, [id], params.updatedAt)
    }
    const events = event ? (Array.isArray(event) ? event : [event]) : []
    for (const change of events) {
      const { id: eventId, ...draft } = change
      await tx.deliveryEvent.create({
        data: {
          ...deliveryEventData(
            tenantId,
            run.projectId,
            run.issueId,
            execution.runId,
            eventId,
            {
              ...draft,
              subjectType: 'execution',
              subjectId: row.id,
              stepId: execution.stepId,
              briefId: execution.briefId,
              executionId: row.id,
            }
          ),
          metadata: draft.metadata ?? undefined,
        },
      })
    }
    return row
  })
}

/** Independent server activity: never updates lease, Tasks or meaningful-work timestamps. */
export async function recordExecutionServerActivity(
  tenantId: string,
  executionId: string,
  timestamp: bigint
): Promise<void> {
  await prisma.$executeRaw(Prisma.sql`
    UPDATE projects_executions AS e
    SET last_server_activity_at = GREATEST(COALESCE(e.last_server_activity_at, 0), ${timestamp})
    FROM projects_runs AS r
    WHERE e.tenant_id = ${tenantId} AND e.id = ${executionId}
      AND e.status = 'running' AND r.id = e.run_id AND r.tenant_id = e.tenant_id
      AND r.status NOT IN ('completed', 'failed', 'canceled')
  `)
}

export async function touchExecutionActivity(
  tenantId: string,
  executionId: string,
  timestamp: bigint
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const execution = await tx.execution.findFirst({
      where: { tenantId, id: executionId },
      select: {
        harnessSessionId: true,
        status: true,
        run: { select: { status: true } },
      },
    })
    if (
      !execution ||
      execution.status !== 'running' ||
      isTerminalRunStatus(execution.run.status)
    )
      return
    await tx.$executeRaw(Prisma.sql`
      UPDATE projects_executions
      SET updated_at = GREATEST(updated_at, ${timestamp})
      WHERE tenant_id = ${tenantId} AND id = ${executionId} AND status = 'running'
    `)
    if (execution.harnessSessionId)
      await tx.$executeRaw(Prisma.sql`
        UPDATE projects_harness_sessions
        SET last_seen_at = GREATEST(last_seen_at, ${timestamp}),
            updated_at = GREATEST(updated_at, ${timestamp})
        WHERE tenant_id = ${tenantId}
          AND id = ${execution.harnessSessionId}
          AND status = 'active'
      `)
  })
}

export function withExecutionAcceptanceWrite<T>(
  tenantId: string,
  runId: string,
  executionId: string,
  operation: (store: {
    run: RunRow
    execution: ExecutionRow
    recordEvent(event: {
      id: string
      eventType: string
      actorType: string
      actorUserId?: string | null
      actorExecutionId?: string | null
      metadata?: Prisma.InputJsonObject | null
      occurredAt: bigint
    }): Promise<void>
    actor(id: string): Promise<ExecutionRow | null>
    accept(data: {
      acceptedAt: bigint
      acceptedByUserId: string | null
      acceptedByExecutionId: string | null
      updatedAt: bigint
    }): Promise<ExecutionRow>
  }) => Promise<T>
) {
  return withRunTransaction(tenantId, runId, async (tx, run) => {
    const execution = await tx.execution.findFirst({
      where: { tenantId, runId, id: executionId },
    })
    if (!execution) return null
    return operation({
      run,
      execution,
      recordEvent: async (event) => {
        const { id: eventId, ...draft } = event
        await tx.deliveryEvent.create({
          data: {
            ...deliveryEventData(
              tenantId,
              run.projectId,
              run.issueId,
              runId,
              eventId,
              {
                ...draft,
                subjectType: 'execution',
                subjectId: execution.id,
                stepId: execution.stepId,
                briefId: execution.briefId,
                executionId: execution.id,
              }
            ),
            metadata: draft.metadata ?? undefined,
          },
        })
      },
      actor: (id) => tx.execution.findFirst({ where: { tenantId, runId, id } }),
      accept: async (data) => {
        const row = await tx.execution.update({
          where: { tenantId, id: executionId, runId },
          data: { ...data, accepted: true },
        })
        if (execution.briefId)
          await tx.brief.updateMany({
            where: {
              tenantId,
              runId,
              id: execution.briefId,
              status: { not: 'completed' },
            },
            data: {
              status: 'completed',
              closedAt: data.acceptedAt,
              updatedAt: data.updatedAt,
            },
          })
        return row
      },
    })
  })
}

export async function listChecksByRun(
  tenantId: string,
  runId: string
): Promise<VerificationRow[]> {
  const rows = await prisma.verification.findMany({
    where: { tenantId, runId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows as VerificationRow[]
}

export async function retrieveCheck(
  tenantId: string,
  id: string
): Promise<VerificationRow | null> {
  const row = await prisma.verification.findFirst({
    where: { id, tenantId },
  })
  return row as VerificationRow | null
}

/** The statement or example a verification proves, when it belongs to the project. */
export async function retrieveKnowledgeSubject(
  tenantId: string,
  projectId: string,
  type: 'statement' | 'example',
  id: string
): Promise<{ id: string } | null> {
  const where = { id, tenantId, projectId }
  return type === 'statement'
    ? prisma.softwareStatement.findFirst({ where, select: { id: true } })
    : prisma.softwareExample.findFirst({ where, select: { id: true } })
}

export async function createCheck(params: {
  id: string
  tenantId: string
  runId: string
  stepId: string | null
  briefId: string | null
  executionId: string | null
  subjectType?: 'statement' | 'example'
  subjectId?: string
  name: string
  kind: string
  level: string
  command: string
  status: string
  summary: string
  testCount: number | null
  failureCount: number | null
  durationMs: number | null
  externalUrl: string | null
  verifiedAt: bigint | null
  evidenceProvenance: string | null
  fingerprint: string | null
  machineId: string | null
  exitCode: number | null
  startedAt: bigint | null
  finishedAt: bigint | null
  toolchain: Record<string, unknown> | Prisma.InputJsonValue | null
  outputDigest: string | null
  createdAt: bigint
  updatedAt: bigint
}): Promise<VerificationRow | null> {
  return withRunTransaction(params.tenantId, params.runId, async (tx) => {
    const { toolchain, ...rest } = params
    return tx.verification.create({
      data: {
        ...rest,
        toolchain:
          toolchain === null || toolchain === undefined
            ? Prisma.DbNull
            : (toolchain as Prisma.InputJsonValue),
      },
    })
  })
}

export async function updateCheck(
  tenantId: string,
  id: string,
  params: {
    name?: string
    status?: string
    summary?: string | null
    command?: string | null
    testCount?: number | null
    failureCount?: number | null
    durationMs?: number | null
    externalUrl?: string | null
    verifiedAt?: bigint | null
    evidenceProvenance?: string | null
    fingerprint?: string | null
    machineId?: string | null
    exitCode?: number | null
    startedAt?: bigint | null
    finishedAt?: bigint | null
    toolchain?: Record<string, unknown> | Prisma.InputJsonValue | null
    outputDigest?: string | null
    updatedAt: bigint
  }
): Promise<VerificationRow | null> {
  const check = await prisma.verification.findFirst({
    where: { tenantId, id },
    select: { runId: true },
  })
  if (!check || !check.runId) return null
  return withRunTransaction(tenantId, check.runId, async (tx) => {
    const { summary, command, toolchain, ...rest } = params
    return tx.verification.update({
      where: { tenantId, id },
      data: {
        ...rest,
        ...(summary !== undefined ? { summary: summary ?? '' } : {}),
        ...(command !== undefined ? { command: command ?? '' } : {}),
        ...(toolchain !== undefined
          ? {
              toolchain:
                toolchain === null
                  ? Prisma.DbNull
                  : (toolchain as Prisma.InputJsonValue),
            }
          : {}),
      },
    })
  })
}

export async function listCriteriaByIssue(
  tenantId: string,
  issueId: string
): Promise<AcceptanceCriterionRow[]> {
  const rows = await prisma.issueAcceptanceCriterion.findMany({
    where: { tenantId, issueId },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows as AcceptanceCriterionRow[]
}

export async function retrieveCriterion(
  tenantId: string,
  id: string
): Promise<AcceptanceCriterionRow | null> {
  const row = await prisma.issueAcceptanceCriterion.findFirst({
    where: { id, tenantId },
  })
  return row as AcceptanceCriterionRow | null
}

export async function createCriterion(params: {
  id: string
  tenantId: string
  issueId: string
  description: string
  position: number
  status: string
  createdAt: bigint
  updatedAt: bigint
}): Promise<AcceptanceCriterionRow | null> {
  return withIssueCriteriaTransaction(params.tenantId, params.issueId, (tx) =>
    tx.issueAcceptanceCriterion.create({ data: params })
  )
}

async function withIssueCriteriaTransaction<T>(
  tenantId: string,
  issueId: string,
  operation: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T | null> {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT id FROM projects_issues
      WHERE tenant_id = ${tenantId} AND id = ${issueId} FOR UPDATE
    `)
    if (!locked.length) return null
    return operation(tx)
  })
}

export async function updateCriterion(
  tenantId: string,
  id: string,
  params: {
    description?: string
    position?: number
    status?: string
    verifiedAt?: bigint | null
    verifiedByUserId?: string | null
    verifiedByExecutionId?: string | null
    updatedAt: bigint
  }
): Promise<AcceptanceCriterionRow | null> {
  const criterion = await retrieveCriterion(tenantId, id)
  if (!criterion) return null
  return withIssueCriteriaTransaction(tenantId, criterion.issueId, (tx) =>
    tx.issueAcceptanceCriterion.update({
      where: { tenantId, id },
      data: params,
    })
  )
}

export async function deleteCriterion(
  tenantId: string,
  id: string
): Promise<boolean> {
  const criterion = await retrieveCriterion(tenantId, id)
  if (!criterion) return false
  const result = await withIssueCriteriaTransaction(
    tenantId,
    criterion.issueId,
    (tx) => tx.issueAcceptanceCriterion.deleteMany({ where: { tenantId, id } })
  )
  return result !== null && result.count > 0
}

const delegationSnapshotInclude = {
  briefRevision: { select: { revision: true } },
  runtimeBinding: true,
  launchProvenance: true,
  reports: {
    where: { status: { not: 'superseded' } },
    orderBy: [
      { submittedAt: 'desc' as const },
      { sequence: 'desc' as const },
      { id: 'desc' as const },
    ],
    select: {
      id: true,
      status: true,
      result: true,
      kind: true,
      summary: true,
      sourceRef: true,
      sequence: true,
      submittedAt: true,
    },
  },
} satisfies Prisma.ExecutionInclude

export type DelegationSnapshotRow = Prisma.ExecutionGetPayload<{
  include: typeof delegationSnapshotInclude
}> & {
  pendingAccessRequests: Array<{
    id: string
    status: string
    issueId: string
    capability: string
    reason: string
  }>
}

async function attachPendingAccessRequests(
  tenantId: string,
  rows: Prisma.ExecutionGetPayload<{
    include: typeof delegationSnapshotInclude
  }>[],
  tx: Prisma.TransactionClient | typeof prisma = prisma
): Promise<DelegationSnapshotRow[]> {
  if (rows.length === 0) return []
  const liveIds = rows
    .filter(
      (row) =>
        row.finishedAt === null &&
        row.sessionOutcome === null &&
        !isTerminalExecutionStatus(row.status)
    )
    .map((row) => row.id)
  if (liveIds.length === 0) {
    return rows.map((row) => ({ ...row, pendingAccessRequests: [] }))
  }
  const pending = await tx.delegationAccessRequest.findMany({
    where: {
      tenantId,
      executionId: { in: liveIds },
      status: 'pending',
    },
    select: {
      id: true,
      executionId: true,
      tokenId: true,
      status: true,
      issueId: true,
      capability: true,
      reason: true,
    },
  })
  const tokenIds = [...new Set(pending.map((item) => item.tokenId))]
  const liveTokenIds =
    tokenIds.length > 0
      ? new Set(
          (
            await tx.delegationToken.findMany({
              where: {
                tenantId,
                id: { in: tokenIds },
                revokedAt: null,
                expiresAt: { gt: BigInt(Math.floor(Date.now() / 1000)) },
              },
              select: { id: true },
            })
          ).map((token) => token.id)
        )
      : new Set<string>()
  const byExecution = new Map<
    string,
    DelegationSnapshotRow['pendingAccessRequests']
  >()
  for (const item of pending) {
    if (!liveTokenIds.has(item.tokenId)) continue
    const list = byExecution.get(item.executionId) ?? []
    list.push({
      id: item.id,
      status: item.status,
      issueId: item.issueId,
      capability: item.capability,
      reason: item.reason,
    })
    byExecution.set(item.executionId, list)
  }
  return rows.map((row) => ({
    ...row,
    pendingAccessRequests: byExecution.get(row.id) ?? [],
  }))
}

export async function findDelegationSnapshotBySourceRef(
  tenantId: string,
  sourceRef: string
): Promise<DelegationSnapshotRow | null> {
  const row = await prisma.execution.findFirst({
    where: { tenantId, sourceRef },
    include: delegationSnapshotInclude,
  })
  if (!row) return null
  const [hydrated] = await attachPendingAccessRequests(tenantId, [row])
  return hydrated ?? null
}

export async function retrieveDelegationSnapshot(
  tenantId: string,
  executionId: string
): Promise<DelegationSnapshotRow | null> {
  const row = await prisma.execution.findFirst({
    where: { tenantId, id: executionId },
    include: delegationSnapshotInclude,
  })
  if (!row) return null
  const [hydrated] = await attachPendingAccessRequests(tenantId, [row])
  return hydrated ?? null
}

export async function listDelegationSnapshotsByParent(
  tenantId: string,
  parentExecutionId: string,
  taskId?: string
): Promise<DelegationSnapshotRow[]> {
  const rows = await prisma.execution.findMany({
    where: {
      tenantId,
      // The unfiltered list is this session's workers only. Asked for one
      // delegation, its launcher also reads an independent launch, and a
      // top-level execution reads its own.
      ...(taskId
        ? {
            id: taskId,
            OR: [
              { parentExecutionId },
              { launchedByExecutionId: parentExecutionId },
              ...(taskId === parentExecutionId
                ? [{ parentExecutionId: null }]
                : []),
            ],
          }
        : { parentExecutionId }),
    },
    include: delegationSnapshotInclude,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  })
  return attachPendingAccessRequests(tenantId, rows)
}

export async function createManagedDelegation(params: {
  tenantId: string
  runId: string
  newBrief?: {
    id: string
    key: string
    kind: string
    title: string
    bodyMarkdown: string
    objective: string | null
    scopePaths: string[]
    forbiddenPaths: string[]
    dataLevel?: string | null
    authorExecutionId: string | null
    issuedAt: bigint
    createdAt: bigint
    updatedAt: bigint
    eventId: string
  }
  updateBrief?: {
    id: string
    status: string
    issuedAt: bigint
    updatedAt: bigint
  }
  placeBrief?: {
    briefId: string
    updatedAt: bigint
  }
  execution: {
    id: string
    assignedIssueId: string | null
    stepId: string | null
    briefId: string
    parentExecutionId: string | null
    launchedByExecutionId: string | null
    delegationDepth: number
    sourceRef: string | null
    sessionTitle: string | null
    continuationOfExecutionId: string | null
    continuationNote: string | null
    role: string
    harnessKey: string | null
    modelKey: string | null
    rawModelIdentifier: string | null
    reasoningEffort: string | null
    rawReasoningEffort: string | null
    reasoningCanonical: string | null
    canonicalModelKey: string | null
    modelFamily: string | null
    modelDeveloperOrgKey: string | null
    harnessOrgKey: string | null
    controllerHarnessKey: string | null
    runtimeConfiguration?: Prisma.InputJsonValue
    createdAt: bigint
    updatedAt: bigint
  }
  launchProvenance: {
    launchSource: string
    requestedHarness: string | null
    resolvedHarness: string | null
    requestedModel: string | null
    resolvedModel: string | null
    requestedEffort: string | null
    resolvedEffort: string | null
    requestedAccess: string | null
    resolvedAccess: string | null
  }
  runtimeBinding: {
    provider: string
    authority: string
    runtimeStatus: string
    harness: string | null
    model: string | null
    reasoningEffort: string | null
    metadata: Prisma.InputJsonObject | null
    runtimeUpdatedAt: bigint
  }
  /** Counted again inside the transaction, so parallel delegations cannot pass the limit together. */
  maxOpenChildren: number
  /** Launches of one launcher that may wait to start, across machines; counted under the launcher's lock. */
  maxQueuedLaunches: number
  eventId: string
  /** Runs in the creating transaction once the Execution exists; a throw rolls the delegation back (Issue claims). */
  afterCreate?: (tx: Prisma.TransactionClient) => Promise<void>
}): Promise<DelegationSnapshotRow | null> {
  return withRunTransaction(params.tenantId, params.runId, async (tx, run) => {
    if (isTerminalRunStatus(run.status)) return null

    const launcherId =
      params.execution.parentExecutionId ??
      params.execution.launchedByExecutionId
    if (launcherId) {
      // One launcher's launches are counted one at a time, whatever their Run.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`launcher:${launcherId}`}, 0))`
      const open = await tx.execution.groupBy({
        by: ['status'],
        where: openSlotWhere(params.tenantId, launcherId),
        _count: { _all: true },
      })
      const openChildren = open.reduce((sum, row) => sum + row._count._all, 0)
      const queued =
        open.find((row) => row.status === 'queued')?._count._all ?? 0
      // With a limit of 0 a launch may not start while another still waits.
      if (queued > 0 && queued >= params.maxQueuedLaunches)
        throw new QueuedLaunchLimitReachedError(
          queued,
          openChildren - queued,
          params.maxQueuedLaunches
        )
      if (openChildren >= params.maxOpenChildren)
        throw new OpenChildLimitReachedError()
    }

    if (params.newBrief) {
      const position = await tx.brief.count({
        where: { tenantId: params.tenantId, runId: params.runId },
      })
      await tx.brief.create({
        data: {
          id: params.newBrief.id,
          tenantId: params.tenantId,
          runId: params.runId,
          stepId: null,
          phaseId: null,
          key: params.newBrief.key,
          kind: params.newBrief.kind,
          title: params.newBrief.title,
          bodyMarkdown: params.newBrief.bodyMarkdown,
          objective: params.newBrief.objective,
          status: 'ready',
          scopePaths: params.newBrief.scopePaths,
          forbiddenPaths: params.newBrief.forbiddenPaths,
          dataLevel: params.newBrief.dataLevel ?? null,
          recommendedCapability: null,
          position,
          authorExecutionId: params.newBrief.authorExecutionId,
          authorUserId: null,
          issuedAt: params.newBrief.issuedAt,
          closedAt: null,
          createdAt: params.newBrief.createdAt,
          updatedAt: params.newBrief.updatedAt,
        },
      })
      await tx.briefRevision.create({
        data: briefRevisionData(
          {
            id: params.newBrief.id,
            tenantId: params.tenantId,
            title: params.newBrief.title,
            objective: params.newBrief.objective,
            bodyMarkdown: params.newBrief.bodyMarkdown,
            scopePaths: params.newBrief.scopePaths,
            forbiddenPaths: params.newBrief.forbiddenPaths,
            snapshot: null,
            authorExecutionId: params.newBrief.authorExecutionId,
            authorUserId: null,
          },
          1,
          null,
          params.newBrief.createdAt
        ),
      })
      await tx.deliveryEvent.create({
        data: deliveryEventCreateInput(
          deliveryEventData(
            params.tenantId,
            run.projectId,
            params.execution.assignedIssueId ?? run.issueId,
            run.id,
            params.newBrief.eventId,
            {
              subjectType: 'brief',
              subjectId: params.newBrief.id,
              briefId: params.newBrief.id,
              // A launch with no launcher is recorded as the launched one's own.
              executionId:
                params.newBrief.authorExecutionId ?? params.execution.id,
              eventType: 'brief.created',
              actorType: 'execution',
              actorExecutionId:
                params.newBrief.authorExecutionId ?? params.execution.id,
              metadata: {
                key: params.newBrief.key,
                status: 'ready',
              },
              occurredAt: params.newBrief.createdAt,
            }
          )
        ),
      })
    } else {
      await placeBriefTreeInRunTx(tx, {
        tenantId: params.tenantId,
        briefId:
          params.placeBrief?.briefId ??
          params.updateBrief?.id ??
          params.execution.briefId,
        targetRunId: params.runId,
        updatedAt:
          params.placeBrief?.updatedAt ??
          params.updateBrief?.updatedAt ??
          params.execution.createdAt,
        requireOpen: true,
        ...(params.updateBrief
          ? {
              briefStatusUpdate: {
                status: params.updateBrief.status,
                issuedAt: params.updateBrief.issuedAt,
              },
            }
          : {}),
      })
    }

    await tx.execution.create({
      data: {
        id: params.execution.id,
        tenantId: params.tenantId,
        runId: params.runId,
        assignedIssueId: params.execution.assignedIssueId,
        stepId: params.execution.stepId,
        briefId: params.execution.briefId,
        briefRevisionId: await currentBriefRevisionId(
          tx,
          params.tenantId,
          params.execution.briefId
        ),
        parentExecutionId: params.execution.parentExecutionId,
        delegationDepth: params.execution.delegationDepth,
        sourceRef: params.execution.sourceRef,
        sessionTitle: params.execution.sessionTitle,
        continuationOfExecutionId: params.execution.continuationOfExecutionId,
        continuationNote: params.execution.continuationNote,
        harnessSessionId: null,
        role: params.execution.role,
        harnessKey: params.execution.harnessKey,
        harnessVersion: null,
        routeKey: null,
        modelKey: params.execution.modelKey,
        rawModelIdentifier: params.execution.rawModelIdentifier,
        reasoningEffort: params.execution.reasoningEffort,
        rawReasoningEffort: params.execution.rawReasoningEffort,
        reasoningCanonical: params.execution.reasoningCanonical,
        canonicalModelKey: params.execution.canonicalModelKey,
        modelFamily: params.execution.modelFamily,
        modelDeveloperOrgKey: params.execution.modelDeveloperOrgKey,
        harnessOrgKey: params.execution.harnessOrgKey,
        controllerHarnessKey: params.execution.controllerHarnessKey,
        ...(params.execution.runtimeConfiguration !== undefined
          ? { runtimeConfiguration: params.execution.runtimeConfiguration }
          : {}),
        status: 'queued',
        startedAt: null,
        createdAt: params.execution.createdAt,
        updatedAt: params.execution.updatedAt,
      },
    })

    await tx.executionLaunchProvenance.create({
      data: {
        ...params.launchProvenance,
        tenantId: params.tenantId,
        executionId: params.execution.id,
        taskId: null,
        briefId: params.execution.briefId,
      },
    })

    await tx.executionRuntimeBinding.create({
      data: {
        executionId: params.execution.id,
        provider: params.runtimeBinding.provider,
        tenantId: params.tenantId,
        authority: params.runtimeBinding.authority,
        runtimeStatus: params.runtimeBinding.runtimeStatus,
        harness: params.runtimeBinding.harness,
        model: params.runtimeBinding.model,
        reasoningEffort: params.runtimeBinding.reasoningEffort,
        metadata: params.runtimeBinding.metadata ?? Prisma.DbNull,
        runtimeUpdatedAt: params.runtimeBinding.runtimeUpdatedAt,
      },
    })

    await tx.deliveryEvent.create({
      data: deliveryEventCreateInput(
        deliveryEventData(
          params.tenantId,
          run.projectId,
          params.execution.assignedIssueId ?? run.issueId,
          run.id,
          params.eventId,
          {
            subjectType: 'execution',
            subjectId: params.execution.id,
            stepId: params.execution.stepId,
            briefId: params.execution.briefId,
            executionId: params.execution.id,
            eventType: 'execution.created',
            actorType: 'execution',
            actorExecutionId: params.execution.parentExecutionId,
            metadata: {
              role: params.execution.role,
              parentExecutionId: params.execution.parentExecutionId,
              delegationDepth: params.execution.delegationDepth,
              launchSource: 'delegation',
            },
            occurredAt: params.execution.createdAt,
          }
        )
      ),
    })

    await params.afterCreate?.(tx)

    const created = await tx.execution.findUniqueOrThrow({
      where: { id: params.execution.id },
      include: delegationSnapshotInclude,
    })
    const [hydrated] = await attachPendingAccessRequests(
      params.tenantId,
      [created],
      tx
    )
    return hydrated!
  })
}

export type AgentRouteHealthRow = Prisma.AgentRouteHealthGetPayload<
  Record<string, never>
>

export async function upsertRouteHealth(params: {
  id: string
  tenantId: string
  scopeKey: string
  harnessKey: string
  accountRef: string | null
  model: string | null
  bucket: string | null
  status: string
  reason: string | null
  resetAt: bigint | null
  detail: string | null
  observedAt: bigint
  observedByExecutionId: string | null
  createdAt: bigint
  updatedAt: bigint
  preserveReason?: boolean
  preserveDetail?: boolean
}): Promise<AgentRouteHealthRow> {
  return prisma.agentRouteHealth.upsert({
    where: {
      tenantId_scopeKey: {
        tenantId: params.tenantId,
        scopeKey: params.scopeKey,
      },
    },
    create: {
      id: params.id,
      tenantId: params.tenantId,
      scopeKey: params.scopeKey,
      harnessKey: params.harnessKey,
      accountRef: params.accountRef,
      model: params.model,
      bucket: params.bucket,
      status: params.status,
      reason: params.reason,
      resetAt: params.resetAt,
      detail: params.detail,
      observedAt: params.observedAt,
      observedByExecutionId: params.observedByExecutionId,
      createdAt: params.createdAt,
      updatedAt: params.updatedAt,
    },
    update: {
      harnessKey: params.harnessKey,
      accountRef: params.accountRef,
      model: params.model,
      bucket: params.bucket,
      status: params.status,
      ...(params.preserveReason ? {} : { reason: params.reason }),
      resetAt: params.resetAt,
      ...(params.preserveDetail ? {} : { detail: params.detail }),
      observedAt: params.observedAt,
      observedByExecutionId: params.observedByExecutionId,
      updatedAt: params.updatedAt,
    },
  })
}

export async function clearBucketRouteSuspensions(params: {
  tenantId: string
  harnessKey: string
  accountRef: string | null
  bucket: string
  now: bigint
  reasonOnly?: string
  excludeScopeKey?: string
  observedAtUpTo?: bigint
}): Promise<number> {
  const result = await prisma.agentRouteHealth.updateMany({
    where: {
      tenantId: params.tenantId,
      harnessKey: params.harnessKey,
      accountRef: params.accountRef,
      bucket: params.bucket,
      status: 'suspended',
      ...(params.reasonOnly ? { reason: params.reasonOnly } : {}),
      ...(params.excludeScopeKey
        ? { scopeKey: { not: params.excludeScopeKey } }
        : {}),
      ...(params.observedAtUpTo !== undefined
        ? { observedAt: { lte: params.observedAtUpTo } }
        : {}),
    },
    data: {
      status: 'healthy',
      reason: null,
      resetAt: null,
      observedAt: params.now,
      updatedAt: params.now,
    },
  })
  return result.count
}

export async function listRouteHealth(
  tenantId: string,
  options: {
    active: boolean
    harnessKey?: string
    nowSeconds: bigint
  }
): Promise<AgentRouteHealthRow[]> {
  const restoredCutoff = options.nowSeconds - 86400n
  return prisma.agentRouteHealth.findMany({
    where: {
      tenantId,
      ...(options.harnessKey ? { harnessKey: options.harnessKey } : {}),
      ...(options.active
        ? {
            OR: [
              {
                status: 'suspended',
                OR: [
                  { resetAt: null },
                  { resetAt: { gt: options.nowSeconds } },
                ],
              },
              {
                status: 'healthy',
                observedAt: { gte: restoredCutoff },
              },
            ],
          }
        : {}),
    },
    orderBy: [
      { observedAt: 'desc' },
      { updatedAt: 'desc' },
      { scopeKey: 'asc' },
    ],
  })
}

export type ExecutionNoticeRow = Prisma.ExecutionNoticeGetPayload<
  Record<string, never>
>

export type CreateExecutionNoticeParams = {
  id: string
  tenantId: string
  recipientExecutionId: string
  subjectExecutionId?: string | null
  kind: string
  summary: string
  payload?: Prisma.InputJsonValue
  dedupeKey: string
  createdAt: bigint
}

export async function createExecutionNotice(
  params: CreateExecutionNoticeParams,
  txClient?: Prisma.TransactionClient
): Promise<ExecutionNoticeRow | null> {
  const client = txClient ?? prisma
  // ON CONFLICT DO NOTHING: a duplicate must not abort a surrounding
  // transaction (a caught unique violation would).
  const write = async (): Promise<ExecutionNoticeRow | null> => {
    const created = await client.executionNotice.createMany({
      data: [
        {
          id: params.id,
          tenantId: params.tenantId,
          recipientExecutionId: params.recipientExecutionId,
          subjectExecutionId: params.subjectExecutionId ?? null,
          kind: params.kind,
          summary: params.summary.slice(0, 300),
          payload: (params.payload ?? {}) as Prisma.InputJsonObject,
          dedupeKey: params.dedupeKey,
          createdAt: params.createdAt,
        },
      ],
      skipDuplicates: true,
    })
    if (created.count === 0) return null
    return client.executionNotice.findUnique({ where: { id: params.id } })
  }
  if (txClient) return write()
  // Notices are derived; outside a transaction a failure must not fail the
  // transition that produced it.
  try {
    return await write()
  } catch (error) {
    getLogger('delivery-notices').warn(
      { error, kind: params.kind, dedupeKey: params.dedupeKey },
      'execution notice write failed'
    )
    return null
  }
}

export async function listExecutionNotices(params: {
  tenantId: string
  recipientExecutionId: string
  unseen?: boolean
  limit?: number
}): Promise<ExecutionNoticeRow[]> {
  return prisma.executionNotice.findMany({
    where: {
      tenantId: params.tenantId,
      recipientExecutionId: params.recipientExecutionId,
      ...(params.unseen ? { seenAt: null } : {}),
    },
    orderBy: { createdAt: 'asc' },
    take: params.limit ?? 20,
  })
}

export async function markExecutionNoticesSeen(params: {
  tenantId: string
  recipientExecutionId: string
  ids: string[]
  seenAt: bigint
}): Promise<{ seen: string[]; count: number }> {
  const matching = await prisma.executionNotice.findMany({
    where: {
      tenantId: params.tenantId,
      recipientExecutionId: params.recipientExecutionId,
      id: { in: params.ids },
      seenAt: null,
    },
    select: { id: true },
  })
  const matchingIds = matching.map((n) => n.id)
  if (matchingIds.length > 0) {
    await prisma.executionNotice.updateMany({
      where: {
        tenantId: params.tenantId,
        recipientExecutionId: params.recipientExecutionId,
        id: { in: matchingIds },
      },
      data: {
        seenAt: params.seenAt,
      },
    })
  }
  return { seen: matchingIds, count: matchingIds.length }
}

/**
 * The open executions that take one of a launcher's worker slots: its workers
 * and the independent orchestrators it launched.
 */
const openSlotWhere = (tenantId: string, launcherId: string) =>
  ({
    tenantId,
    OR: [
      { parentExecutionId: launcherId },
      { launchedByExecutionId: launcherId },
    ],
    status: { notIn: [...TERMINAL_EXECUTION_STATUS_LIST] },
  }) satisfies Prisma.ExecutionWhereInput

export async function countOpenChildren(
  tenantId: string,
  launcherId: string
): Promise<number> {
  return prisma.execution.count({ where: openSlotWhere(tenantId, launcherId) })
}

export async function findOpenParentExecutionIds(params: {
  tenantId: string
  sinceCreatedAt: bigint
  limit?: number
  projectId?: string
}): Promise<string[]> {
  const openParents = await prisma.execution.findMany({
    where: {
      tenantId: params.tenantId,
      finishedAt: null,
      ...(params.projectId ? { run: { projectId: params.projectId } } : {}),
      children: {
        some: {
          tenantId: params.tenantId,
          createdAt: { gte: params.sinceCreatedAt },
        },
      },
    },
    select: { id: true },
    take: params.limit ?? 50,
  })
  return openParents.map((e) => e.id)
}

export async function findRouteHealthByScopeKey(
  tenantId: string,
  scopeKey: string
): Promise<AgentRouteHealthRow | null> {
  return prisma.agentRouteHealth.findUnique({
    where: {
      tenantId_scopeKey: {
        tenantId,
        scopeKey,
      },
    },
  })
}

export async function retrieveExecutionWithContext(
  tenantId: string,
  id: string
) {
  return prisma.execution.findFirst({
    where: { id, tenantId },
    include: {
      runtimeBinding: true,
      brief: { select: { key: true, title: true } },
      assignedIssue: { select: { identifier: true, creatorActorId: true } },
      run: {
        select: {
          issue: { select: { identifier: true, creatorActorId: true } },
        },
      },
    },
  })
}

export async function retrieveLatestReport(
  tenantId: string,
  executionId: string
): Promise<ExecutionReportRow | null> {
  return prisma.executionReport.findFirst({
    where: { tenantId, executionId },
    orderBy: [{ submittedAt: 'desc' }, { sequence: 'desc' }],
  })
}

/** Returns a completed Run that pins the given plan, or null. Used by plan immutability check. */
export async function findCompletedRunForPlan(
  tenantId: string,
  planId: string
): Promise<{ id: string; status: string } | null> {
  const row = await prisma.run.findFirst({
    where: {
      tenantId,
      planId,
      status: 'completed',
    },
    select: { id: true, status: true },
  })
  return row
}

/**
 * True when a Run delivered anything: a done phase Issue, a merged pull
 * request, or a final Execution Report from a non-planning Execution. A Run
 * that did not deliver hands its Plan on to the next Run on the same Issue.
 */
export async function runDeliveredWork(
  tenantId: string,
  run: { id: string; planId: string | null }
): Promise<boolean> {
  if (run.planId) {
    const doneIssue = await prisma.planPhaseIssue.findFirst({
      where: {
        tenantId,
        phase: { planId: run.planId },
        issue: { completedAt: { not: null } },
      },
      select: { issueId: true },
    })
    if (doneIssue) return true
  }
  const mergedPr = await prisma.workItemDevelopmentLink.findFirst({
    where: { tenantId, runId: run.id, state: 'merged' },
    select: { id: true },
  })
  if (mergedPr) return true
  const report = await prisma.executionReport.findFirst({
    where: {
      tenantId,
      status: 'final',
      execution: {
        runId: run.id,
        role: { in: ['implementer', 'reviewer', 'verifier', 'documenter'] },
      },
    },
    select: { id: true },
  })
  return report !== null
}

/** Unpins a Plan from completed Runs so the next Run on the Issue can adopt it. */
export async function releasePlanFromCompletedRuns(
  tenantId: string,
  planId: string
): Promise<void> {
  await prisma.run.updateMany({
    where: { tenantId, planId, status: 'completed' },
    data: { planId: null, planRevisionId: null },
  })
}

/** Returns the active or completed Run in this Project that pins the given plan, or null. */
export async function findRunByPlan(
  tenantId: string,
  projectId: string,
  planId: string
): Promise<RunRow | null> {
  const rows = await prisma.run.findMany({
    where: { tenantId, projectId, planId },
    orderBy: [{ number: 'desc' }, { createdAt: 'desc' }],
    take: 10,
  })
  const active = rows.find(
    (r) => !['completed', 'failed', 'canceled'].includes(r.status)
  )
  const completed = rows.find((r) => r.status === 'completed')
  return ((active ?? completed) as RunRow | undefined) ?? null
}

/** Lists runtime binding authority and status for a set of Executions in one tenant. */
export async function listRuntimeBindingsByExecutionIds(
  tenantId: string,
  executionIds: string[]
): Promise<
  { executionId: string; authority: string; runtimeStatus: string }[]
> {
  if (executionIds.length === 0) return []
  return prisma.executionRuntimeBinding.findMany({
    where: { tenantId, executionId: { in: executionIds } },
    select: { executionId: true, authority: true, runtimeStatus: true },
  })
}

export type RunCleanupReceiptRow = {
  id: string
  tenantId: string
  runId: string
  steps: unknown
  remaining: unknown
  recovery: string | null
  createdAt: bigint
  updatedAt: bigint
}

/** Returns the cleanup receipt for a Run, or null if none exists. */
export async function findCleanupReceipt(
  tenantId: string,
  runId: string
): Promise<RunCleanupReceiptRow | null> {
  return prisma.runCleanupReceipt.findFirst({
    where: { tenantId, runId },
  }) as Promise<RunCleanupReceiptRow | null>
}

/** Retrieves a cleanup receipt by receipt id or run id. */
export async function retrieveCleanupReceipt(
  tenantId: string,
  ref: string
): Promise<RunCleanupReceiptRow | null> {
  return prisma.runCleanupReceipt.findFirst({
    where: {
      tenantId,
      OR: [{ id: ref }, { runId: ref }],
    },
  }) as Promise<RunCleanupReceiptRow | null>
}

/** Upserts the cleanup receipt for a Run (idempotent). */
export async function upsertCleanupReceipt(params: {
  id: string
  tenantId: string
  runId: string
  steps: {
    name: string
    status: 'done' | 'skipped' | 'failed'
    detail?: string | null
  }[]
  remaining: string[]
  recovery: string | null
  now: bigint
}): Promise<RunCleanupReceiptRow> {
  return prisma.runCleanupReceipt.upsert({
    where: {
      tenantId_runId: { tenantId: params.tenantId, runId: params.runId },
    },
    create: {
      id: params.id,
      tenantId: params.tenantId,
      runId: params.runId,
      steps: params.steps,
      remaining: params.remaining,
      recovery: params.recovery,
      createdAt: params.now,
      updatedAt: params.now,
    },
    update: {
      steps: params.steps,
      remaining: params.remaining,
      recovery: params.recovery,
      updatedAt: params.now,
    },
  }) as Promise<RunCleanupReceiptRow>
}

/** Lists deduplicated changed paths recorded for a Run. */
export async function listRunChangedPaths(
  tenantId: string,
  runId: string
): Promise<
  { path: string; status: 'added' | 'modified' | 'deleted' | 'renamed' }[]
> {
  const changes = await prisma.repositoryChange.findMany({
    where: { tenantId, runId, invalidatedAt: null },
    orderBy: [{ observedAt: 'asc' }, { id: 'asc' }],
    select: {
      changedPaths: {
        select: { path: true, status: true },
        take: 2000,
      },
    },
  })
  const byPath = new Map<string, 'added' | 'modified' | 'deleted' | 'renamed'>()
  for (const change of changes) {
    for (const item of change.changedPaths) {
      const status =
        item.status === 'added' ||
        item.status === 'modified' ||
        item.status === 'deleted' ||
        item.status === 'renamed'
          ? item.status
          : 'modified'
      byPath.set(item.path, status)
    }
  }
  return [...byPath.entries()].map(([path, status]) => ({ path, status }))
}
