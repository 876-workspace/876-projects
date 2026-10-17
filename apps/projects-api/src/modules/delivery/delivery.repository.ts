import { Prisma } from '../../db/generated/prisma/client.js'
import type { ExecutionUsageInput } from '@876/projects/ai-execution-runtime'
import { prisma } from '../../db/index.js'
import { deliveryEventData } from './delivery.event-repository.js'
import { isTerminalRunStatus } from './delivery.lifecycle.js'
import type { RunCompletionState } from './delivery.completion.js'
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

export async function getModuleState(
  tenantId: string,
  module: string
): Promise<OrganizationModuleRow | null> {
  const row = await prisma.organizationModule.findFirst({
    where: { tenantId, module },
  })
  return row as OrganizationModuleRow | null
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
  issueId: string
): Promise<RunRow[]> {
  const rows = await prisma.run.findMany({
    where: { tenantId, issueId },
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

export async function createNumberedRun(params: {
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
  planPageId: string | null
  planRevisionId: string | null
  harnessSessionId: string | null
  executionPattern: string | null
  baseRevision: string | null
  result: string | null
  completionSummary: string | null
  trackingPolicySnapshot?: string | null
  createdAt: bigint
  updatedAt: bigint
}): Promise<RunRow> {
  const row = await prisma.$transaction(async (tx) => {
    const max = await tx.run.aggregate({
      where: { issueId: params.issueId },
      _max: { number: true },
    })
    const run = await tx.run.create({
      data: { ...params, number: (max._max.number ?? 0) + 1 },
    })
    if (run.planPageId && run.planRevisionId) {
      await tx.runPlanAdoption.create({
        data: {
          id: `rpa_${run.id}`,
          tenantId: run.tenantId,
          runId: run.id,
          sequence: 1,
          planPageId: run.planPageId,
          planRevisionId: run.planRevisionId,
          relation: 'initial',
          adoptedAt: run.startedAt ?? run.createdAt,
        },
      })
    }
    return run
  })
  return row as RunRow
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
    planPageId?: string | null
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
  }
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
    const adoptedPageId = params.planPageId ?? run.planPageId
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
          planPageId: adoptedPageId,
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
    return tx.run.update({
      where: { tenantId, id },
      data: fields,
    })
  })
}

