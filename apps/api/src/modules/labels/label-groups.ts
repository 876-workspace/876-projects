import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import type { LabelRow } from './labels.serializers.js'

type Result<T> = { data: T; error: null } | { data: null; error: ProjectsError }
type Db = Prisma.TransactionClient

export type GroupConflictCounts = {
  issues: number
  projects: number
  initiatives: number
}

type Conflict = {
  kind: 'issue' | 'project' | 'initiative'
  subjectId: string
  labelIds: string[]
}

function invalid(description: string): { data: null; error: ProjectsError } {
  return {
    data: null,
    error: getError('projects/label-group-invalid', { description }),
  }
}

/**
 * Applies the single-select rule to an ordered Label selection: groups cannot
 * be applied, and of several children of one group the last one wins.
 */
export async function collapseGroupSelection(
  tenantId: string,
  orderedIds: readonly string[],
  db: Pick<Db, 'label'> = prisma
): Promise<Result<string[]>> {
  const unique = [...new Set(orderedIds)]
  if (unique.length === 0) return { data: [], error: null }
  const rows = await db.label.findMany({
    where: { tenantId, id: { in: unique } },
    select: { id: true, parentId: true, isGroup: true },
  })
  const byId = new Map(rows.map((row) => [row.id, row]))
  if (rows.some((row) => row.isGroup))
    return invalid('A label group cannot be applied; apply one of its labels.')
  const seenGroups = new Set<string>()
  const kept: string[] = []
  for (const id of [...unique].reverse()) {
    const parentId = byId.get(id)?.parentId ?? null
    if (parentId !== null) {
      if (seenGroups.has(parentId)) continue
      seenGroups.add(parentId)
    }
    kept.push(id)
  }
  return { data: kept.reverse(), error: null }
}

/** Validates a requested group for a label; returns the group row. */
export async function validateGroupParent(
  tenantId: string,
  labelId: string | null,
  parentId: string
): Promise<Result<LabelRow>> {
  if (parentId === labelId) return invalid('A label cannot be its own group.')
  const parent = await prisma.label.findFirst({
    where: { tenantId, id: parentId },
  })
  if (!parent)
    return { data: null, error: getError('projects/label-not-found') }
  if (!parent.isGroup) return invalid('The parent label is not a group.')
  return { data: parent as LabelRow, error: null }
}

export async function countAppliedSubjects(
  tenantId: string,
  labelId: string
): Promise<number> {
  const [issues, entities] = await Promise.all([
    prisma.issueLabel.count({ where: { labelId, issue: { tenantId } } }),
    prisma.entityLabel.count({ where: { labelId, tenantId } }),
  ])
  return issues + entities
}

export async function hasChildren(
  tenantId: string,
  labelId: string
): Promise<boolean> {
  return (
    (await prisma.label.count({ where: { tenantId, parentId: labelId } })) > 0
  )
}

async function findConflicts(
  tx: Db,
  tenantId: string,
  labelId: string,
  groupId: string
): Promise<Conflict[]> {
  const siblings = (
    await tx.label.findMany({
      where: { tenantId, parentId: groupId, id: { not: labelId } },
      select: { id: true },
    })
  ).map((row) => row.id)
  if (siblings.length === 0) return []
  const conflicts = new Map<string, Conflict>()
  const add = (kind: Conflict['kind'], subjectId: string, id: string) => {
    const key = `${kind}:${subjectId}`
    const entry = conflicts.get(key) ?? { kind, subjectId, labelIds: [] }
    entry.labelIds.push(id)
    conflicts.set(key, entry)
  }

  const issueIds = (
    await tx.issueLabel.findMany({
      where: { labelId, issue: { tenantId } },
      select: { issueId: true },
    })
  ).map((row) => row.issueId)
  if (issueIds.length > 0) {
    const rows = await tx.issueLabel.findMany({
      where: { issueId: { in: issueIds }, labelId: { in: siblings } },
    })
    for (const row of rows) add('issue', row.issueId, row.labelId)
  }

  const links = await tx.entityLabel.findMany({
    where: { tenantId, labelId },
    select: { subjectType: true, subjectId: true },
  })
  for (const type of ['project', 'initiative'] as const) {
    const ids = links
      .filter((l) => l.subjectType === type)
      .map((l) => l.subjectId)
    if (ids.length === 0) continue
    const rows = await tx.entityLabel.findMany({
      where: {
        tenantId,
        subjectType: type,
        subjectId: { in: ids },
        labelId: { in: siblings },
      },
    })
    for (const row of rows) add(type, row.subjectId, row.labelId)
  }
  return [...conflicts.values()]
}

