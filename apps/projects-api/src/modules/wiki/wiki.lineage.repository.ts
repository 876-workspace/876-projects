import { Prisma } from '../../db/generated/prisma/client.js'
import type {
  ActorProvenance,
  PlanSupersedeInput,
} from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import {
  associationRows,
  validateAssociationTargets,
} from './wiki.associations.repository.js'

export async function supersedePlan(
  tenantId: string,
  projectId: string,
  successorId: string,
  input: PlanSupersedeInput,
  provenance: ActorProvenance,
  now: bigint
) {
  return prisma.$transaction(async (tx) => {
    // Serialize plan selection with other supersessions on this Project.
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM projects_projects WHERE id = ${projectId} AND tenant_id = ${tenantId} FOR UPDATE`
    )
    const invalidTarget = await validateAssociationTargets(
      tx,
      tenantId,
      projectId,
      [
        {
          targetType: input.targetType,
          targetId: input.targetId,
          relation: 'supporting',
        },
      ]
    )
    if (invalidTarget) return { error: invalidTarget } as const
    if (input.predecessorIds.includes(successorId))
      return { error: 'A plan cannot supersede itself.' } as const
    const pages = await tx.wikiPage.findMany({
      where: {
        tenantId,
        projectId,
        id: { in: [successorId, ...input.predecessorIds] },
        deletedAt: null,
        kind: { in: ['plan', 'issue-plan'] },
      },
    })
    if (pages.length !== input.predecessorIds.length + 1)
      return { error: 'Every plan must exist in this Project.' } as const
    const target = {
      tenantId,
      projectId,
      targetType: input.targetType,
      targetId: input.targetId,
    }
    const previous = await tx.wikiPlanSupersession.findFirst({
      where: {
        ...target,
        predecessorIds: { hasSome: [successorId, ...input.predecessorIds] },
      },
    })
    if (previous)
      return {
        error:
          'Previous plans cannot become current again or be superseded twice on the same target.',
      } as const
    const primary = await tx.wikiPageAssociation.findFirst({
      where: { ...target, relation: 'primary_plan' },
    })
    if (primary && !input.predecessorIds.includes(primary.pageId))
      return {
        error: 'Include the current primary plan among the predecessors.',
      } as const
    const links = await tx.wikiPageAssociation.findMany({
      where: { ...target, pageId: { in: input.predecessorIds } },
    })
    if (
      input.targetType !== 'project' &&
      input.predecessorIds.some(
        (id) =>
          !links.some((link) => link.pageId === id) &&
          !pages.some(
            (page) =>
              page.id === id &&
              input.targetType === 'issue' &&
              page.issueId === input.targetId
          )
      )
    )
      return {
        error: 'Every predecessor must be linked to the target.',
      } as const
    await tx.wikiPageAssociation.deleteMany({
      where: { ...target, relation: 'primary_plan' },
    })
    await tx.wikiPageAssociation.createMany({
      data: input.predecessorIds.flatMap((id) =>
        associationRows(
          { id, tenantId, projectId },
          [
            {
              targetType: input.targetType,
              targetId: input.targetId,
              relation: 'supporting',
            },
          ],
          now,
          input.authorUserId,
          input.authorExecutionId
        )
      ),
      skipDuplicates: true,
    })
    await tx.wikiPageAssociation.createMany({
      data: associationRows(
        { id: successorId, tenantId, projectId },
        [
          {
            targetType: input.targetType,
            targetId: input.targetId,
            relation: 'primary_plan',
          },
        ],
        now,
        input.authorUserId,
        input.authorExecutionId
      ),
    })
    const lineage = await tx.wikiPlanSupersession.create({
      data: {
        id: generateId('planSupersession'),
        ...target,
        successorId,
        predecessorIds: input.predecessorIds,
        reason: input.reason ?? null,
        provenance,
        createdAt: now,
      },
    })
    if (input.targetType === 'issue')
      await tx.issueEvent.create({
        data: {
          id: generateId('issueEvent'),
          tenantId,
          issueId: input.targetId,
          actorUserId: provenance.principalUserId,
          type: 'plan.superseded',
          fromValue: JSON.stringify(input.predecessorIds),
          toValue: successorId,
          createdAt: now,
        },
      })
    return { lineage, error: null } as const
  })
}

export function listPlanLineage(
  tenantId: string,
  projectId: string,
  pageId: string
) {
  return prisma.wikiPlanSupersession.findMany({
    where: {
      tenantId,
      projectId,
      OR: [{ successorId: pageId }, { predecessorIds: { has: pageId } }],
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 101,
  })
}

export async function documentStanding(
  tenantId: string,
  projectId: string,
  pageIds: string[],
  issueId?: string
) {
  if (!pageIds.length)
    return new Map<
      string,
      { planStanding: 'current' | 'previous' | null; linkRole: string | null }
    >()
  const target = {
    tenantId,
    projectId,
    targetType: issueId ? 'issue' : 'project',
    targetId: issueId ?? projectId,
  }
  const [links, history] = await Promise.all([
    prisma.wikiPageAssociation.findMany({
      where: { ...target, pageId: { in: pageIds } },
      select: { pageId: true, relation: true },
    }),
    prisma.wikiPlanSupersession.findMany({
      where: { ...target, predecessorIds: { hasSome: pageIds } },
      select: { predecessorIds: true },
    }),
  ])
  const previous = new Set(history.flatMap((row) => row.predecessorIds))
  return new Map(
    pageIds.map((id) => {
      const role =
        links.find(
          (row) => row.pageId === id && row.relation === 'primary_plan'
        )?.relation ??
        links.find(
          (row) =>
            row.pageId === id &&
            [
              'supporting',
              'design',
              'research',
              'reference',
              'generated_reference',
            ].includes(row.relation)
        )?.relation ??
        links.find((row) => row.pageId === id)?.relation ??
        null
      return [
        id,
        {
          planStanding: previous.has(id)
            ? ('previous' as const)
            : role === 'primary_plan'
              ? ('current' as const)
              : null,
          linkRole: role,
        },
      ]
    })
  )
}
