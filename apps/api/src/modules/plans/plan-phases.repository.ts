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
}): Promise<PlanPhaseRow> {
  const { issueIds, createdAt, ...data } = params
  return prisma.planPhase.create({
    data: {
      ...data,
      createdAt,
      updatedAt: createdAt,
      issues: {
        create: issueIds.map((issueId) => ({
          issueId,
          tenantId: params.tenantId,
          createdAt,
        })),
      },
    },
    include: withIssues,
  })
}

export function updatePhase(
  id: string,
  data: {
    title?: string
    objectiveMarkdown?: string
    status?: string
    position?: number
    updatedAt: bigint
  }
): Promise<PlanPhaseRow> {
  return prisma.planPhase.update({
    where: { id },
    data,
    include: withIssues,
  })
}

export async function replacePhaseIssues(
  tenantId: string,
  phaseId: string,
  issueIds: string[],
  timestamp: bigint
): Promise<PlanPhaseRow> {
  return prisma.$transaction(async (tx) => {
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
    return tx.planPhase.update({
      where: { id: phaseId },
      data: { updatedAt: timestamp },
      include: withIssues,
    })
  })
}

export function createNote(params: {
  id: string
  tenantId: string
  phaseId: string
  kind: string
  bodyMarkdown: string
  issueId: string | null
  authorExecutionId: string | null
  authorUserId: string | null
  createdAt: bigint
}): Promise<PhaseNoteRow> {
  return prisma.phaseNote.create({ data: params })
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
