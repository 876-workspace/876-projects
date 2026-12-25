import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'

const withIssues = {
  issues: { select: { issueId: true }, orderBy: { createdAt: 'asc' } },
} satisfies Prisma.PlanPhaseInclude

export type PlanPhaseRow = Prisma.PlanPhaseGetPayload<{
  include: typeof withIssues
}>
export type PhaseNoteRow = Prisma.PhaseNoteGetPayload<object>

export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === 'P2002'
  )
}

export function listPhases(
  tenantId: string,
  planId: string
): Promise<PlanPhaseRow[]> {
  return prisma.planPhase.findMany({
    where: { tenantId, planId },
    include: withIssues,
    orderBy: [{ position: 'asc' }, { number: 'asc' }],
  })
}

export function retrievePhase(
  tenantId: string,
  planId: string,
  phaseId: string
): Promise<PlanPhaseRow | null> {
  return prisma.planPhase.findFirst({
    where: { id: phaseId, tenantId, planId },
    include: withIssues,
  })
}

export async function maxPhaseNumber(
  tenantId: string,
  planId: string
): Promise<number> {
  const row = await prisma.planPhase.aggregate({
    where: { tenantId, planId },
    _max: { number: true },
  })
  return row._max.number ?? 0
}

export async function phaseNumberExists(
  tenantId: string,
  planId: string,
  number: number
): Promise<boolean> {
  return Boolean(
    await prisma.planPhase.findFirst({
      where: { tenantId, planId, number },
      select: { id: true },
    })
  )
}

export type PlanPhaseWriteResult<T> =
  | { status: 'ok'; row: T }
  | { status: 'completed-run' }

/**
 * Checks plan status and completed Run membership inside the write transaction
 * so a Run completing concurrently cannot race a phase or note write. A Plan
 * with a completed Run stays mutable while an open retry Run is active (D06).
 */
async function isPlanImmutableInTx(
  tx: Prisma.TransactionClient,
  tenantId: string,
  planId: string
): Promise<boolean> {
  const plan = await tx.plan.findFirst({
    where: { id: planId, tenantId },
    select: { status: true },
  })
  if (plan?.status === 'completed') return true
  const completedRun = await tx.run.findFirst({
    where: { tenantId, planId, status: 'completed' },
    select: { id: true },
  })
  if (!completedRun) return false
  const openRun = await tx.run.findFirst({
    where: {
      tenantId,
      planId,
      status: { notIn: ['completed', 'canceled', 'failed'] },
    },
    select: { id: true },
  })
  return !openRun
}

/** Issue ids that exist, are not deleted and belong to the project. */
export async function issueIdsInProject(
  tenantId: string,
  projectId: string,
  issueIds: string[]
): Promise<Set<string>> {
  if (issueIds.length === 0) return new Set()
  const rows = await prisma.issue.findMany({
    where: { tenantId, projectId, id: { in: issueIds }, deletedAt: null },
    select: { id: true },
  })
  return new Set(rows.map((row) => row.id))
}

export async function createPhase(params: {
  id: string
  tenantId: string
  projectId: string
  planId: string
  number: number
  title: string
  objectiveMarkdown: string
  status: string
  position: number
  createdByUserId: string | null
  createdByExecutionId: string | null
  issueIds: string[]
  createdAt: bigint
}): Promise<PlanPhaseWriteResult<PlanPhaseRow>> {
  const { issueIds, createdAt, ...data } = params
  return prisma.$transaction(async (tx) => {
    if (await isPlanImmutableInTx(tx, params.tenantId, params.planId)) {
      return { status: 'completed-run' } as const
    }
    const row = await tx.planPhase.create({
      data: {
        ...data,
        createdAt,
        updatedAt: createdAt,
        issues: {
          // The tenant comes from the phase through the composite key.
          create: issueIds.map((issueId) => ({
            issueId,
            createdAt,
          })),
        },
      },
      include: withIssues,
    })
    return { status: 'ok', row } as const
  })
}

