import { recordIssueActivity } from '../issues/index.js'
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
} from './plan-associations.repository.js'
import { SUPERSESSION_METADATA_KEY } from './plans.repository.js'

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
    const pages = await tx.plan.findMany({
      where: {
        tenantId,
        projectId,
        id: { in: [successorId, ...input.predecessorIds] },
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
    const previous = await tx.planAssociation.findFirst({
      where: {
        tenantId,
        projectId,
        relation: 'supersedes',
        targetType: 'plan',
        targetId: { in: [successorId, ...input.predecessorIds] },
        AND: [
          {
            metadata: {
              path: ['targetType'],
              equals: input.targetType,
            },
          },
          {
            metadata: {
              path: ['targetId'],
              equals: input.targetId,
            },
          },
        ],
      },
    })
    if (previous)
      return {
        error:
          'Previous plans cannot become current again or be superseded twice on the same target.',
      } as const
    const primary = await tx.planAssociation.findFirst({
      where: { ...target, relation: 'primary_plan' },
    })
    if (primary && !input.predecessorIds.includes(primary.planId))
      return {
        error: 'Include the current primary plan among the predecessors.',
      } as const
    const links = await tx.planAssociation.findMany({
      where: { ...target, planId: { in: input.predecessorIds } },
    })
    if (
      input.targetType !== 'project' &&
      input.predecessorIds.some(
        (id) => !links.some((link) => link.planId === id)
      )
    )
      return {
        error: 'Every predecessor must be linked to the target.',
      } as const
    await tx.planAssociation.deleteMany({
      where: { ...target, relation: 'primary_plan' },
    })
    await tx.planAssociation.createMany({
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
    await tx.planAssociation.createMany({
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
    // The supersession session is one `supersedes` edge per predecessor;
    // readers group edges by the session id in metadata. The link identity
    // cannot express the same successor/predecessor pair on two targets,
    // so a duplicate edge keeps its first session (the standing change
    // above is the load-bearing write).
    const sessionId = generateId('planSupersession')
    await tx.planAssociation.createMany({
      data: input.predecessorIds.map((predecessorId) => ({
        id: generateId('planAssociation'),
        tenantId,
        projectId,
        planId: successorId,
        targetType: 'plan',
        targetId: predecessorId,
        relation: 'supersedes',
        metadata: {
          [SUPERSESSION_METADATA_KEY]: sessionId,
          targetType: input.targetType,
          targetId: input.targetId,
          reason: input.reason ?? null,
          provenance,
        },
        createdByUserId: input.authorUserId ?? null,
        createdByExecutionId: input.authorExecutionId ?? null,
        createdAt: now,
      })),
      skipDuplicates: true,
    })
    if (input.targetType === 'issue')
      await recordIssueActivity(tx, {
        id: generateId('issueEvent'),
        tenantId,
        issueId: input.targetId,
        actorUserId: input.authorExecutionId
          ? null
          : provenance.principalUserId,
        actorType: input.authorExecutionId
          ? 'agent'
          : provenance.principalUserId
            ? 'user'
            : 'system',
        actorId: input.authorExecutionId ?? provenance.principalUserId,
        type: 'plan.superseded',
        fromValue: JSON.stringify(input.predecessorIds),
        toValue: successorId,
        createdAt: now,
      })
    return {
      lineage: {
        id: sessionId,
        successorId,
        predecessorIds: input.predecessorIds,
        createdAt: now,
      },
      error: null,
    } as const
  })
}
