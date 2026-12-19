import {
  invalidateRequestMemo,
  memoizeRequest,
} from '../../platform/request-memo.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'

export function list(tenantId: string) {
  return memoizeRequest(`modules:${tenantId}`, () =>
    prisma.organizationModule.findMany({ where: { tenantId } })
  )
}

export async function update(
  tenantId: string,
  module: string,
  isEnabled: boolean,
  updatedBy: string | null,
  enabledByDefault: boolean
) {
  invalidateRequestMemo()
  if (isEnabled === enabledByDefault) {
    await prisma.organizationModule.deleteMany({ where: { tenantId, module } })
    return null
  }
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  return prisma.organizationModule.upsert({
    where: { tenantId_module: { tenantId, module } },
    create: {
      id: generateId('organizationModule'),
      tenantId,
      module,
      isEnabled,
      updatedBy,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    update: { isEnabled, updatedBy, updatedAt: timestamp },
  })
}
