import { createHash } from 'node:crypto'
import { prisma } from '../../db/index.js'
import { Prisma } from '../../db/generated/prisma/client.js'
import { generateId } from '../../platform/ids.js'

/** Retarget one owner without moving a shared binding's other owners. */
export function retargetPathBinding(input: {
  tenantId: string
  projectId: string
  entityId: string
  linkId: string
  locator: string
  now: bigint
}) {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>(
      Prisma.sql`SELECT id FROM projects_software_binding_links
        WHERE id = ${input.linkId} AND tenant_id = ${input.tenantId}
          AND project_id = ${input.projectId} AND owner_type = 'software-entity'
          AND owner_id = ${input.entityId} FOR UPDATE`
    )
    if (!locked.length) return null
    const link = await tx.softwareBindingLink.findUniqueOrThrow({
      where: { id: input.linkId },
      include: { binding: true },
    })
    if (link.binding.kind !== 'path') return null
    const identityKey = createHash('sha256')
      .update(
        JSON.stringify([link.binding.repositoryId, 'path', input.locator, null])
      )
      .digest('hex')
    const binding = await tx.softwareBinding.upsert({
      where: {
        tenantId_identityKey: { tenantId: input.tenantId, identityKey },
      },
      create: {
        id: generateId('softwareBinding'),
        tenantId: input.tenantId,
        repositoryId: link.binding.repositoryId,
        kind: 'path',
        locator: input.locator,
        identityKey,
        createdAt: input.now,
      },
      update: {},
    })
    const duplicate = await tx.softwareBindingLink.findFirst({
      where: {
        ownerType: link.ownerType,
        ownerId: link.ownerId,
        bindingId: binding.id,
        role: link.role,
        id: { not: link.id },
      },
    })
    if (duplicate) return null
    return tx.softwareBindingLink.update({
      where: { id: link.id },
      data: {
        bindingId: binding.id,
        observedRevision: null,
        observedContentHash: null,
        verifiedAt: null,
        verifiedByKind: null,
        verifiedByUserId: null,
        verifiedByExecutionId: null,
        freshness: 'needs-review',
        freshnessReason: 'retargeted',
        suggestedNewLocator: null,
        updatedAt: input.now,
      },
    })
  })
}
