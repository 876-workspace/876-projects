import { resolvePlanById } from '../plans/index.js'
import { prisma } from '../../db/index.js'
import {
  phaseDecisionsWhere,
  wholePlanDecisionsWhere,
} from './delivery.decision-where.js'

/**
 * Bounded reads that let a successor pick up a Plan or phase from stored
 * records alone. Every list takes an explicit limit.
 */

const phaseWithIssues = {
  issues: { select: { issueId: true }, orderBy: { createdAt: 'asc' } },
} as const

const executionSelect = {
  id: true,
  runId: true,
  briefId: true,
  role: true,
  harnessKey: true,
  status: true,
  sessionTitle: true,
  sessionOutcome: true,
  terminationReason: true,
  reportSummary: true,
  accepted: true,
  startedAt: true,
  finishedAt: true,
  createdAt: true,
  brief: { select: { id: true, title: true, phaseId: true } },
} as const

/** Plan rows are read through the plans module, which owns those tables. */
export async function retrievePlan(tenantId: string, planId: string) {
  const plan = await resolvePlanById(tenantId, planId)
  return plan
    ? {
        id: plan.id,
        projectId: plan.projectId,
        title: plan.title,
        summary: plan.summary,
      }
    : null
}

export function retrievePhase(tenantId: string, phaseId: string) {
  return prisma.planPhase.findFirst({
    where: { id: phaseId, tenantId },
    include: phaseWithIssues,
  })
}

export function listPlanPhases(
  tenantId: string,
  planId: string,
  limit: number
) {
  return prisma.planPhase.findMany({
    where: { tenantId, planId },
    include: phaseWithIssues,
    orderBy: [{ position: 'asc' }, { number: 'asc' }],
    take: limit,
  })
}

export function listIssueSummaries(tenantId: string, issueIds: string[]) {
  if (issueIds.length === 0) return Promise.resolve([])
  return prisma.issue.findMany({
    where: { tenantId, id: { in: issueIds }, deletedAt: null },
    select: { id: true, identifier: true, title: true },
  })
}

export function listPhaseNotes(
  tenantId: string,
  phaseId: string,
  limit: number
) {
  return prisma.phaseNote.findMany({
    where: { tenantId, phaseId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit,
  })
}

export function latestPhaseCheckpoint(tenantId: string, phaseId: string) {
  return prisma.phaseNote.findFirst({
    where: {
      tenantId,
      phaseId,
      kind: { in: ['continuation', 'checkpoint'] },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  })
}

/** The Decisions of several phases in one read, with the phases each names. */
export function listPhaseDecisions(
  tenantId: string,
  projectId: string,
  phaseIds: readonly string[],
  limit: number
) {
  return prisma.decision.findMany({
    where: {
      tenantId,
      status: { not: 'superseded' },
      ...phaseDecisionsWhere(projectId, phaseIds),
    },
    include: {
      references: {
        where: { targetType: 'phase', targetId: { in: [...phaseIds] } },
        select: { targetId: true },
      },
    },
    orderBy: [{ number: 'asc' }, { createdAt: 'asc' }],
    take: limit,
  })
}

/** Run, Plan and phase scoped Decisions that apply to work on a phase. */
export function listApplicableDecisions(
  tenantId: string,
  scope: {
    projectId: string
    runId: string | null
    planId: string
    phaseId: string
  },
  limit: number
) {
  return prisma.decision.findMany({
    where: {
      tenantId,
      status: { not: 'superseded' },
      OR: [
        ...(scope.runId ? [{ runId: scope.runId }] : []),
        phaseDecisionsWhere(scope.projectId, scope.phaseId),
        { ...wholePlanDecisionsWhere(scope.planId), runId: null },
      ],
    },
    include: {
      references: {
        where: { targetType: 'phase', targetId: scope.phaseId },
        select: { id: true },
      },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit,
  })
}

/** Plan- and phase-scoped Decisions (no Run) for a Plan. */
export function listPlanDecisions(
  tenantId: string,
  scope: { projectId: string; planId: string; phaseId: string | null },
  limit: number
) {
  return prisma.decision.findMany({
    where: {
      tenantId,
      runId: null,
      status: { not: 'superseded' },
      ...(scope.phaseId
        ? {
            OR: [
              phaseDecisionsWhere(scope.projectId, scope.phaseId),
              wholePlanDecisionsWhere(scope.planId),
            ],
          }
        : { planId: scope.planId }),
    },
    // Only a read of one phase marks a Decision as that phase's.
    include: {
      references: {
        where: { targetType: 'phase', targetId: scope.phaseId ?? '' },
        select: { id: true },
      },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit,
  })
}

/** Executions that used a Brief with this phase, newest first. */
export function listPhaseExecutions(
  tenantId: string,
  phaseIds: string[],
  limit: number
) {
  return prisma.execution.findMany({
    where: { tenantId, brief: { phaseId: { in: phaseIds } } },
    select: executionSelect,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit,
  })
}

/** Completed Executions on the Plan that nobody has accepted yet. */
export function listUnacceptedExecutions(
  tenantId: string,
  planId: string,
  phaseIds: string[],
  limit: number
) {
  return prisma.execution.findMany({
    where: {
      tenantId,
      status: 'completed',
      accepted: false,
      OR: [{ brief: { phaseId: { in: phaseIds } } }, { run: { planId } }],
    },
    select: executionSelect,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit,
  })
}

export function listPhaseBriefHeads(tenantId: string, phaseIds: string[]) {
  return prisma.brief.findMany({
    where: { tenantId, phaseId: { in: phaseIds } },
    select: {
      id: true,
      title: true,
      status: true,
      phaseId: true,
      parentBriefId: true,
      runId: true,
      createdAt: true,
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  })
}

export function listCoordinators(
  tenantId: string,
  planId: string,
  limit: number
) {
  return prisma.planCoordinator.findMany({
    where: { tenantId, planId },
    orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
    take: limit,
  })
}

/** Ends the open coordinator row and opens one, atomically per Plan. */
export function claimCoordinator(params: {
  id: string
  tenantId: string
  planId: string
  executionId: string | null
  userId: string | null
  reason: string
  now: bigint
}) {
  const { now, ...data } = params
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM projects_plans WHERE tenant_id=${data.tenantId} AND id=${data.planId} FOR UPDATE`
    await tx.planCoordinator.updateMany({
      where: { tenantId: data.tenantId, planId: data.planId, endedAt: null },
      data: { endedAt: now },
    })
    return tx.planCoordinator.create({ data: { ...data, startedAt: now } })
  })
}

export function retrieveExecutionScope(tenantId: string, executionId: string) {
  return prisma.execution.findFirst({
    where: { id: executionId, tenantId },
    select: { id: true, run: { select: { projectId: true } } },
  })
}
