import type { Prisma } from '../../db/generated/prisma/client.js'

/**
 * A phase's Decisions: those made in it and those of its Project that reference
 * it. A reference from another Project's Decision never shows that Decision.
 */
export function phaseDecisionsWhere(
  projectId: string,
  phaseIds: string | readonly string[]
): Prisma.DecisionWhereInput {
  const id = typeof phaseIds === 'string' ? phaseIds : { in: [...phaseIds] }
  return {
    OR: [
      { phaseId: id },
      {
        projectId,
        references: { some: { targetType: 'phase', targetId: id } },
      },
    ],
  }
}

/** A Plan's Decisions that name no phase, by `phaseId` or by reference. */
export function wholePlanDecisionsWhere(
  planId: string
): Prisma.DecisionWhereInput {
  return {
    planId,
    phaseId: null,
    references: { none: { targetType: 'phase' } },
  }
}
