import { prisma } from '../../db/index.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { collapseGroupSelection } from './label-groups.js'
import { serializeLabel, type SerializedLabel } from './labels.serializers.js'

export type LabelSubjectType = 'project' | 'initiative'

/** Bound on Labels per subject, so list and overview payloads stay finite. */
export const MAX_LABELS_PER_SUBJECT = 50

type Result<T> = { data: T; error: null } | { data: null; error: ProjectsError }

/**
 * Lists the Labels attached to one Project or Initiative. The caller has
 * already proven the subject belongs to the tenant.
 */
export async function listEntityLabels(
  tenantId: string,
  subjectType: LabelSubjectType,
  subjectId: string,
  limit = MAX_LABELS_PER_SUBJECT
): Promise<{ labels: SerializedLabel[]; total: number }> {
  const where = { tenantId, subjectType, subjectId }
  const [rows, total] = await Promise.all([
    prisma.entityLabel.findMany({
      where,
      include: { label: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: limit,
    }),
    prisma.entityLabel.count({ where }),
  ])
  return { labels: rows.map((row) => serializeLabel(row.label)), total }
}

/** Replaces the Label set of a subject in one transaction. */
export async function setEntityLabels(
  tenantId: string,
  subjectType: LabelSubjectType,
  subjectId: string,
  labelIds: readonly string[]
): Promise<Result<SerializedLabel[]>> {
  const requested = [...new Set(labelIds)]
  if (requested.length > MAX_LABELS_PER_SUBJECT)
    return { data: null, error: getError('projects/invalid-request') }
  return prisma.$transaction(async (tx) => {
    const found = await tx.label.count({
      where: { tenantId, id: { in: requested } },
    })
    if (found !== requested.length)
      return { data: null, error: getError('projects/label-not-found') }
    const attached = await tx.entityLabel.findMany({
      where: { tenantId, subjectType, subjectId, labelId: { in: requested } },
      select: { labelId: true },
    })
    const collapsed = await collapseGroupSelection(
      tenantId, requested, tx, attached.map((entry) => entry.labelId)
    )
    if (collapsed.error !== null) return { data: null, error: collapsed.error }
    const unique = collapsed.data
    const labels = await tx.label.findMany({
      where: { tenantId, id: { in: unique } },
    })
    if (labels.length !== unique.length)
      return { data: null, error: getError('projects/label-not-found') }
    await tx.entityLabel.deleteMany({
      where: { tenantId, subjectType, subjectId, labelId: { notIn: unique } },
    })
    const now = toDbUnixSeconds(nowUnixSeconds())
    await tx.entityLabel.createMany({
      data: unique.map((labelId) => ({
        id: generateId('entityLabel'),
        tenantId,
        subjectType,
        subjectId,
        labelId,
        createdAt: now,
      })),
      skipDuplicates: true,
    })
    const order = new Map(unique.map((id, index) => [id, index]))
    return {
      data: labels
        .sort((a, b) => order.get(a.id)! - order.get(b.id)!)
        .map(serializeLabel),
      error: null,
    }
  })
}

/** Removes every Label link of a subject that is being hard-deleted. */
export async function deleteEntityLabels(
  tenantId: string,
  subjectType: LabelSubjectType,
  subjectId: string
): Promise<void> {
  await prisma.entityLabel.deleteMany({
    where: { tenantId, subjectType, subjectId },
  })
}
