import type { DocumentLink } from '@876/projects/contracts'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'

export function associationRows(
  page: { id: string; tenantId: string; projectId: string },
  links: DocumentLink[],
  timestamp: bigint,
  authorUserId?: string,
  authorExecutionId?: string
) {
  return links.map((link) => ({
    targetType: link.targetType,
    targetId: link.targetId,
    relation: link.relation,
    id: generateId('planAssociation'),
    planId: page.id,
    tenantId: page.tenantId,
    projectId: page.projectId,
    createdByUserId: authorUserId ?? null,
    createdByExecutionId: authorExecutionId ?? null,
    createdAt: timestamp,
  }))
}

export async function validateAssociationTargets(
  tx: Prisma.TransactionClient,
  tenantId: string,
  projectId: string,
  links: DocumentLink[],
  pageId?: string
) {
  for (const link of links) {
    const where = { id: link.targetId, tenantId, projectId }
    let target: { id: string } | null
    switch (link.targetType) {
      case 'project':
        target =
          link.targetId === projectId
            ? await tx.project.findFirst({
                where: { id: projectId, tenantId },
                select: { id: true },
              })
            : null
        break
      case 'milestone':
        target = await tx.milestone.findFirst({
          where: { ...where, deletedAt: null },
          select: { id: true },
        })
        break
      case 'issue':
        target = await tx.issue.findFirst({
          where: { ...where, deletedAt: null },
          select: { id: true },
        })
        break
      case 'run':
        target = await tx.run.findFirst({
          where,
          select: { id: true },
        })
        break
      case 'capture':
        target = await tx.capture.findFirst({
          where: {
            id: link.targetId,
            tenantId,
            OR: [{ projectId }, { projectId: null }],
          },
          select: { id: true },
        })
        break
      case 'software-entity':
        target = await tx.softwareEntity.findFirst({
          where: { ...where, archivedAt: null },
          select: { id: true },
        })
        break
    }
    if (!target)
      return 'Every association target must exist in this tenant and Project.'
    if (link.relation === 'primary_plan') {
      if (
        pageId &&
        (await tx.planAssociation.findFirst({
          where: {
            tenantId,
            projectId,
            targetType: 'plan',
            targetId: pageId,
            relation: 'supersedes',
            AND: [
              { metadata: { path: ['targetType'], equals: link.targetType } },
              { metadata: { path: ['targetId'], equals: link.targetId } },
            ],
          },
        }))
      )
        return 'A previous plan cannot be reattached as current. Create a successor plan instead.'
      const primary = await tx.planAssociation.findFirst({
        where: {
          tenantId,
          projectId,
          targetType: link.targetType,
          targetId: link.targetId,
          relation: 'primary_plan',
          ...(pageId ? { planId: { not: pageId } } : {}),
        },
      })
      if (primary)
        return 'This target already has a primary plan. Supersede it or attach this document as supporting.'
    }
  }
  return null
}

export async function readAssociations(page: {
  id: string
  tenantId: string
  projectId: string
}) {
  const rows = await prisma.planAssociation.findMany({
    where: {
      tenantId: page.tenantId,
      projectId: page.projectId,
      planId: page.id,
    },
    select: { targetType: true, targetId: true, relation: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  return [
    ...new Map(
      rows.map((link) => [
        JSON.stringify([link.targetType, link.targetId, link.relation]),
        link,
      ])
    ).values(),
  ]
}

export async function replaceAssociations(
  page: { id: string; tenantId: string; projectId: string },
  links: DocumentLink[],
  timestamp: bigint,
  authorUserId?: string,
  authorExecutionId?: string
) {
  return prisma.$transaction(async (tx) => {
    if (links.some((link) => link.relation === 'primary_plan'))
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM projects_projects WHERE id = ${page.projectId} AND tenant_id = ${page.tenantId} FOR UPDATE`
      )
    const current = await tx.plan.findFirst({
      where: {
        id: page.id,
        tenantId: page.tenantId,
        projectId: page.projectId,
      },
    })
    if (!current) return 'The document no longer exists.'
    const invalid = await validateAssociationTargets(
      tx,
      page.tenantId,
      page.projectId,
      links,
      page.id
    )
    if (invalid) return invalid
    const owningIssueId =
      current.kind === 'issue-plan'
        ? await primaryIssueId(tx, page.tenantId, page.id)
        : null
    if (
      current.kind === 'issue-plan' &&
      owningIssueId &&
      !links.some(
        (link) =>
          link.targetType === 'issue' &&
          link.targetId === owningIssueId &&
          link.relation === 'plans'
      )
    )
      return 'The canonical Plan must retain its owning Issue association.'
    await tx.plan.update({
      where: { id: page.id },
      data: { updatedAt: timestamp },
    })
    await tx.planAssociation.deleteMany({
      where: { tenantId: page.tenantId, planId: page.id },
    })
    await tx.planAssociation.createMany({
      data: associationRows(
        page,
        links,
        timestamp,
        authorUserId,
        authorExecutionId
      ),
    })
    return null
  })
}

/**
 * The owning issue of a plan page: the single `plans`-relation issue link.
 * Mirrors the legacy page-level `issueId` derivation exactly.
 */
export async function primaryIssueId(
  client: Prisma.TransactionClient | typeof prisma,
  tenantId: string,
  pageId: string
): Promise<string | null> {
  const links = await client.planAssociation.findMany({
    where: { tenantId, planId: pageId, targetType: 'issue', relation: 'plans' },
    select: { targetId: true },
  })
  return links.length === 1 ? links[0]!.targetId : null
}

export async function primaryRunId(
  client: Prisma.TransactionClient | typeof prisma,
  tenantId: string,
  pageId: string
): Promise<string | null> {
  const links = await client.planAssociation.findMany({
    where: {
      tenantId,
      planId: pageId,
      targetType: 'run',
      relation: 'documents',
    },
    select: { targetId: true },
  })
  return links.length === 1 ? links[0]!.targetId : null
}
