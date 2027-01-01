import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { TERMINAL_RUN_STATUSES } from './delivery.lifecycle.js'

/** Reads and locks behind an approval of a Goal or a Plan. */

export type ApprovalTarget = { planId: string } | { goalId: string }

export type ApprovalDb = Prisma.TransactionClient | typeof prisma

export type ApprovalRow = Prisma.DeliveryApprovalGetPayload<object>

const DECISION_SELECT = {
  id: true,
  runId: true,
  planId: true,
  phaseId: true,
  stepId: true,
  number: true,
  title: true,
  kind: true,
  status: true,
  bodyMarkdown: true,
  provenance: true,
  currentRevision: true,
  acceptedVia: true,
  approvalId: true,
  acceptedRevision: true,
  createdAt: true,
} satisfies Prisma.DecisionSelect

export type ApprovalDecisionRow = Prisma.DecisionGetPayload<{
  select: typeof DECISION_SELECT
}>

export function targetWhere(
  target: ApprovalTarget
): { planId: string } | { goalId: string } {
  return 'planId' in target
    ? { planId: target.planId }
    : { goalId: target.goalId }
}

export function findPlanTarget(
  tenantId: string,
  planId: string,
  db: ApprovalDb = prisma
) {
  return db.plan.findFirst({
    where: { tenantId, id: planId },
    select: {
      id: true,
      projectId: true,
      status: true,
      currentRevisionId: true,
    },
  })
}

export function findGoalTarget(
  tenantId: string,
  goalId: string,
  db: ApprovalDb = prisma
) {
  return db.goal.findFirst({
    where: { tenantId, id: goalId },
    select: { id: true, projectId: true, status: true, deletedAt: true },
  })
}

/** The Plans a Goal covers. */
export async function listGoalPlanIds(
  tenantId: string,
  goalId: string,
  db: ApprovalDb = prisma
): Promise<string[]> {
  const links = await db.planAssociation.findMany({
    where: { tenantId, targetType: 'goal', targetId: goalId },
    select: { planId: true },
    orderBy: { planId: 'asc' },
  })
  return [...new Set(links.map((link) => link.planId))]
}

export async function listPlanGoalIds(
  tenantId: string,
  planId: string,
  db: ApprovalDb = prisma
): Promise<string[]> {
  const links = await db.planAssociation.findMany({
    where: { tenantId, planId, targetType: 'goal' },
    select: { targetId: true },
  })
  return [...new Set(links.map((link) => link.targetId))]
}

/** Runs of these Plans that have not ended. */
export async function listOpenPlanRuns(
  tenantId: string,
  planIds: readonly string[],
  db: ApprovalDb = prisma
) {
  const links = await db.planAssociation.findMany({
    where: { tenantId, planId: { in: [...planIds] }, targetType: 'run' },
    select: { targetId: true },
  })
  return db.run.findMany({
    where: {
      tenantId,
      status: { notIn: [...TERMINAL_RUN_STATUSES] },
      OR: [
        { planId: { in: [...planIds] } },
        { id: { in: links.map((link) => link.targetId) } },
      ],
    },
    select: { id: true, projectId: true, issueId: true },
    orderBy: { id: 'asc' },
  })
}

/** Every Decision of these Plans, their phases and their open Runs. */
export async function listPlanScopeDecisions(
  tenantId: string,
  planIds: readonly string[],
  db: ApprovalDb = prisma
): Promise<ApprovalDecisionRow[]> {
  if (planIds.length === 0) return []
  const [phases, runs] = await Promise.all([
    db.planPhase.findMany({
      where: { tenantId, planId: { in: [...planIds] } },
      select: { id: true },
    }),
    listOpenPlanRuns(tenantId, planIds, db),
  ])
  return db.decision.findMany({
    where: {
      tenantId,
      OR: [
        { planId: { in: [...planIds] } },
        { phaseId: { in: phases.map((phase) => phase.id) } },
        { runId: { in: runs.map((run) => run.id) } },
      ],
    },
    select: DECISION_SELECT,
    orderBy: [{ number: 'asc' }, { id: 'asc' }],
  })
}

/** Decisions whose text Git owns; their status changes in the file. */
export async function listGitOwnedDecisionIds(
  tenantId: string,
  decisionIds: readonly string[],
  db: ApprovalDb = prisma
): Promise<Set<string>> {
  const sources = await db.knowledgeSource.findMany({
    where: {
      tenantId,
      recordType: 'decision',
      recordId: { in: [...decisionIds] },
    },
    select: { recordId: true },
  })
  return new Set(
    sources.flatMap((source) => (source.recordId ? [source.recordId] : []))
  )
}

/**
 * Row locks for one approval: the target first, then its Plans, so that two
 * approvals of one target and the end of that target wait for each other.
 */
export async function lockApprovalTarget(
  tx: Prisma.TransactionClient,
  tenantId: string,
  target: ApprovalTarget,
  planIds: readonly string[]
): Promise<void> {
  if ('goalId' in target)
    await tx.$queryRaw`SELECT id FROM projects_goals WHERE tenant_id = ${tenantId} AND id = ${target.goalId} FOR UPDATE`
  for (const planId of [...planIds].sort())
    await tx.$queryRaw`SELECT id FROM projects_plans WHERE tenant_id = ${tenantId} AND id = ${planId} FOR UPDATE`
}

export async function lockDecisions(
  tx: Prisma.TransactionClient,
  tenantId: string,
  decisionIds: readonly string[]
): Promise<void> {
  if (decisionIds.length === 0) return
  await tx.$queryRaw`SELECT id FROM projects_decisions WHERE tenant_id = ${tenantId} AND id IN (${Prisma.join([...decisionIds])}) ORDER BY id FOR UPDATE`
}

export function findActiveApproval(
  tenantId: string,
  target: ApprovalTarget,
  db: ApprovalDb = prisma
) {
  return db.deliveryApproval.findFirst({
    where: { tenantId, ...targetWhere(target), endedAt: null },
  })
}

export function findApproval(
  tenantId: string,
  approvalId: string,
  db: ApprovalDb = prisma
) {
  return db.deliveryApproval.findFirst({
    where: { tenantId, id: approvalId },
  })
}

export function listApprovals(
  tenantId: string,
  target: ApprovalTarget,
  limit: number,
  db: ApprovalDb = prisma
) {
  return db.deliveryApproval.findMany({
    where: { tenantId, ...targetWhere(target) },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit,
  })
}

/** The Decisions that each approval accepted, with the approved revision. */
export function listApprovedDecisions(
  tenantId: string,
  approvalIds: readonly string[],
  db: ApprovalDb = prisma
) {
  return db.decision.findMany({
    where: { tenantId, approvalId: { in: [...approvalIds] } },
    select: {
      id: true,
      approvalId: true,
      number: true,
      title: true,
      acceptedRevision: true,
    },
    orderBy: [{ number: 'asc' }, { id: 'asc' }],
  })
}