// Repository-only transaction primitive. Services receive domain operations,
// never a Prisma client. Evidence writes serialize with run completion here.
export async function withRunTransaction<T>(
  tenantId: string,
  runId: string,
  operation: (tx: Prisma.TransactionClient, run: RunRow) => Promise<T>
): Promise<T | null> {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT id FROM projects_runs
      WHERE tenant_id = ${tenantId} AND id = ${runId} FOR UPDATE
    `)
    if (!locked.length) return null
    const run = await tx.run.findFirst({
      where: { tenantId, id: runId },
    })
    if (!run) return null
    return operation(tx, run)
  })
}

export function listCompletionReportsByRun(tenantId: string, runId: string) {
  return prisma.executionReport.findMany({
    where: { tenantId, execution: { tenantId, runId } },
    select: { executionId: true, kind: true, status: true },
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
        where: { tenantId, runId },
        select: { id: true, status: true },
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
    taskAttempts,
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

export function withRunCompletionWrite<T>(
  tenantId: string,
  runId: string,
  operation: (store: {
    run: RunRow
    state(scope?: 'lifecycle' | 'tracking'): Promise<RunCompletionState>
    complete(
      timestamp: bigint,
      patch?: { result?: string | null; completionSummary?: string | null }
    ): Promise<RunRow>
  }) => Promise<T>
) {
  return withRunTransaction(tenantId, runId, async (tx, run) =>
    operation({
      run,
      state: async (scope = 'tracking') => {
        if (scope === 'lifecycle') {
          // Tracking capabilities must not be dependencies of termination,
          // except the explicit opt-in Tier 1 Docs gate: gated projects
          // refuse completion while contract obligations lack resolution.
          const [executions, policy, tier1] = await Promise.all([
            tx.execution.findMany({
              where: { tenantId, runId },
              select: {
                id: true,
                status: true,
                role: true,
                parentExecutionId: true,
              },
            }),
            tx.projectDevelopmentPolicy.findFirst({
              where: { tenantId, projectId: run.projectId },
            }),
            tx.docsObligation.findMany({
              where: {
                tenantId,
                projectId: run.projectId,
                runId,
                tier: 1,
                state: { in: ['open', 'blocked'] },
              },
              select: { id: true },
            }),
          ])
          return {
            run: {
              ...run,
              docsDebt: {
                blocked: 0,
                oldestBlockedAt: null,
                tier1Unresolved: tier1.map((o) => o.id),
              },
            },
            policy,
            executions,
            checks: [],
            criteria: [],
            reports: [],
          }
        }
        await tx.$queryRaw(Prisma.sql`
          SELECT id FROM projects_issues
          WHERE tenant_id = ${tenantId} AND id = ${run.issueId} FOR SHARE
        `)
        const [
          checks,
          criteria,
          executions,
          reports,
          steps,
          taskAttempts,
          policy,
          repositoryChangeCount,
          entityLinks,
          developmentLinks,
        ] = await Promise.all([
          tx.verification.findMany({
            where: { tenantId, runId },
            orderBy: { id: 'asc' },
            select: { id: true, status: true },
          }),
          tx.issueAcceptanceCriterion.findMany({
            where: { tenantId, issueId: run.issueId },
            orderBy: { id: 'asc' },
            select: { id: true, status: true },
          }),
          tx.execution.findMany({
            where: { tenantId, runId },
            orderBy: { id: 'asc' },
            select: {
              id: true,
              status: true,
              role: true,
              parentExecutionId: true,
            },
          }),
          tx.executionReport.findMany({
            where: { tenantId, execution: { tenantId, runId } },
            select: { executionId: true, kind: true, status: true },
          }),
          tx.runStep.findMany({
            where: { tenantId, runId },
            select: { id: true, status: true },
          }),
          tx.runTaskAttempt.findMany({
            where: { tenantId, runId },
            select: { id: true, status: true },
          }),
          tx.projectDevelopmentPolicy.findFirst({
            where: { tenantId, projectId: run.projectId },
          }),
          tx.repositoryChange.count({ where: { tenantId, runId } }),
          tx.softwareEntityLink.findMany({
            where: { tenantId, subjectType: 'run', subjectId: runId },
            select: { entityId: true, docsStatus: true, docsReason: true },
          }),
          tx.workItemDevelopmentLink.findMany({
            where: { tenantId, workItemId: run.issueId },
            select: { kind: true, runId: true },
          }),
        ])
        const entityIds = entityLinks.map((link) => link.entityId)
        const staleLinks =
          entityIds.length === 0
            ? []
            : await tx.softwareBindingLink.findMany({
                where: {
                  tenantId,
                  projectId: run.projectId,
                  ownerType: 'software-entity',
                  ownerId: { in: entityIds },
                  freshness: { in: ['possibly-stale', 'needs-review'] },
                },
                select: { freshness: true },
              })
        // Use the explicit marker for current reconciliations. Legacy Runs
        // fall back to durable repository changes; entity links and editable
        // docs/head fields alone do not prove reconciliation.
        return {
          run,
          checks,
          criteria,
          executions,
          reports,
          steps,
          taskAttempts,
          policy,
          reconciliation: {
            performed:
              (run.reconciledAt ?? null) !== null ||
              (!run.trackingPolicySnapshot && repositoryChangeCount > 0),
          },
          touchedEntities: entityLinks.map((link) => ({
            entityId: link.entityId,
            docsStatus: link.docsStatus,
            docsReason: link.docsReason,
          })),
          staleBindings: {
            possiblyStale: staleLinks.filter(
              (l) => l.freshness === 'possibly-stale'
            ).length,
            needsReview: staleLinks.filter(
              (l) => l.freshness === 'needs-review'
            ).length,
          },
          developmentLinks,
        }
      },
      complete: (
        timestamp,
        patch?: { result?: string | null; completionSummary?: string | null }
      ) =>
        tx.run.update({
          where: { id: runId, tenantId },
          data: {
            status: 'completed',
            result: patch?.result ?? run.result ?? null,
            completionSummary:
              patch?.completionSummary ?? run.completionSummary ?? null,
            completedAt: timestamp,
            updatedAt: timestamp,
          },
        }),
    })
  )
}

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
  const rows = await prisma.brief.findMany({
    where: { tenantId, runId },
    include: { _count: { select: { successors: true, executions: true } } },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows as BriefRow[]
}

export async function retrieveBrief(
  tenantId: string,
  id: string
): Promise<BriefRow | null> {
  const row = await prisma.brief.findFirst({
    where: { id, tenantId },
    include: { _count: { select: { successors: true, executions: true } } },
  })
  return row as BriefRow | null
}

export async function createBrief(params: {
  id: string
  tenantId: string
  runId: string
  stepId: string | null
  key: string
  title: string
  bodyMarkdown: string
  objective: string | null
  predecessorBriefId?: string | null
  lineageKind?: string | null
  continuationReason?: string | null
  issuedAt?: bigint | null
  closedAt?: bigint | null
  authorExecutionId?: string | null
  status: string
  scopePaths: string[]
  forbiddenPaths: string[]
  recommendedCapability: string | null
  position: number
  createdAt: bigint
  updatedAt: bigint
}): Promise<BriefRow> {
  const row = await prisma.brief.create({
    data: params,
    include: { _count: { select: { successors: true, executions: true } } },
  })
  return row as BriefRow
}

export async function briefHasRunningExecution(
  tenantId: string,
  briefId: string
) {
  return (
    (await prisma.execution.count({
      where: { tenantId, briefId, startedAt: { not: null } },
    })) > 0
  )
}

export async function countBriefSuccessors(tenantId: string, briefId: string) {
  return prisma.brief.count({
    where: { tenantId, predecessorBriefId: briefId },
  })
}

export async function countBriefExecutions(tenantId: string, briefId: string) {
  return prisma.execution.count({ where: { tenantId, briefId } })
}

export async function updateBrief(
  id: string,
  params: {
    title?: string
    bodyMarkdown?: string
    objective?: string | null
    stepId?: string | null
    status?: string
    scopePaths?: string[]
    forbiddenPaths?: string[]
    recommendedCapability?: string | null
    position?: number
    issuedAt?: bigint | null
    closedAt?: bigint | null
    updatedAt: bigint
  }
): Promise<BriefRow> {
  const row = await prisma.brief.update({
    where: { id },
    data: params,
    include: { _count: { select: { successors: true, executions: true } } },
  })
  return row as BriefRow
}

export async function deleteBrief(id: string): Promise<void> {
  await prisma.brief.delete({ where: { id } })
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
  })
  return row as DecisionRow | null
}

export async function createDecision(params: {
  id: string
  tenantId: string
  runId: string
  stepId: string | null
  title: string
  kind: string
  createdByExecutionId: string | null
  decisionMarkdown: string
  rationaleMarkdown: string
  status: string
  createdAt: bigint
  updatedAt: bigint
}): Promise<DecisionRow> {
  const row = await prisma.decision.create({ data: params })
  return row as DecisionRow
}

export async function updateDecision(
  id: string,
  params: {
    title?: string
    kind?: string
    decisionMarkdown?: string
    rationaleMarkdown?: string | null
    stepId?: string | null
    status?: string
    supersededById?: string | null
    updatedAt: bigint
  }
): Promise<DecisionRow> {
  const { rationaleMarkdown, ...rest } = params
  const row = await prisma.decision.update({
    where: { id },
    data: {
      ...rest,
      ...(rationaleMarkdown !== undefined
        ? { rationaleMarkdown: rationaleMarkdown ?? '' }
        : {}),
    } as Prisma.DecisionUncheckedUpdateInput,
  })
  return row as DecisionRow
}

export async function listExecutionsByRun(
  tenantId: string,
  runId: string
): Promise<ExecutionRow[]> {
  const rows = await prisma.execution.findMany({
    where: { tenantId, runId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows as ExecutionRow[]
}

export async function retrieveExecution(
  tenantId: string,
  id: string
): Promise<ExecutionRow | null> {
  const row = await prisma.execution.findFirst({
    where: { id, tenantId },
  })
  return row as ExecutionRow | null
}

export type DelegationTokenRow = {
  id: string
  tenantId: string
  executionId: string
  runId: string
  projectId: string
  issueIds: unknown
  capabilities: unknown
  tokenHash: string
  createdByExecutionId: string | null
  sourceRef: string | null
  expiresAt: bigint
  revokedAt: bigint | null
  createdAt: bigint
}

export async function createDelegationToken(params: {
  id: string
  tenantId: string
  executionId: string
  runId: string
  projectId: string
  issueIds: string[]
  capabilities: string[] | null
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
      issueIds: params.issueIds,
      capabilities: capabilities ?? Prisma.DbNull,
    },
  })
  return row as DelegationTokenRow
}

export async function retrieveDelegationTokenByHash(
  tenantId: string,
  tokenHash: string
): Promise<DelegationTokenRow | null> {
  const row = await prisma.delegationToken.findFirst({
    where: { tenantId, tokenHash },
  })
  return row as DelegationTokenRow | null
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
  const result = await prisma.delegationToken.deleteMany({
    where: { tenantId, expiresAt: { lte: now } },
  })
  return result.count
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
  const existing = await prisma.delegationToken.findFirst({
    where: { id, tenantId },
  })
  if (!existing) return null
  if (existing.revokedAt !== null) return existing as DelegationTokenRow
  const row = await prisma.delegationToken.update({
    where: { id },
    data: { revokedAt },
  })
  return row as DelegationTokenRow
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

export async function createExecution(params: {
  id: string
  tenantId: string
  runId: string
  stepId: string | null
  briefId: string | null
  parentExecutionId: string | null
  delegationDepth: number
  sourceRef: string | null
  harnessSessionId: string | null
  role: string
  modelProviderKey?: string | null
  gatewayProviderKey?: string | null
  harnessKey: string | null
  harnessVersion: string | null
  routeKey: string | null
  rawProfile: string | null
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
  status: string
  startedAt: bigint | null
  createdAt: bigint
  updatedAt: bigint
  event?: {
    id: string
    eventType: string
    actorType: string
    actorUserId?: string | null
    actorExecutionId?: string | null
    metadata?: Prisma.InputJsonObject | null
    occurredAt: bigint
  } | null
}): Promise<ExecutionRow | null> {
  return withRunTransaction(params.tenantId, params.runId, async (tx, run) => {
    if (isTerminalRunStatus(run.status)) return null
    const { event, ...data } = params
    const row = await tx.execution.create({ data })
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
  })
}

export type ExecutionUpdate = {
  modelProviderKey?: string | null
  gatewayProviderKey?: string | null
  harnessKey?: string | null
  modelKey?: string | null
  reasoningEffort?: string | null
  status?: string
  briefContentHash?: string | null
  harnessSessionId?: string | null
  harnessVersion?: string | null
  controllerHarnessKey?: string | null
  routeKey?: string | null
  rawProfile?: string | null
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

export async function upsertExecutionUsage(
  params: ExecutionUsageInput & {
    id: string
    tenantId: string
    executionId: string
    createdAt: bigint
    updatedAt: bigint
  }
): Promise<void> {
  const { id, createdAt, metadata: rawMetadata, ...update } = params
  const metadata = rawMetadata as Prisma.InputJsonValue | undefined
  await prisma.executionUsage.upsert({
    where: { executionId: params.executionId },
    create: {
      id,
      tenantId: params.tenantId,
      executionId: params.executionId,
      inputTokens: params.inputTokens ?? null,
      cachedInputTokens: params.cachedInputTokens ?? null,
      outputTokens: params.outputTokens ?? null,
      reasoningTokens: params.reasoningTokens ?? null,
      cacheWrites: params.cacheWrites,
      cacheReads: params.cacheReads,
      requestCount: params.requestCount,
      metadata,
      durationMs: params.durationMs ?? null,
      reportedCost: params.reportedCost ?? null,
      reportedCurrency: params.reportedCurrency ?? null,
      createdAt,
      updatedAt: params.updatedAt,
    },
    update: {
      ...update,
      metadata,
      executionId: params.executionId,
      updatedAt: params.updatedAt,
    },
  })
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

export async function touchExecutionPresence(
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
            data: { status: 'completed', updatedAt: data.updatedAt },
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

export async function createCheck(params: {
  id: string
  tenantId: string
  runId: string
  stepId: string | null
  briefId: string | null
  executionId: string | null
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
  createdAt: bigint
  updatedAt: bigint
}): Promise<VerificationRow | null> {
  return withRunTransaction(params.tenantId, params.runId, async (tx) =>
    tx.verification.create({ data: params })
  )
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
    updatedAt: bigint
  }
): Promise<VerificationRow | null> {
  const check = await prisma.verification.findFirst({
    where: { tenantId, id },
    select: { runId: true },
  })
  if (!check) return null
  return withRunTransaction(tenantId, check.runId, async (tx) => {
    const { summary, command, ...rest } = params
    return tx.verification.update({
      where: { tenantId, id },
      data: {
        ...rest,
        ...(summary !== undefined ? { summary: summary ?? '' } : {}),
        ...(command !== undefined ? { command: command ?? '' } : {}),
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
