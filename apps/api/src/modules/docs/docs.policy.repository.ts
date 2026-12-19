import { prisma } from '../../db/index.js'
import { Prisma } from '../../db/generated/prisma/client.js'
import { generateId } from '../../platform/ids.js'

export type DocsPolicyRow = {
  id: string
  tenantId: string
  projectId: string | null
  enforcement: string | null
  scope: string | null
  profile: string | null
  depth: string | null
  discovery: unknown
  agentRights: unknown
  publishing: unknown
  defaultVisibility: string | null
  floor: unknown
  updatedAt: bigint
}

/** The organization row and, when a project is given, its row. */
export async function findPolicyRows(
  tenantId: string,
  projectId: string | null
): Promise<{
  organization: DocsPolicyRow | null
  project: DocsPolicyRow | null
}> {
  const rows = await prisma.docsPolicy.findMany({
    where: {
      tenantId,
      OR: [{ projectId: null }, ...(projectId ? [{ projectId }] : [])],
    },
  })
  return {
    organization: rows.find((row) => row.projectId === null) ?? null,
    project: projectId
      ? (rows.find((row) => row.projectId === projectId) ?? null)
      : null,
  }
}

export type DocsPolicyWrite = {
  enforcement?: string | null
  scope?: string | null
  profile?: string | null
  depth?: string | null
  discovery?: Prisma.InputJsonValue | null
  agentRights?: Prisma.InputJsonValue | null
  publishing?: Prisma.InputJsonValue | null
  defaultVisibility?: string | null
  floor?: Prisma.InputJsonValue | null
}

/**
 * Replaces the stored policy row for the organization (projectId null) or a
 * project. Absent fields are left as they are; null clears a field so it
 * inherits again.
 */
export async function upsertPolicyRow(
  tenantId: string,
  projectId: string | null,
  values: DocsPolicyWrite,
  updatedBy: string | null
): Promise<DocsPolicyRow> {
  const now = BigInt(Math.floor(Date.now() / 1000))
  const data: Record<string, unknown> = { updatedAt: now, updatedBy }
  for (const key of [
    'enforcement',
    'scope',
    'profile',
    'depth',
    'defaultVisibility',
  ] as const)
    if (values[key] !== undefined) data[key] = values[key]
  for (const key of [
    'discovery',
    'agentRights',
    'publishing',
    'floor',
  ] as const) {
    const value = values[key]
    if (value !== undefined) data[key] = value === null ? Prisma.DbNull : value
  }
  return prisma.$transaction(async (tx) => {
    const existing = await tx.docsPolicy.findFirst({
      where: { tenantId, projectId },
    })
    if (existing)
      return tx.docsPolicy.update({ where: { id: existing.id }, data })
    return tx.docsPolicy.create({
      data: {
        id: generateId('docsPolicy'),
        tenantId,
        projectId,
        createdAt: now,
        ...data,
        updatedAt: now,
      } as Prisma.DocsPolicyUncheckedCreateInput,
    })
  })
}
