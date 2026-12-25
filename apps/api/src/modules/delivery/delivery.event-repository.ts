import type { ActivityFilter } from '@876/projects/activity-kinds'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'

export type DeliveryEventRow = {
  id: string
  tenantId: string
  projectId: string
  issueId: string
  runId: string
  subjectType: string
  subjectId: string
  stepId: string | null
  briefId: string | null
  executionId: string | null
  reportId: string | null
  eventType: string
  actorType: string
  actorUserId: string | null
  actorExecutionId: string | null
  metadata: Prisma.InputJsonObject | null
  occurredAt: bigint
  createdAt: bigint
}

export type DeliveryEventInsert = Omit<DeliveryEventRow, 'id' | 'createdAt'> & {
  id: string
  createdAt: bigint
}

export type DeliveryEventDraft = {
  subjectType: string
  subjectId: string
  stepId?: string | null
  briefId?: string | null
  executionId?: string | null
  reportId?: string | null
  eventType: string
  actorType: string
  actorUserId?: string | null
  actorExecutionId?: string | null
  metadata?: Prisma.InputJsonObject | null
  occurredAt: bigint
}

export function deliveryEventData(
  tenantId: string,
  projectId: string,
  issueId: string,
  runId: string,
  id: string,
  draft: DeliveryEventDraft
): DeliveryEventInsert {
  return {
    id,
    tenantId,
    projectId,
    issueId,
    runId,
    subjectType: draft.subjectType,
    subjectId: draft.subjectId,
    stepId: draft.stepId ?? null,
    briefId: draft.briefId ?? null,
    executionId: draft.executionId ?? null,
    reportId: draft.reportId ?? null,
    eventType: draft.eventType,
    actorType: draft.actorType,
    actorUserId: draft.actorUserId ?? null,
    actorExecutionId: draft.actorExecutionId ?? null,
    metadata: draft.metadata ?? null,
    occurredAt: draft.occurredAt,
    createdAt: draft.occurredAt,
  }
}

/** Prisma stores an absent `metadata` as NULL and rejects a literal `null` for a Json column. */
export function deliveryEventCreateInput(
  event: DeliveryEventInsert
): Prisma.DeliveryEventUncheckedCreateInput {
  return { ...event, metadata: event.metadata ?? undefined }
}

export async function createDeliveryEvent(
  params: DeliveryEventInsert,
  tx: Prisma.TransactionClient = prisma
): Promise<DeliveryEventRow> {
  const row = await tx.deliveryEvent.create({
    data: deliveryEventCreateInput(params),
  })
  return row as DeliveryEventRow
}

export async function listExecutionStageEvents(
  tx: Prisma.TransactionClient,
  tenantId: string,
  executionIds: string[]
) {
  const rows = await tx.deliveryEvent.findMany({
    where: {
      tenantId,
      executionId: { in: executionIds },
      eventType: 'execution.stage-changed',
    },
    select: { executionId: true, metadata: true, occurredAt: true },
  })
  return rows.sort((a, b) => {
    const sequence = (metadata: typeof a.metadata) =>
      metadata &&
      typeof metadata === 'object' &&
      !Array.isArray(metadata) &&
      typeof metadata.sequence === 'number'
        ? metadata.sequence
        : 0
    return sequence(a.metadata) - sequence(b.metadata)
  })
}

export function countExecutionStageEvents(
  tx: Prisma.TransactionClient,
  tenantId: string,
  executionId: string
) {
  return tx.deliveryEvent.count({
    where: { tenantId, executionId, eventType: 'execution.stage-changed' },
  })
}

export async function retrieveDeliveryEvent(
  tenantId: string,
  id: string
): Promise<DeliveryEventRow | null> {
  const row = await prisma.deliveryEvent.findFirst({
    where: { tenantId, id },
  })
  return row as DeliveryEventRow | null
}

export async function listEventsByRun(
  tenantId: string,
  runId: string,
  query: {
    limit: number
    startingAfter?: string
    kind?: ActivityFilter
    actor?: string
  }
): Promise<DeliveryEventRow[]> {
  // A Run has no comments of its own.
  if (query.kind === 'comments') return []
  let cursor: { occurredAt: bigint; id: string } | null = null
  if (query.startingAfter) {
    const anchor = await prisma.deliveryEvent.findFirst({
      where: { tenantId, runId, id: query.startingAfter },
      select: { occurredAt: true, id: true },
    })
    if (anchor) cursor = anchor as { occurredAt: bigint; id: string }
  }
  const rows = await prisma.deliveryEvent.findMany({
    where: {
      tenantId,
      runId,
      AND: [
        cursor
          ? {
              OR: [
                { occurredAt: { lt: cursor.occurredAt } },
                { occurredAt: cursor.occurredAt, id: { lt: cursor.id } },
              ],
            }
          : {},
        query.kind === 'agents'
          ? {
              OR: [
                { actorType: 'execution' },
                { actorExecutionId: { not: null } },
              ],
            }
          : {},
        query.actor
          ? {
              OR: [
                { actorUserId: query.actor },
                { actorExecutionId: query.actor },
              ],
            }
          : {},
      ],
    },
    orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1,
  })
  return rows as DeliveryEventRow[]
}
