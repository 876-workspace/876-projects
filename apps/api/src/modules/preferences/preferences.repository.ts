import { generateId } from '../../platform/ids.js'
import { prisma } from '../../db/index.js'
import { Prisma } from '../../db/generated/prisma/client.js'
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
  keys?: readonly string[],
  scope: { excludeUserIdsOtherThan?: string | null } = {}
) {
  const rows = await prisma.preferenceValue.findMany({
    where: { organizationId, ...(keys ? { key: { in: [...keys] } } : {}) },
    orderBy: [{ key: 'asc' }, { scopeType: 'asc' }, { scopeId: 'asc' }],
  })
  const { excludeUserIdsOtherThan } = scope
  return rows
    .filter(
      (row) =>
        excludeUserIdsOtherThan === undefined ||
        row.scopeType !== 'user' ||
        row.scopeId === excludeUserIdsOtherThan
    )
    .map(toValue)
}

type Identity = {
  organizationId: string
  key: string
  scopeType: PreferenceScopeType
  scopeId: string
}
type Actor = { actorUserId: string | null; actorAppId: string | null }
type Conflict = { conflict: true; revision: number }

const uniqueKey = (input: Identity) => ({
  organizationId_key_scopeType_scopeId: {
    organizationId: input.organizationId,
    key: input.key,
    scopeType: input.scopeType,
    scopeId: input.scopeId,
  },
})

export async function upsertValue(
  input: Identity &
    Actor & {
      value: unknown
      locked: boolean
      updatedBy: string | null
      expectedRevision?: number
    }
): Promise<Conflict | { conflict: false; value: PreferenceValue }> {
  const now = BigInt(Math.floor(Date.now() / 1000))
  const { value, expectedRevision, actorUserId, actorAppId, ...identity } =
    input
  return prisma.$transaction(async (tx) => {
    const existing = await tx.preferenceValue.findUnique({
      where: uniqueKey(input),
    })
    if (
      expectedRevision !== undefined &&
      (existing?.revision ?? 0) !== expectedRevision
    )
      return { conflict: true as const, revision: existing?.revision ?? 0 }
    const row = existing
      ? await tx.preferenceValue.update({
          where: uniqueKey(input),
          data: {
            value: value as never,
            locked: input.locked,
            updatedBy: input.updatedBy,
            updatedAt: now,
            revision: { increment: 1 },
          },
        })
      : await tx.preferenceValue.create({
          data: {
            id: generateId('preferenceValue'),
            ...identity,
            value: value as never,
            revision: 1,
            createdAt: now,
            updatedAt: now,
          },
        })
    await tx.preferenceAudit.create({
      data: {
        id: generateId('preferenceAudit'),
        organizationId: input.organizationId,
        key: input.key,
        scopeType: input.scopeType,
        scopeId: input.scopeId,
        action: 'set',
        previousValue: (existing?.value ?? Prisma.DbNull) as never,
        value: value as never,
        locked: input.locked,
        revision: row.revision,
        actorUserId,
        actorAppId,
        createdAt: now,
      },
    })
    return { conflict: false as const, value: toValue(row) }
  })
}

export async function removeValue(
  input: Identity & Actor & { expectedRevision?: number }
): Promise<Conflict | { conflict: false; cleared: boolean }> {
  const now = BigInt(Math.floor(Date.now() / 1000))
  return prisma.$transaction(async (tx) => {
    const existing = await tx.preferenceValue.findUnique({
      where: uniqueKey(input),
    })
    if (
      input.expectedRevision !== undefined &&
      (existing?.revision ?? 0) !== input.expectedRevision
    )
      return { conflict: true as const, revision: existing?.revision ?? 0 }
    if (!existing) return { conflict: false as const, cleared: false }
    await tx.preferenceValue.delete({ where: uniqueKey(input) })
    await tx.preferenceAudit.create({
      data: {
        id: generateId('preferenceAudit'),
        organizationId: input.organizationId,
        key: input.key,
        scopeType: input.scopeType,
        scopeId: input.scopeId,
        action: 'clear',
        previousValue: existing.value as never,
        value: Prisma.DbNull,
        locked: existing.locked,
        revision: existing.revision,
        actorUserId: input.actorUserId,
        actorAppId: input.actorAppId,
        createdAt: now,
      },
    })
    return { conflict: false as const, cleared: true }
  })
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
