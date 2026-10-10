import { prisma } from '../../db/index.js'

export const DEVELOPMENT_POLICY_DEFAULTS = {
  trackingMode: 'standard',
  planPolicy: 'on-demand',
  nativeTaskSync: false,
  briefPolicy: 'delegated-only',
  reportPolicy: 'delegated-only',
  verificationPolicy: 'recommended',
  docsImpactPolicy: 'ask-on-change',
  childResultVisibility: 'summary',
  repositoryBootstrapPolicy: 'link-if-known',
  transcriptCapture: 'off',
  traceCapture: 'off',
  captureMainAgent: true,
  captureSubagents: true,
  transcriptRetentionDays: 30,
  traceRetentionDays: 30,
  captureToolPayloads: false,
  workItemRoles: {},
} as const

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
