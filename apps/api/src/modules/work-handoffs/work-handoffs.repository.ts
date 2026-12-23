import type { WorkHandoffStatus } from '@876/projects/contracts'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'

/** Items that still hold their Brief; the partial unique index uses the same list. */
export const OPEN_ITEM_STATUSES = ['waiting', 'working', 'blocked']

const handoffInclude = {
  project: { select: { key: true } },
  items: {
    orderBy: { position: 'asc' },
    include: {
      brief: { select: { key: true, title: true } },
      issue: { select: { identifier: true } },
    },
  },
} satisfies Prisma.WorkHandoffInclude

export type WorkHandoffRow = Prisma.WorkHandoffGetPayload<{
  include: typeof handoffInclude
}>

const briefSelect = {
  id: true,
  key: true,
  title: true,
  status: true,
  closedAt: true,
  runId: true,
  run: {
    select: {
      projectId: true,
      issueId: true,
      plan: { select: { id: true, title: true } },
    },
  },
  phase: {
    select: {
      projectId: true,
      plan: { select: { id: true, title: true } },
      // Links carry no position of their own: the order they were added is the
      // order plans show them in, and the Issue number settles a tie.
      issues: {
        where: { issue: { deletedAt: null } },
        orderBy: [{ createdAt: 'asc' }, { issue: { number: 'asc' } }],
        select: { issueId: true },
      },
    },
  },
} satisfies Prisma.BriefSelect

export type HandoffBriefRow = Prisma.BriefGetPayload<{
  select: typeof briefSelect
}>

export function withTransaction<T>(
  operation: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  return prisma.$transaction(operation, { maxWait: 10_000, timeout: 30_000 })
}

export function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  )
}

export function listBriefs(
  tx: Prisma.TransactionClient,
  tenantId: string,
  briefIds: string[]
): Promise<HandoffBriefRow[]> {
  return tx.brief.findMany({
    where: { tenantId, id: { in: briefIds } },
    select: briefSelect,
  })
}

/** The project of the first Brief, for the route guard. */
export async function findBriefProjectId(
  tenantId: string,
  briefId: string
): Promise<string | null> {
  const brief = await prisma.brief.findFirst({
    where: { tenantId, id: briefId },
    select: {
      run: { select: { projectId: true } },
      phase: { select: { projectId: true } },
    },
  })
  return brief?.run?.projectId ?? brief?.phase?.projectId ?? null
}

/** The project of a handoff, for route guards. */
export async function findHandoffProjectId(
  tenantId: string,
  handoffId: string
): Promise<string | null> {
  const row = await prisma.workHandoff.findFirst({
    where: { tenantId, id: handoffId },
    select: { projectId: true },
  })
  return row?.projectId ?? null
}

export async function executionExists(
  tx: Prisma.TransactionClient,
  tenantId: string,
  executionId: string
): Promise<boolean> {
  const row = await tx.execution.findFirst({
    where: { tenantId, id: executionId },
    select: { id: true },
  })
  return row !== null
}

/** An open item that already holds one of these Briefs, with the agent that has it. */
export function findOpenItem(
  tenantId: string,
  briefIds: string[],
  tx: Prisma.TransactionClient = prisma
) {
  return tx.workHandoffItem.findFirst({
    where: {
      tenantId,
      briefId: { in: briefIds },
      status: { in: OPEN_ITEM_STATUSES },
    },
    orderBy: [{ createdAt: 'asc' }, { position: 'asc' }],
    select: {
      brief: { select: { key: true } },
      handoff: { select: { harnessKey: true } },
    },
  })
}

export function createHandoff(
  tx: Prisma.TransactionClient,
  handoff: Omit<Prisma.WorkHandoffUncheckedCreateInput, 'items'>,
  items: Prisma.WorkHandoffItemCreateManyHandoffInput[]
): Promise<WorkHandoffRow> {
  return tx.workHandoff.create({
    data: {
      ...handoff,
      items: { createMany: { data: items } },
    },
    include: handoffInclude,
  })
}

export function retrieveHandoff(
  tenantId: string,
  handoffId: string,
  tx: Prisma.TransactionClient = prisma
): Promise<WorkHandoffRow | null> {
  return tx.workHandoff.findFirst({
    where: { tenantId, id: handoffId },
    include: handoffInclude,
  })
}

export function listHandoffs(
  tenantId: string,
  query: {
    state: WorkHandoffStatus | 'all'
    projectId?: string
    /** Unix seconds: leaves out handoffs that closed before this. */
    closedAfter?: number
    limit: number
  },
  readableProjectIds?: ReadonlySet<string>
): Promise<WorkHandoffRow[]> {
  return prisma.workHandoff.findMany({
    where: {
      tenantId,
      ...(query.state === 'all' ? {} : { status: query.state }),
      AND: [
        query.projectId ? { projectId: query.projectId } : {},
        query.closedAfter === undefined
          ? {}
          : {
              OR: [
                { closedAt: null },
                { closedAt: { gte: BigInt(query.closedAfter) } },
              ],
            },
        readableProjectIds
          ? { projectId: { in: [...readableProjectIds] } }
          : {},
      ],
    },
    include: handoffInclude,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1,
  })
}

/** Serializes every change of one handoff: requests, key changes and closing. */
export async function lockHandoff(
  tx: Prisma.TransactionClient,
  tenantId: string,
  handoffId: string
): Promise<WorkHandoffRow | null> {
  const locked = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT id FROM projects_work_handoffs
    WHERE tenant_id = ${tenantId} AND id = ${handoffId} FOR UPDATE
  `)
  return locked.length ? retrieveHandoff(tenantId, handoffId, tx) : null
}

export function updateHandoff(
  tx: Prisma.TransactionClient,
  tenantId: string,
  handoffId: string,
  data: Prisma.WorkHandoffUncheckedUpdateInput
): Promise<WorkHandoffRow> {
  return tx.workHandoff.update({
    where: { tenantId_id: { tenantId, id: handoffId } },
    data,
    include: handoffInclude,
  })
}

/**
 * Locks the sessions of these items: their Runs, then the sessions, in the
 * order every other writer uses. Always before the items themselves, because a
 * Run that closes changes its sessions first and their items after.
 */
export async function lockSessions(
  tx: Prisma.TransactionClient,
  tenantId: string,
  executionIds: string[]
): Promise<void> {
  if (!executionIds.length) return
  await tx.$queryRaw(Prisma.sql`
    SELECT id FROM projects_runs
    WHERE tenant_id = ${tenantId} AND id IN (
      SELECT run_id FROM projects_executions
      WHERE tenant_id = ${tenantId} AND id IN (${Prisma.join(executionIds)})
    )
    ORDER BY id FOR UPDATE
  `)
  await tx.$queryRaw(Prisma.sql`
    SELECT id FROM projects_executions
    WHERE tenant_id = ${tenantId} AND id IN (${Prisma.join(executionIds)})
    ORDER BY id FOR UPDATE
  `)
}

/** Releases the items an agent has not finished and returns their Executions. */
export async function releaseOpenItems(
  tx: Prisma.TransactionClient,
  tenantId: string,
  handoffId: string,
  timestamp: bigint
): Promise<string[]> {
  const released = await tx.workHandoffItem.updateManyAndReturn({
    where: { tenantId, handoffId, status: { in: OPEN_ITEM_STATUSES } },
    data: { status: 'released', updatedAt: timestamp },
    select: { executionId: true },
  })
  return released.flatMap(({ executionId }) => executionId ?? [])
}
