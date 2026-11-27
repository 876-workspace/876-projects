import type { Prisma } from '../../db/generated/prisma/client.js'

export async function allocateDecisionNumber(
  tx: Prisma.TransactionClient,
  tenantId: string,
  projectId: string
): Promise<number> {
  const { nextDecisionNumber } = await tx.project.update({
    where: { tenantId_id: { tenantId, id: projectId } },
    data: { nextDecisionNumber: { increment: 1 } },
    select: { nextDecisionNumber: true },
  })
  return nextDecisionNumber - 1
}
