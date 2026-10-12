import { prisma } from '../../db/index.js'

import { DEVELOPMENT_POLICY_DEFAULTS } from './delivery.policy-defaults.js'

export async function ensurePolicy(params: {
  id: string
  tenantId: string
  projectId: string
  timestamp: bigint
}) {
  const { timestamp, ...identity } = params
  return prisma.projectDevelopmentPolicy.upsert({
    where: { projectId: params.projectId },
    create: {
      ...identity,
      ...DEVELOPMENT_POLICY_DEFAULTS,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    update: {},
  })
}

export async function updatePolicy(
  projectId: string,
  data: Record<string, unknown> & { updatedAt: bigint }
) {
  return prisma.projectDevelopmentPolicy.update({
    where: { projectId },
    data,
  })
}
