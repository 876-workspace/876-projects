import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'

export function getProjectConfig(tenantId: string, projectId: string) {
  return prisma.docsProjectConfig.findFirst({
    where: { tenantId, projectId },
  })
}

export function saveProjectConfig(input: {
  tenantId: string
  projectId: string
  archetypes: string[]
  categoryGroups: string[]
  updatedAt: bigint
}) {
  return prisma.docsProjectConfig.upsert({
    where: { projectId: input.projectId },
    create: {
      id: generateId('docsProjectConfig'),
      ...input,
    },
    update: {
      tenantId: input.tenantId,
      archetypes: input.archetypes,
      categoryGroups: input.categoryGroups,
      updatedAt: input.updatedAt,
    },
  })
}