export async function updatePhase(
  tenantId: string,
  planId: string,
  id: string,
  data: {
    title?: string
    objectiveMarkdown?: string
    status?: string
    position?: number
    updatedAt: bigint
  }
): Promise<PlanPhaseWriteResult<PlanPhaseRow>> {
  return prisma.$transaction(async (tx) => {
    if (await isPlanImmutableInTx(tx, tenantId, planId)) {
      return { status: 'completed-run' } as const
    }
    const row = await tx.planPhase.update({
      where: { id },
      data,
      include: withIssues,
    })
    return { status: 'ok', row } as const
  })
}

export async function replacePhaseIssues(
  tenantId: string,
  planId: string,
  phaseId: string,
  issueIds: string[],
  timestamp: bigint
): Promise<PlanPhaseWriteResult<PlanPhaseRow>> {
  return prisma.$transaction(async (tx) => {
    if (await isPlanImmutableInTx(tx, tenantId, planId)) {
      return { status: 'completed-run' } as const
    }
    await tx.planPhaseIssue.deleteMany({ where: { tenantId, phaseId } })
    if (issueIds.length > 0)
      await tx.planPhaseIssue.createMany({
        data: issueIds.map((issueId) => ({
          phaseId,
          issueId,
          tenantId,
          createdAt: timestamp,
        })),
      })
    const row = await tx.planPhase.update({
      where: { id: phaseId },
      data: { updatedAt: timestamp },
      include: withIssues,
    })
    return { status: 'ok', row } as const
  })
}

/** Adds the links a phase does not have yet and leaves the others as they are. */
export async function addPhaseIssues(
  tenantId: string,
  planId: string,
  phaseId: string,
  issueIds: string[],
  timestamp: bigint
): Promise<PlanPhaseWriteResult<PlanPhaseRow>> {
  return prisma.$transaction(async (tx) => {
    if (await isPlanImmutableInTx(tx, tenantId, planId)) {
      return { status: 'completed-run' } as const
    }
    await tx.planPhaseIssue.createMany({
      data: issueIds.map((issueId) => ({
        phaseId,
        issueId,
        tenantId,
        createdAt: timestamp,
      })),
      skipDuplicates: true,
    })
    const row = await tx.planPhase.update({
      where: { id: phaseId },
      data: { updatedAt: timestamp },
      include: withIssues,
    })
    return { status: 'ok', row } as const
  })
}

export async function createNote(params: {
  id: string
  tenantId: string
  planId: string
  phaseId: string
  briefId?: string | null
  briefRevisionId?: string | null
  briefRevision?: number | null
  kind: string
  bodyMarkdown: string
  issueId: string | null
  authorExecutionId: string | null
  authorUserId: string | null
  createdAt: bigint
}): Promise<
  | PlanPhaseWriteResult<PhaseNoteRow>
  | { status: 'invalid-brief' }
  | { status: 'invalid-revision' }