export function countConflicts(conflicts: Conflict[]): GroupConflictCounts {
  return {
    issues: conflicts.filter((c) => c.kind === 'issue').length,
    projects: conflicts.filter((c) => c.kind === 'project').length,
    initiatives: conflicts.filter((c) => c.kind === 'initiative').length,
  }
}

/** Removes older duplicates per subject; the moved label wins ties. */
async function keepLatest(
  tx: Db,
  tenantId: string,
  movedLabelId: string,
  conflicts: Conflict[]
): Promise<void> {
  const now = toDbUnixSeconds(nowUnixSeconds())
  const issueConflicts = conflicts.filter((c) => c.kind === 'issue')
  const recency = new Map<string, bigint>()
  if (issueConflicts.length > 0) {
    const events = await tx.issueEvent.findMany({
      where: {
        tenantId,
        type: 'labeled',
        issueId: { in: issueConflicts.map((c) => c.subjectId) },
        toValue: {
          in: [movedLabelId, ...issueConflicts.flatMap((c) => c.labelIds)],
        },
      },
      select: { issueId: true, toValue: true, createdAt: true },
    })
    for (const e of events) {
      const key = `${e.issueId}:${e.toValue}`
      if ((recency.get(key) ?? BigInt(-1)) < e.createdAt)
        recency.set(key, e.createdAt)
    }
  }
  const entityLinks = new Map<string, bigint>()
  const entityConflicts = conflicts.filter((c) => c.kind !== 'issue')
  if (entityConflicts.length > 0) {
    const rows = await tx.entityLabel.findMany({
      where: {
        tenantId,
        subjectId: { in: entityConflicts.map((c) => c.subjectId) },
        labelId: {
          in: [movedLabelId, ...entityConflicts.flatMap((c) => c.labelIds)],
        },
      },
    })
    for (const r of rows)
      entityLinks.set(
        `${r.subjectType}:${r.subjectId}:${r.labelId}`,
        r.createdAt
      )
  }
  const stamp = (c: Conflict, id: string) =>
    (c.kind === 'issue'
      ? recency.get(`${c.subjectId}:${id}`)
      : entityLinks.get(`${c.kind}:${c.subjectId}:${id}`)) ?? BigInt(0)

  for (const c of conflicts) {
    const candidates = [movedLabelId, ...c.labelIds]
    let winner = movedLabelId
    for (const id of candidates)
      if (stamp(c, id) > stamp(c, winner)) winner = id
    const losers = candidates.filter((id) => id !== winner)
    if (c.kind === 'issue') {
      await tx.issueLabel.deleteMany({
        where: { issueId: c.subjectId, labelId: { in: losers } },
      })
      await tx.issueEvent.createMany({
        data: losers.map((id) => ({
          id: generateId('issueEvent'),
          tenantId,
          issueId: c.subjectId,
          actorType: 'system',
          type: 'unlabeled',
          fromValue: id,
          toValue: null,
          metadata: { reason: 'label-group-keep-latest' },
          createdAt: now,
        })),
      })
    } else {
      await tx.entityLabel.deleteMany({
        where: {
          tenantId,
          subjectType: c.kind,
          subjectId: c.subjectId,
          labelId: { in: losers },
        },
      })
    }
  }
}

/**
 * Moves a label into a group atomically. Duplicates are a 409 with counts
 * unless `resolve` is `keep-latest`.
 */
export async function moveIntoGroup(
  tenantId: string,
  labelId: string,
  groupId: string,
  data: Prisma.LabelUncheckedUpdateInput,
  resolve: 'keep-latest' | undefined
): Promise<Result<LabelRow>> {
  return prisma.$transaction(async (tx) => {
    const conflicts = await findConflicts(tx, tenantId, labelId, groupId)
    if (conflicts.length > 0) {
      if (resolve !== 'keep-latest')
        return {
          data: null,
          error: getError('projects/label-group-conflict', {
            details: { ...countConflicts(conflicts) },
          }),
        }
      await keepLatest(tx, tenantId, labelId, conflicts)
    }
    const row = await tx.label.update({ where: { id: labelId }, data })
    return { data: row as LabelRow, error: null }
  })
}
