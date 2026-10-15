import { prisma } from '../../db/index.js'
import { Prisma } from '../../db/generated/prisma/client.js'
import { generateId } from '../../platform/ids.js'
import {
  authorizationEventSchema,
  type AuthorizationRecord,
} from '@876/projects/contracts'

export async function recordAuthorization(
  tenantId: string,
  sessionId: string,
  input: AuthorizationRecord,
  harnessSessionId: string
) {
  return prisma.$transaction(async (tx) => {
    const event = await tx.workAuthorizationEvent.upsert({
      where: {
        tenantId_sessionId_sourceRef: {
          tenantId,
          sessionId,
          sourceRef: input.sourceRef,
        },
      },
      update: {},
      create: {
        ...input,
        id: generateId('workAuthorizationEvent'),
        tenantId,
        sessionId,
        occurredAt: BigInt(Math.floor(Date.now() / 1000)),
        revokes: input.revokes ?? [],
        liftProhibitions: input.liftProhibitions ?? [],
      },
    })
    await tx.$executeRaw(
      Prisma.sql`UPDATE projects_harness_sessions SET metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object('authorizationIssueId', ${input.issueId}::text) WHERE tenant_id = ${tenantId} AND id = ${harnessSessionId}`
    )
    return event
  })
}

export async function listAuthorization(
  tenantId: string,
  sessionId: string,
  issueId: string
) {
  const events = await prisma.workAuthorizationEvent.findMany({
    where: { tenantId, sessionId, issueId },
    orderBy: { sequence: 'asc' },
  })
  return events.map((event) =>
    authorizationEventSchema.parse({
      id: event.id,
      sessionId: event.sessionId,
      at: Number(event.occurredAt),
      authorizedActions: event.authorizedActions,
      revokes: event.revokes,
      prohibitions: event.prohibitions,
      liftProhibitions: event.liftProhibitions,
      evidenceQuote: event.evidenceQuote,
      source: event.source,
    })
  )
}
