import { prisma } from '../../db/index.js'

export async function findDisabledKinds(
  tenantId: string,
  userId: string
): Promise<string[]> {
  const row = await prisma.notificationPreference.findUnique({
    where: { tenantId_userId: { tenantId, userId } },
    select: { disabledKinds: true },
  })
  return row?.disabledKinds ?? []
}

/** Users, among `userIds`, that switched `kind` off. One query for any batch. */
export async function findUsersDisabling(
  tenantId: string,
  kind: string,
  userIds: string[]
): Promise<string[]> {
  const rows = await prisma.notificationPreference.findMany({
    where: { tenantId, userId: { in: userIds }, disabledKinds: { has: kind } },
    select: { userId: true },
  })
  return rows.map((row) => row.userId)
}

export async function saveDisabledKinds(
  tenantId: string,
  userId: string,
  disabledKinds: string[],
  id: string,
  updatedAt: bigint
): Promise<void> {
  await prisma.notificationPreference.upsert({
    where: { tenantId_userId: { tenantId, userId } },
    create: { id, tenantId, userId, disabledKinds, updatedAt },
    update: { disabledKinds, updatedAt },
  })
}
