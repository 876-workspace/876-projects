import type { Prisma } from '../../db/generated/prisma/client.js'
import { generateId } from '../../platform/ids.js'

export const PROJECT_EVENT_TYPES = [
  'status_changed',
  'health_changed',
  'lead_changed',
  'dates_changed',
  'team_added',
  'team_removed',
  'member_added',
  'member_removed',
  'dependency_added',
  'dependency_removed',
  'archived',
  'restored',
] as const
export type ProjectEventType = (typeof PROJECT_EVENT_TYPES)[number]

export type ProjectActor = {
  type: 'user' | 'agent' | 'system'
  id: string | null
}

export type ProjectEvent = {
  type: ProjectEventType
  from?: string | null
  to?: string | null
  metadata?: Record<string, string | number | boolean | null>
}

/**
 * Appends Project events to the canonical `ActivityEvent` log inside the
 * caller's transaction, using the same shape as Issue events
 * (`<entity>.<snake_case>`, `from`/`to` metadata trimmed to 500 characters).
 * A mutation and its event commit or roll back together.
 */
export async function recordProjectEvents(
  tx: Prisma.TransactionClient,
  params: {
    tenantId: string
    projectId: string
    actor: ProjectActor
    createdAt: bigint
    events: readonly ProjectEvent[]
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
      eventType: `project.${event.type}`,
      metadata: {
        ...event.metadata,
        from: event.from?.slice(0, 500) ?? null,
        to: event.to?.slice(0, 500) ?? null,
      },
      createdAt: params.createdAt,
    })),
  })
}

export const SYSTEM_ACTOR: ProjectActor = { type: 'system', id: null }

type DateFields = {
  startDate: bigint | number | null
  targetDate: bigint | number | null
  startDatePrecision: string
  targetDatePrecision: string
}
type DiffableProject = DateFields & {
  status: string
  health: string
  leadUserId: string | null
  leadMembershipId: string | null
  archivedAt: bigint | number | null
}

const asText = (value: bigint | number | string | null) =>
  value === null ? null : String(value)

/** Derives the Project events implied by one committed field change. */
export function diffProjectEvents(
  before: DiffableProject,
  after: DiffableProject
): ProjectEvent[] {
  const events: ProjectEvent[] = []
  if (before.status !== after.status)
    events.push({
      type: 'status_changed',
      from: before.status,
      to: after.status,
    })
  if (before.health !== after.health)
    events.push({
      type: 'health_changed',
      from: before.health,
      to: after.health,
    })
  if (
    before.leadUserId !== after.leadUserId ||
    before.leadMembershipId !== after.leadMembershipId
  )
    events.push({
      type: 'lead_changed',
      from: before.leadMembershipId ?? before.leadUserId,
      to: after.leadMembershipId ?? after.leadUserId,
      metadata: {
        fromUserId: before.leadUserId,
        toUserId: after.leadUserId,
        fromMembershipId: before.leadMembershipId,
        toMembershipId: after.leadMembershipId,
      },
    })
  for (const field of [
    'startDate',
    'targetDate',
    'startDatePrecision',
    'targetDatePrecision',
  ] as const) {
    if (String(before[field]) !== String(after[field]))
      events.push({
        type: 'dates_changed',
        from: asText(before[field]),
        to: asText(after[field]),
        metadata: { field },
      })
  }
  if (before.archivedAt === null && after.archivedAt !== null)
    events.push({ type: 'archived' })
  if (before.archivedAt !== null && after.archivedAt === null)
    events.push({ type: 'restored' })
  return events
}
