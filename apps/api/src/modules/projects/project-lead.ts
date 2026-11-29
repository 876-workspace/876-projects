import type { Prisma } from '../../db/generated/prisma/client.js'
import { rosterPersonWhere, upsertRosterPerson } from './project-roster.js'

export type ProjectLead = { userId: string; membershipId: string }

/**
 * The single writer for a Project's lead.
 *
 * Canonical lead is `Project.leadMembershipId` (a Core Membership) backed by
 * the one roster row with role `lead`. `Project.leadUserId` mirrors the user
 * so list views and filters keep working. Callers must hold the Project row
 * lock.
 */
export async function applyProjectLead(
  tx: Prisma.TransactionClient,
  params: {
    tenantId: string
    projectId: string
    lead: ProjectLead | null
    createdAt: bigint
  }
): Promise<void> {
  const { tenantId, projectId, lead, createdAt } = params
  await tx.project.update({
    where: { id: projectId },
    data: {
      leadUserId: lead?.userId ?? null,
      leadMembershipId: lead?.membershipId ?? null,
    },
  })
  const others = lead ? rosterPersonWhere(lead) : []
  await tx.projectMember.updateMany({
    where: {
      tenantId,
      projectId,
      role: 'lead',
      ...(others.length ? { NOT: { OR: others } } : {}),
    },
    data: { role: 'editor' },
  })
  if (!lead) return
  await upsertRosterPerson(tx, {
    tenantId,
    projectId,
    person: lead,
    role: 'lead',
    createdAt,
  })
}