> {
  const { planId, ...data } = params
  return prisma.$transaction(async (tx) => {
    if (await isPlanImmutableInTx(tx, params.tenantId, planId)) {
      return { status: 'completed-run' } as const
    }
    let briefId = data.briefId ?? null
    let briefRevisionId = data.briefRevisionId ?? null
    let briefRevision = data.briefRevision ?? null
    const callerSuppliedRevision = briefRevision != null
    // A caller-named Brief must be a Brief of this phase; a named revision
    // must be a revision of that Brief. Nothing is trusted from the body.
    if (briefId) {
      const named = await tx.brief.findFirst({
        where: {
          tenantId: params.tenantId,
          id: briefId,
          phaseId: params.phaseId,
        },
        select: { id: true },
      })
      if (!named) return { status: 'invalid-brief' } as const
    }
    if (briefRevisionId) {
      const named = briefId
        ? await tx.briefRevision.findFirst({
            where: { tenantId: params.tenantId, id: briefRevisionId, briefId },
            select: { revision: true },
          })
        : null
      if (!named) return { status: 'invalid-revision' } as const
      if (briefRevision != null && briefRevision !== named.revision)
        return { status: 'invalid-revision' } as const
      briefRevision = named.revision
    } else if (briefId && briefRevision != null) {
      const named = await tx.briefRevision.findFirst({
        where: { tenantId: params.tenantId, briefId, revision: briefRevision },
        select: { id: true },
      })
      if (!named) return { status: 'invalid-revision' } as const
      briefRevisionId = named.id
    }
    if (!briefId) {
      const brief = await tx.brief.findFirst({
        where: { tenantId: params.tenantId, phaseId: params.phaseId, parentBriefId: null },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { id: true, currentRevision: true },
      })
      if (brief) {
        briefId = brief.id
        if (briefRevision == null) briefRevision = brief.currentRevision
      }
    }
    if (briefId && !briefRevisionId) {
      const brief =
        briefRevision == null
          ? await tx.brief.findFirst({
              where: { tenantId: params.tenantId, id: briefId },
              select: { currentRevision: true },
            })
          : null
      const revNum = briefRevision ?? brief?.currentRevision ?? null
      if (revNum != null) {
        briefRevision = revNum
        const rev = await tx.briefRevision.findFirst({
          where: { tenantId: params.tenantId, briefId, revision: revNum },
          select: { id: true },
        })
        if (!rev && callerSuppliedRevision) {
          return { status: 'invalid-revision' } as const
        }
        briefRevisionId = rev?.id ?? null
      }
    } else if (!briefId && callerSuppliedRevision) {
      return { status: 'invalid-revision' } as const
    }
    const row = await tx.phaseNote.create({
      data: {
        ...data,
        briefId,
        briefRevisionId,
        briefRevision,
      },
    })
    return { status: 'ok', row } as const
  })
}

/**
 * Marks a blocker note resolved inside a write transaction that checks plan
 * mutability (S8). Only a `blocker` of this phase can be resolved, and
 * resolving twice keeps the first time.
 */
export async function resolveBlockerNote(params: {
  tenantId: string
  planId: string
  phaseId: string
  noteId: string
  at: bigint
}): Promise<'resolved' | 'not-found' | 'not-a-blocker' | 'completed-run'> {
  return prisma.$transaction(async (tx) => {
    if (await isPlanImmutableInTx(tx, params.tenantId, params.planId)) {
      return 'completed-run' as const
    }
    const note = await tx.phaseNote.findFirst({
      where: {
        tenantId: params.tenantId,
        id: params.noteId,
        phaseId: params.phaseId,
      },
      select: { id: true, kind: true, resolvedAt: true },
    })
    if (!note) return 'not-found' as const
    if (note.kind !== 'blocker') return 'not-a-blocker' as const
    if (note.resolvedAt === null) {
      await tx.phaseNote.updateMany({
        where: { tenantId: params.tenantId, id: note.id, resolvedAt: null },
        data: { resolvedAt: params.at },
      })
    }
    return 'resolved' as const
  })
}

export function listNotes(
  tenantId: string,
  phaseId: string,
  limit: number
): Promise<PhaseNoteRow[]> {
  return prisma.phaseNote.findMany({
    where: { tenantId, phaseId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit,
  })
}

/** Brief counts per Phase and status, for Phase progress. */
export async function countBriefsByPhase(
  tenantId: string,
  phaseIds: string[]
): Promise<Map<string, { status: string; count: number }[]>> {
  const byPhase = new Map<string, { status: string; count: number }[]>()
  if (phaseIds.length === 0) return byPhase
  const grouped = await prisma.brief.groupBy({
    by: ['phaseId', 'status'],
    where: { tenantId, phaseId: { in: phaseIds } },
    _count: { _all: true },
  })
  for (const entry of grouped) {
    if (!entry.phaseId) continue
    const list = byPhase.get(entry.phaseId) ?? []
    list.push({ status: entry.status, count: entry._count._all })
    byPhase.set(entry.phaseId, list)
  }
  return byPhase
}
