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
    where: {
      tenantId_projectId: {
        tenantId: params.tenantId,
        projectId: params.projectId,
      },
    },
    create: {
      ...identity,
      ...DEVELOPMENT_POLICY_DEFAULTS,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    // A nonempty update keeps this a database-native ON CONFLICT upsert;
    // concurrent first Runs must not race Prisma's read-then-create path.
    update: { projectId: params.projectId },
  })
}

export async function updatePolicy(
  tenantId: string,
  projectId: string,
  data: Record<string, unknown> & { updatedAt: bigint }
) {
  return prisma.projectDevelopmentPolicy.update({
    where: { tenantId_projectId: { tenantId, projectId } },
    data,
  })
}

export async function retrieveDecisionApproval(
  projectId: string
): Promise<string | null> {
  const row = await prisma.projectDevelopmentPolicy.findFirst({
    where: { projectId },
    select: { decisionApproval: true },
  })
  return row?.decisionApproval ?? null
}

export async function retrieveVerificationReuse(
  projectId: string
): Promise<string | null> {
  const row = await prisma.projectDevelopmentPolicy.findFirst({
    where: { projectId },
    select: { verificationReuse: true },
  })
  return row?.verificationReuse ?? null
}

export async function retrieveExecutionRules(
  projectId: string
): Promise<unknown> {
  const row = await prisma.projectDevelopmentPolicy.findFirst({
    where: { projectId },
    select: { executionRules: true },
  })
  return row?.executionRules ?? []
}
