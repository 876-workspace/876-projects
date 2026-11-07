import { randomUUID } from 'node:crypto'
import { prisma } from '../../db/index.js'
import {
  preferenceValueSchema,
  type PreferenceScopeType,
  type PreferenceValue,
} from '@876/projects/preferences'

function toValue(
  row: Awaited<ReturnType<typeof prisma.preferenceValue.findFirstOrThrow>>
): PreferenceValue {
  return preferenceValueSchema.parse({
    ...row,
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  })
}

export async function listValues(
  organizationId: string,
  keys?: readonly string[]
) {
  const rows = await prisma.preferenceValue.findMany({
    where: { organizationId, ...(keys ? { key: { in: [...keys] } } : {}) },
    orderBy: [{ key: 'asc' }, { scopeType: 'asc' }, { scopeId: 'asc' }],
  })
  return rows.map(toValue)
}

export async function upsertValue(input: {
  organizationId: string
  key: string
  scopeType: PreferenceScopeType
  scopeId: string
  value: unknown
  locked: boolean
  updatedBy: string | null
}) {
  const now = BigInt(Math.floor(Date.now() / 1000))
  const { value, ...identity } = input
  const where = {
    organizationId: input.organizationId,
    key: input.key,
    scopeType: input.scopeType,
    scopeId: input.scopeId,
  }
  const row = await prisma.preferenceValue.upsert({
    where: { organizationId_key_scopeType_scopeId: where },
    create: {
      id: `pref_${randomUUID()}`,
      ...identity,
      value: value as never,
      createdAt: now,
      updatedAt: now,
    },
    update: {
      value: value as never,
      locked: input.locked,
      updatedBy: input.updatedBy,
      updatedAt: now,
    },
  })
  return toValue(row)
}

export async function removeValue(input: {
  organizationId: string
  key: string
  scopeType: PreferenceScopeType
  scopeId: string
}) {
  const { count } = await prisma.preferenceValue.deleteMany({ where: input })
  return count > 0
}

/** The project's lead team (`role = 'lead'`) within the tenant, if any. */
export async function leadTeamId(tenantId: string, projectId: string) {
  const row = await prisma.projectTeam.findFirst({
    where: { tenantId, projectId, role: 'lead' },
    select: { teamId: true },
  })
  return row?.teamId ?? null
}

export async function teamInTenant(tenantId: string, teamId: string) {
  return (
    (await prisma.team.findFirst({
      where: { tenantId, id: teamId },
      select: { id: true },
    })) !== null
  )
}

export async function projectInTenant(tenantId: string, projectId: string) {
  return (
    (await prisma.project.findFirst({
      where: { tenantId, id: projectId },
      select: { id: true },
    })) !== null
  )
}
