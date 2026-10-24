import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import type { HarnessSessionRow } from './harness-session.serializers.js'
import {
  LIVE_EXECUTION_TTL_SECONDS,
  type PresenceFailureCode,
} from '@876/projects/contracts'

export async function recordWorkAdmission(
  tenantId: string,
  sessionId: string,
  issueId: string,
  activity: string,
  admittedAt: number
) {
  return prisma.$executeRaw(Prisma.sql`UPDATE projects_harness_sessions
    SET metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object('admittedWork', jsonb_build_object('issueId', ${issueId}::text, 'activity', ${activity}::text,
      'admittedAt', CASE WHEN metadata->'admittedWork'->>'issueId' = ${issueId} THEN COALESCE((metadata->'admittedWork'->>'admittedAt')::bigint, ${admittedAt}::bigint) ELSE ${admittedAt}::bigint END, 'bound', true))
    WHERE tenant_id = ${tenantId} AND id = ${sessionId} AND status = 'active'`)
}

function toJsonValue(value: unknown): Prisma.InputJsonValue | null {
  if (value === null || value === undefined) return null
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  )
    return value
  if (Array.isArray(value)) return value.map(toJsonValue)
  if (typeof value === 'object') {
    const converted: Record<string, Prisma.InputJsonValue | null> = {}
    for (const [key, entry] of Object.entries(value as Record<string, unknown>))
      converted[key] = toJsonValue(entry)
    return converted
  }
  return null
}

function toInputJson(
  value: Record<string, unknown> | null | undefined
): Prisma.NullableJsonNullValueInput | Prisma.InputJsonValue | undefined {
  if (value === undefined) return undefined
  if (value === null) return Prisma.DbNull
  return toJsonValue(value) ?? Prisma.DbNull
}

export async function retrieveSession(
  tenantId: string,
  id: string
): Promise<HarnessSessionRow | null> {
  const row = await prisma.harnessSession.findFirst({
    where: { tenantId, id },
  })
  return row as HarnessSessionRow | null
}

export async function retrieveSessionBySourceRef(
  tenantId: string,
  sourceRef: string
): Promise<HarnessSessionRow | null> {
  const row = await prisma.harnessSession.findFirst({
    where: { tenantId, sourceRef },
  })
  return row as HarnessSessionRow | null
}

export async function findNativeSessions(
  tenantId: string,
  externalSessionId: string
) {
  const rows = await prisma.harnessSession.findMany({
    where: { tenantId, externalSessionId, status: 'active' },
    orderBy: [{ lastSeenAt: 'desc' }, { id: 'asc' }],
    take: 100,
  })
  return rows as HarnessSessionRow[]
}

export async function createSession(params: {
  id: string
  tenantId: string
  projectId: string | null
  repositoryId: string | null
  userId: string | null
  harnessKey: string | null
  harnessVersion: string | null
  clientName: string | null
  clientVersion: string | null
  externalSessionId: string | null
  sourceRef: string | null
  parentSessionId: string | null
  status: string
  startedAt: bigint
  lastSeenAt: bigint
  metadata: Record<string, unknown> | null
  createdAt: bigint
  updatedAt: bigint
}): Promise<HarnessSessionRow> {
  const row = await prisma.harnessSession.create({
    data: { ...params, metadata: toInputJson(params.metadata) },
  })
  return row as HarnessSessionRow
}

export async function touchSession(
  id: string,
  params: {
    status?: string
    endedAt?: bigint | null
    harnessVersion?: string | null
    clientName?: string | null
    clientVersion?: string | null
    metadata?: Record<string, unknown> | null
    lastSeenAt: bigint
    updatedAt: bigint
  }
): Promise<HarnessSessionRow> {
  const { metadata, ...rest } = params
  const row = await prisma.harnessSession.update({
    where: { id },
    data: {
      ...rest,
      ...(metadata === undefined ? {} : { metadata: toInputJson(metadata) }),
    },
  })
  return row as HarnessSessionRow
}
