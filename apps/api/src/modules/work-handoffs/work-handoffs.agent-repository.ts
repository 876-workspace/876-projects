import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { skipOpenTodos } from '../delivery/delivery.open-todos.js'

/** What the key check reads. The hash is unique across organizations. */
export function findHandoffByKeyHash(keyHash: string) {
  return prisma.workHandoff.findUnique({
    where: { keyHash },
    select: {
      id: true,
      tenantId: true,
      status: true,
      closeReason: true,
      closedAt: true,
      keyHash: true,
      keyExpiresAt: true,
      keyRevokedAt: true,
      tenant: { select: { organizationId: true } },
    },
  })
}

/**
 * Counts one request in a single statement, so that requests that arrive
 * together are all counted. A refused request is not a contact.
 */
export async function countAgentRequest(
  tenantId: string,
  handoffId: string,
  timestamp: bigint,
  limit: { requests: number; seconds: number }
): Promise<{ allowed: boolean; windowAt: bigint }> {
  const inWindow = Prisma.sql`COALESCE(rate_window_at > ${timestamp - BigInt(limit.seconds)}, FALSE)`
  const [row] = await prisma.$queryRaw<
    { rate_count: number; rate_window_at: bigint }[]
  >(Prisma.sql`
    UPDATE projects_work_handoffs SET
      rate_count = CASE WHEN ${inWindow}
        THEN LEAST(rate_count + 1, ${limit.requests + 1}) ELSE 1 END,
      rate_window_at = CASE WHEN ${inWindow}
        THEN rate_window_at ELSE ${timestamp} END,
      last_contact_at = CASE WHEN ${inWindow} AND rate_count >= ${limit.requests}
        THEN last_contact_at ELSE ${timestamp} END
    WHERE tenant_id = ${tenantId} AND id = ${handoffId}
    RETURNING rate_count, rate_window_at
  `)
  if (!row) return { allowed: false, windowAt: timestamp }
  return {
    allowed: row.rate_count <= limit.requests,
    windowAt: row.rate_window_at,
  }
}

const itemSelect = {
  id: true,
  position: true,
  status: true,
  executionId: true,
  issueId: true,
  briefId: true,
  pullRequestUrl: true,
  brief: {
    select: {
      phase: {
        select: {
          issues: {
            where: { issue: { deletedAt: null } },
            orderBy: [{ createdAt: 'asc' }, { issue: { number: 'asc' } }],
            take: 1,
            select: { issueId: true },
          },
        },
      },
    },
  },
  handoff: {
    select: { harnessKey: true, model: true, createdByUserId: true },
  },
} satisfies Prisma.WorkHandoffItemSelect

export type HandoffItemRow = Prisma.WorkHandoffItemGetPayload<{
  select: typeof itemSelect
}>

/** One item, with the Issue its Brief's phase names now as `issueId`. */
export async function findItem(
  tenantId: string,
  handoffId: string,
  position: number,
  tx: Prisma.TransactionClient = prisma
): Promise<HandoffItemRow | null> {
  const row = await tx.workHandoffItem.findFirst({
    where: { tenantId, handoffId, position },
    select: itemSelect,
  })
  return (
    row && {
      ...row,
      issueId: row.brief.phase?.issues[0]?.issueId ?? row.issueId,
    }
  )
}

export async function updateItem(
  tx: Prisma.TransactionClient,
  tenantId: string,
  itemId: string,
  data: Prisma.WorkHandoffItemUncheckedUpdateInput
): Promise<void> {
  await tx.workHandoffItem.update({
    where: { tenantId_id: { tenantId, id: itemId } },
    data,
  })
}

/** The binding that marks a session as a cloud agent's: nothing of it is observed. */
export async function createHandoffBinding(
  tx: Prisma.TransactionClient,
  binding: {
    tenantId: string
    executionId: string
    provider: string
    harness: string
    model: string | null
    timestamp: bigint
  }
): Promise<void> {
  const { timestamp, ...rest } = binding
  await tx.executionRuntimeBinding.create({
    data: {
      ...rest,
      authority: 'external',
      runtimeStatus: 'connected',
      runtimeUpdatedAt: timestamp,
    },
  })
}

/** The fields a session's own note writes. */
export async function recordActivity(
  tx: Prisma.TransactionClient,
  tenantId: string,
  executionId: string,
  timestamp: bigint,
  note?: string
): Promise<void> {
  await tx.execution.updateMany({
    where: { tenantId, id: executionId },
    data: {
      ...(note === undefined ? {} : { sessionNote: note }),
      lastServerActivityAt: timestamp,
      lastSessionUpdateAt: timestamp,
      updatedAt: timestamp,
    },
  })
}

/** Ends the session as its latest report says. An earlier end time is kept. */
export async function endExecution(
  tx: Prisma.TransactionClient,
  tenantId: string,
  executionId: string,
  outcome: { status: string; sessionOutcome: string },
  timestamp: bigint
): Promise<void> {
  await tx.execution.updateMany({
    where: { tenantId, id: executionId, finishedAt: null },
    data: { finishedAt: timestamp },
  })
  await tx.execution.updateMany({
    where: { tenantId, id: executionId },
    data: { ...outcome, terminationReason: null, updatedAt: timestamp },
  })
  await skipOpenTodos(tx, tenantId, [executionId], timestamp)
  await tx.executionRuntimeBinding.updateMany({
    where: { tenantId, executionId },
    data: {
      runtimeStatus: 'exited',
      runtimeUpdatedAt: timestamp,
      terminationReason: null,
    },
  })
}

export function latestFinalReport(
  tx: Prisma.TransactionClient,
  tenantId: string,
  executionId: string
) {
  return tx.executionReport.findFirst({
    where: { tenantId, executionId, status: 'final' },
    orderBy: { sequence: 'desc' },
    select: { id: true, sourceRef: true, result: true },
  })
}

export function countReportsBySource(
  tx: Prisma.TransactionClient,
  tenantId: string,
  executionId: string,
  sourceRef: string
): Promise<number> {
  return tx.executionReport.count({
    where: { tenantId, executionId, sourceRef: { startsWith: sourceRef } },
  })
}

export function retrieveBriefText(tenantId: string, briefId: string) {
  return prisma.brief.findFirst({
    where: { tenantId, id: briefId },
    select: { title: true, bodyMarkdown: true },
  })
}

/** The Decisions of the handoff's plan that still stand, in their own order. */
export async function listPlanDecisions(tenantId: string, handoffId: string) {
  const handoff = await prisma.workHandoff.findFirst({
    where: { tenantId, id: handoffId },
    select: { planId: true },
  })
  if (!handoff?.planId) return []
  return prisma.decision.findMany({
    where: {
      tenantId,
      status: { not: 'superseded' },
      OR: [
        { planId: handoff.planId },
        { phase: { is: { planId: handoff.planId } } },
      ],
    },
    orderBy: [
      { number: { sort: 'asc', nulls: 'last' } },
      { createdAt: 'asc' },
      { id: 'asc' },
    ],
    select: {
      number: true,
      title: true,
      status: true,
      bodyMarkdown: true,
      consequencesMarkdown: true,
    },
  })
}

/** Open handoffs whose key stopped working at or before `cutoff`, oldest first. */
export function listExpiredHandoffs(cutoff: bigint, limit: number) {
  return prisma.workHandoff.findMany({
    where: {
      status: 'open',
      keyHash: { not: null },
      keyExpiresAt: { lte: cutoff },
    },
    orderBy: [{ keyExpiresAt: 'asc' }, { id: 'asc' }],
    take: limit,
    select: { id: true, tenantId: true },
  })
}
