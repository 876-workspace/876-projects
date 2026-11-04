import type { Prisma } from '../../db/generated/prisma/client.js'
import { generateId } from '../../platform/ids.js'
import type { ProjectActor } from '../projects/project-activity.js'

export const INITIATIVE_EVENT_TYPES = [
  'created',
  'status_changed',
  'health_changed',
  'owner_changed',
  'lead_team_changed',
  'dates_changed',
  'project_attached',
  'project_detached',
  'parent_changed',
  'update_published',
  'archived',
  'restored',
] as const
export type InitiativeEventType = (typeof INITIATIVE_EVENT_TYPES)[number]

export type InitiativeEvent = {
  type: InitiativeEventType
  from?: string | null
  to?: string | null
  metadata?: Record<string, string | number | boolean | null>
}

/**
 * Appends Initiative events to the canonical ActivityEvent log in the caller's
 * transaction, in the Project event shape (`initiative.<snake_case>`). Issue
 * events of attached Projects are never echoed here.
 */
export async function recordInitiativeEvents(
  tx: Prisma.TransactionClient,
  params: {
    tenantId: string
    initiativeId: string
    actor: ProjectActor
    createdAt: bigint
    events: readonly InitiativeEvent[]
  }
): Promise<void> {
  if (params.events.length === 0) return
  await tx.activityEvent.createMany({
    data: params.events.map((event) => ({
      id: generateId('activityEvent'),
      tenantId: params.tenantId,
      actorType: params.actor.type,
      actorId: params.actor.id,
      entityType: 'initiative',
      entityId: params.initiativeId,
      eventType: `initiative.${event.type}`,
      metadata: {
        ...event.metadata,
        from: event.from?.slice(0, 500) ?? null,
        to: event.to?.slice(0, 500) ?? null,
      },
      createdAt: params.createdAt,
    })),
  })
}

type Diffable = {
  status: string
  health: string
  ownerUserId: string | null
  leadTeamId: string | null
  startDate: bigint | null
  targetDate: bigint | null
  startDatePrecision: string
  targetDatePrecision: string
  parentInitiativeId: string | null
  archivedAt: bigint | null
}

const text = (value: bigint | string | null) =>
  value === null ? null : String(value)

export function diffInitiativeEvents(
  before: Diffable,
  after: Diffable
): InitiativeEvent[] {
  const events: InitiativeEvent[] = []
  const simple = [
    ['status', 'status_changed'],
    ['health', 'health_changed'],
    ['ownerUserId', 'owner_changed'],
    ['leadTeamId', 'lead_team_changed'],
    ['parentInitiativeId', 'parent_changed'],
  ] as const
  for (const [field, type] of simple)
    if (before[field] !== after[field])
      events.push({ type, from: before[field], to: after[field] })
  for (const field of [
    'startDate',
    'targetDate',
    'startDatePrecision',
    'targetDatePrecision',
  ] as const)
    if (String(before[field]) !== String(after[field]))
      events.push({
        type: 'dates_changed',
        from: text(before[field]),
        to: text(after[field]),
        metadata: { field },
      })
  if (before.archivedAt === null && after.archivedAt !== null)
    events.push({ type: 'archived' })
  if (before.archivedAt !== null && after.archivedAt === null)
    events.push({ type: 'restored' })
  return events
}
