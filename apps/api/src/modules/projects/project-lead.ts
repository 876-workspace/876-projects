import type { Prisma } from '../../db/generated/prisma/client.js'
import { generateId } from '../../platform/ids.js'

export type ProjectLead = { userId: string; membershipId: string }

/**
 * The single writer for a Project's lead.
 *
 * Canonical lead is `Project.leadMembershipId` (a Core Membership) backed by a
 * `ProjectCollaborator` row with role `lead`. `Project.leadUserId` and the
 * `ProjectMember` row with role `lead` are legacy User-keyed mirrors kept in
 * the same transaction so list views, filters and MCP keep working. Callers
 * must hold the Project row lock.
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
  await tx.projectCollaborator.updateMany({
    where: {
      tenantId,
      projectId,
      role: 'lead',
      ...(lead ? { membershipId: { not: lead.membershipId } } : {}),
    },
    data: { role: 'editor' },
  })
  await tx.projectMember.updateMany({
    where: {
      projectId,
      role: 'lead',
      ...(lead ? { userId: { not: lead.userId } } : {}),
    },
    data: { role: 'member' },
  })
  if (!lead) return
  await tx.projectCollaborator.upsert({
    where: {
      projectId_membershipId: { projectId, membershipId: lead.membershipId },
    },
    create: {
      id: generateId('projectCollaborator'),
      tenantId,
      projectId,
      membershipId: lead.membershipId,
      role: 'lead',
      createdAt,
    },
    update: { role: 'lead' },
  })
  await tx.projectMember.upsert({
    where: { projectId_userId: { projectId, userId: lead.userId } },
    create: {
      id: generateId('projectMember'),
      tenantId,
      projectId,
      userId: lead.userId,
      role: 'lead',
      createdAt,
    },
    update: { role: 'lead' },
  })
}
