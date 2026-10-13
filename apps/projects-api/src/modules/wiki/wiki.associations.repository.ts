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
    id: generateId('wikiPageAssociation'),
    pageId: page.id,
    tenantId: page.tenantId,
    projectId: page.projectId,
    createdByUserId: authorUserId ?? null,
    createdByExecutionId: authorExecutionId ?? null,
    createdAt: timestamp,
  }))
}

export function legacyAssociations(page: {
  issueId: string | null
  runId: string | null
  kind: string | null
}): DocumentLink[] {
  const links: DocumentLink[] = []
  if (page.issueId)
    links.push({
      targetType: 'issue',
      targetId: page.issueId,
      relation:
        page.kind === 'issue-plan' || page.kind === 'plan'
          ? 'plans'
          : 'documents',
    })
  if (page.runId)
    links.push({
      targetType: 'run',
      targetId: page.runId,
      relation: 'documents',
    })
  return links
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
        (await tx.wikiPlanSupersession.findFirst({
          where: {
            tenantId,
            projectId,
            targetType: link.targetType,
            targetId: link.targetId,
            predecessorIds: { has: pageId },
          },
        }))
      )
        return 'A previous plan cannot be reattached as current. Create a successor plan instead.'
      const primary = await tx.wikiPageAssociation.findFirst({
        where: {
          tenantId,
          projectId,
          targetType: link.targetType,
          targetId: link.targetId,
          relation: 'primary_plan',
          ...(pageId ? { pageId: { not: pageId } } : {}),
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
  issueId: string | null
  runId: string | null
  kind: string | null
}) {
  const rows = await prisma.wikiPageAssociation.findMany({
    where: {
      tenantId: page.tenantId,
      projectId: page.projectId,
      pageId: page.id,
    },
    select: { targetType: true, targetId: true, relation: true },
    orderBy: { id: 'asc' },
  })
  const all = [...rows, ...legacyAssociations(page)]
  return [
    ...new Map(
      all.map((link) => [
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
    const current = await tx.wikiPage.findFirst({
      where: {
        id: page.id,
        tenantId: page.tenantId,
        projectId: page.projectId,
        deletedAt: null,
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
    if (
      current.kind === 'issue-plan' &&
      current.issueId &&
      !links.some(
        (link) =>
          link.targetType === 'issue' &&
          link.targetId === current.issueId &&
          link.relation === 'plans'
      )
    )
      return 'The canonical Plan must retain its owning Issue association.'
    const issues = links.filter(
      (link) =>
        link.targetType === 'issue' &&
        link.relation === (current.kind === 'plan' ? 'plans' : 'documents')
    )
    const runs = links.filter(
      (link) => link.targetType === 'run' && link.relation === 'documents'
    )
    await tx.wikiPage.update({
      where: { id: page.id },
      data: {
        ...(current.kind !== 'issue-plan'
          ? {
              issueId: issues.length === 1 ? issues[0]!.targetId : null,
              runId: runs.length === 1 ? runs[0]!.targetId : null,
            }
          : {}),
        updatedAt: timestamp,
      },
    })
    await tx.wikiPageAssociation.deleteMany({
      where: { tenantId: page.tenantId, pageId: page.id },
    })
    await tx.wikiPageAssociation.createMany({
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
