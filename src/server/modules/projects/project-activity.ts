import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { fromDbUnixSeconds } from '../../platform/timestamps.js'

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

/**
 * Appends Plan or Run events to the canonical `ActivityEvent` log inside the
 * caller's transaction, so the mutation and its event commit together. The
 * Project activity union reads these rows by entity id.
 */
export async function recordEntityEvent(
  tx: Prisma.TransactionClient,
  params: {
    tenantId: string
    entityType: 'plan' | 'run'
    entityId: string
    actor: ProjectActor
    createdAt: bigint
    type: string
    from?: string | null
    to?: string | null
    metadata?: Record<string, string | number | boolean | null>
  }
): Promise<void> {
  await tx.activityEvent.create({
    data: {
      id: generateId('activityEvent'),
      tenantId: params.tenantId,
      actorType: params.actor.type,
      actorId: params.actor.id,
      entityType: params.entityType,
      entityId: params.entityId,
      eventType: `${params.entityType}.${params.type}`,
      metadata: {
        ...params.metadata,
        from: params.from?.slice(0, 500) ?? null,
        to: params.to?.slice(0, 500) ?? null,
      },
      createdAt: params.createdAt,
    },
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

export type ProjectActivityActorKind = 'human' | 'agent' | 'system'

export type ProjectActivityUnionItem = {
  id: string
  entityType: 'project' | 'issue' | 'plan' | 'run'
  entityId: string
  entityLabel: string
  href: string
  eventType: string
  actorKind: ProjectActivityActorKind
  actorId: string | null
  fromValue: string | null
  toValue: string | null
  field: string | null
  metadata: Record<string, unknown>
  createdAt: number
}

export type ProjectActivityUnionFeed = {
  object: 'projects.project-activity-union'
  projectId: string
  items: ProjectActivityUnionItem[]
  nextCursor: string | null
  hasMore: boolean
}

export function encodeProjectActivityCursor(item: {
  createdAt: number
  id: string
}): string {
  return `${item.createdAt}:${item.id}`
}

export function decodeProjectActivityCursor(cursor: string): {
  createdAt: bigint
  id: string
} | null {
  const separator = cursor.indexOf(':')
  if (separator <= 0) return null
  const createdAt = Number(cursor.slice(0, separator))
  const id = cursor.slice(separator + 1)
  if (!Number.isInteger(createdAt) || createdAt < 0 || id.length === 0)
    return null
  return { createdAt: BigInt(createdAt), id }
}

export function normalizeActivityActorKind(
  actorType: string
): ProjectActivityActorKind {
  if (actorType === 'agent' || actorType === 'execution') return 'agent'
  if (actorType === 'user' || actorType === 'human') return 'human'
  return 'system'
}

/**
 * Union of canonical events through a bounded cursor query over `ActivityEvent`
 * for a Project and its Issues, Plans, and Runs. Membership is decided in SQL
 * by sub-selecting on `project_id`, so events for old entities are never lost
 * to a cap on entity ids. Uses the composite index
 * `projects_activity_entity_cursor_idx (tenant_id, entity_type, entity_id, created_at, id)`
 * with no copied rows. History is kept for archived and deleted entities: the
 * feed is an audit trail, so it is not filtered by `deletedAt` or `archivedAt`.
 */
export async function listProjectActivityUnion(
  tenantId: string,
  projectId: string,
  options: { limit?: number; cursor?: string } = {}
): Promise<{
  data: ProjectActivityUnionFeed | null
  error: ProjectsError | null
}> {
  const project = await prisma.project.findFirst({
    where: { tenantId, id: projectId },
    select: { id: true, name: true, key: true },
  })
  if (!project) {
    return { data: null, error: getError('projects/project-not-found') }
  }

  const limit = Math.min(Math.max(options.limit ?? 25, 1), 100)
  const bound = options.cursor
    ? decodeProjectActivityCursor(options.cursor)
    : null
  const cursorSql = bound
    ? Prisma.sql`AND (e.created_at < ${bound.createdAt} OR (e.created_at = ${bound.createdAt} AND e.id < ${bound.id}))`
    : Prisma.empty

  const ids = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT e.id
    FROM projects_activity_events e
    WHERE e.tenant_id = ${tenantId}
      AND (
        (e.entity_type = 'project' AND e.entity_id = ${projectId})
        OR (e.entity_type = 'issue' AND e.entity_id IN (
          SELECT i.id FROM projects_issues i
          WHERE i.tenant_id = ${tenantId} AND i.project_id = ${projectId}))
        OR (e.entity_type = 'plan' AND e.entity_id IN (
          SELECT p.id FROM projects_plans p
          WHERE p.tenant_id = ${tenantId} AND p.project_id = ${projectId}))
        OR (e.entity_type = 'run' AND e.entity_id IN (
          SELECT r.id FROM projects_runs r
          WHERE r.tenant_id = ${tenantId} AND r.project_id = ${projectId}))
      )
      ${cursorSql}
    ORDER BY e.created_at DESC, e.id DESC
    LIMIT ${limit + 1}
  `)
  const rows = ids.length
    ? await prisma.activityEvent.findMany({
        where: { tenantId, id: { in: ids.map((row) => row.id) } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      })
    : []

  // Labels only for the entities on this page.
  const pageIds = (type: string) => [
    ...new Set(
      rows.filter((row) => row.entityType === type).map((row) => row.entityId)
    ),
  ]
  // Loaded on demand: the Plans public interface reaches Automation, which
  // reaches back into Projects, so a static import would form a load cycle.
  const { listProjectPlanLabels: listPlanLabels } =
    await import('../plans/index.js')
  const [issues, plans, runs] = await Promise.all([
    prisma.issue.findMany({
      where: { tenantId, projectId, id: { in: pageIds('issue') } },
      select: { id: true, identifier: true, title: true },
    }),
    listPlanLabels(tenantId, projectId, pageIds('plan')),
    prisma.run.findMany({
      where: { tenantId, projectId, id: { in: pageIds('run') } },
      select: { id: true, number: true, title: true },
    }),
  ])
  const issueById = new Map(issues.map((i) => [i.id, i]))
  const planById = new Map(plans.map((p) => [p.id, p]))
  const runById = new Map(runs.map((r) => [r.id, r]))

  const hasMore = rows.length > limit
  const paged = hasMore ? rows.slice(0, limit) : rows

  const items: ProjectActivityUnionItem[] = paged.map((row) => {
    const metadata =
      row.metadata &&
      typeof row.metadata === 'object' &&
      !Array.isArray(row.metadata)
        ? (row.metadata as Record<string, unknown>)
        : {}
    const fromValue =
      typeof metadata.from === 'string' || typeof metadata.from === 'number'
        ? String(metadata.from)
        : null
    const toValue =
      typeof metadata.to === 'string' || typeof metadata.to === 'number'
        ? String(metadata.to)
        : null
    const field = typeof metadata.field === 'string' ? metadata.field : null

    let entityType: ProjectActivityUnionItem['entityType'] = 'project'
    let entityLabel = `${project.key} · ${project.name}`
    let href = `/projects/${encodeURIComponent(projectId)}`

    if (row.entityType === 'issue') {
      entityType = 'issue'
      const issue = issueById.get(row.entityId)
      entityLabel = issue
        ? `${issue.identifier} · ${issue.title}`
        : row.entityId
      href = `/issues/${encodeURIComponent(row.entityId)}`
    } else if (row.entityType === 'plan') {
      entityType = 'plan'
      const plan = planById.get(row.entityId)
      entityLabel = plan ? plan.title : row.entityId
      href = `/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(row.entityId)}`
    } else if (row.entityType === 'run') {
      entityType = 'run'
      const run = runById.get(row.entityId)
      entityLabel = run ? `Run #${run.number} · ${run.title}` : row.entityId
      href = `/runs/${encodeURIComponent(row.entityId)}`
    }

    return {
      id: row.id,
      entityType,
      entityId: row.entityId,
      entityLabel,
      href,
      eventType: row.eventType,
      actorKind: normalizeActivityActorKind(row.actorType),
      actorId: row.actorId,
      fromValue,
      toValue,
      field,
      metadata,
      createdAt: fromDbUnixSeconds(row.createdAt),
    }
  })

  const last = items[items.length - 1]
  return {
    data: {
      object: 'projects.project-activity-union',
      projectId,
      items,
      nextCursor: hasMore && last ? encodeProjectActivityCursor(last) : null,
      hasMore,
    },
    error: null,
  }
}
