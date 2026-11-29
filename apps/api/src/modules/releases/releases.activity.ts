import type { Prisma } from '../../db/generated/prisma/client.js'
import { generateId } from '../../platform/ids.js'
import type { ProjectActor } from '../projects/project-activity.js'

export const RELEASE_EVENT_TYPES = [
  'created',
  'updated',
  'status_changed',
  'deleted',
  'prepared',
  'deployment_recorded',
  'unit_created',
  'unit_updated',
  'change_entry_created',
  'deploy_freeze_overridden',
  'notes_updated',
  'notes_approved',
] as const

export type ReleaseEventType = (typeof RELEASE_EVENT_TYPES)[number]

export type ReleaseEvent = {
  type: ReleaseEventType
  from?: string | null
  to?: string | null
  metadata?: Record<string, string | number | boolean | null>
}

export async function recordReleaseEvents(
  tx: Prisma.TransactionClient,
  params: {
    tenantId: string
    projectId: string
    releaseId: string | null
    actor: ProjectActor
    createdAt: bigint
    events: readonly ReleaseEvent[]
  }
): Promise<void> {
  if (params.events.length === 0) return
  await tx.activityEvent.createMany({
    data: params.events.map((event) => ({
      id: generateId('activityEvent'),
      tenantId: params.tenantId,
      actorType: params.actor.type,
      actorId: params.actor.id,
      entityType: 'project',
      entityId: params.projectId,
      eventType: `release.${event.type}`,
      metadata: {
        ...event.metadata,
        releaseId: params.releaseId,
        from: event.from?.slice(0, 500) ?? null,
        to: event.to?.slice(0, 500) ?? null,
      },
      createdAt: params.createdAt,
    })),
  })
}
