import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import type {
  AutomationEventRow,
  AutomationRuleRow,
  AutomationRunRow,
  NotificationRow,
} from './automation.serializers.js'

export const MAX_EVENT_ATTEMPTS = 5
export const EVENT_CLAIM_LEASE_SECONDS = 15 * 60
export const RETRY_BASE_DELAY_SECONDS = 30
export const RETRY_MAX_DELAY_SECONDS = 3600

export function computeRetryDelaySeconds(
  attemptsAfterIncrement: number
): number {
  const delay =
    RETRY_BASE_DELAY_SECONDS * 2 ** Math.max(0, attemptsAfterIncrement - 1)
  return Math.min(RETRY_MAX_DELAY_SECONDS, delay)
}

export type OutboxEventData = {
  id: string
  tenantId: string
  type: string
  subjectType: string
  subjectId: string
  payload: Prisma.InputJsonValue
  causationDepth: number
  createdAt: bigint
}

/** Minimal Prisma surface needed to append an outbox row inside another module's transaction. */
export type OutboxWriter = {
  automationEvent: {
    create(args: { data: OutboxEventData }): Promise<unknown>
  }
}

/** The shared Prisma client as an outbox writer for sweep-produced events. */
export function directWriter(): OutboxWriter {
  return prisma as unknown as OutboxWriter
}

export async function appendOutboxEvent(
  client: OutboxWriter,
  data: OutboxEventData
): Promise<void> {
  await client.automationEvent.create({ data })
}

export function buildClaimEventsQuery(now: bigint, limit: number): Prisma.Sql {
  return Prisma.sql`SELECT "id", "tenant_id" AS "tenantId", "type", "subject_type" AS "subjectType", "subject_id" AS "subjectId", "payload", "causation_depth" AS "causationDepth", "attempts", "claimed_at" AS "claimedAt", "processed_at" AS "processedAt", "next_attempt_at" AS "nextAttemptAt", "created_at" AS "createdAt" FROM "projects_automation_events" WHERE "processed_at" IS NULL AND "attempts" < ${MAX_EVENT_ATTEMPTS} AND ("claimed_at" IS NULL OR "claimed_at" <= ${now - BigInt(EVENT_CLAIM_LEASE_SECONDS)}) AND ("next_attempt_at" IS NULL OR "next_attempt_at" <= ${now}) ORDER BY "created_at" ASC LIMIT ${limit} FOR UPDATE SKIP LOCKED`
}

export async function claimEvents(
  limit: number,
  now: bigint
): Promise<AutomationEventRow[]> {
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<AutomationEventRow[]>(
      buildClaimEventsQuery(now, limit)
    )
    if (rows.length > 0) {
      await tx.automationEvent.updateMany({
        where: { id: { in: rows.map((row) => row.id) } },
        data: { claimedAt: now },
      })
    }
    return rows.map((row) => ({
      ...row,
      causationDepth: Number(row.causationDepth),
      attempts: Number(row.attempts),
    }))
  })
}

export async function markEventProcessed(
  eventId: string,
  now: bigint
): Promise<void> {
  await prisma.automationEvent.update({
    where: { id: eventId },
    data: { processedAt: now },
  })
}

export async function recordEventAttempt(
  eventId: string,
  attempts: number,
  nextAttemptAt: bigint | null
): Promise<void> {
  await prisma.automationEvent.update({
    where: { id: eventId },
    data: { attempts, nextAttemptAt, claimedAt: null },
  })
}

export async function existsEventSince(
  tenantId: string,
  type: string,
  subjectType: string,
  subjectId: string,
  since: bigint
): Promise<boolean> {
  const row = await prisma.automationEvent.findFirst({
    where: {
      tenantId,
      type,
      subjectType,
      subjectId,
      createdAt: { gte: since },
    },
    select: { id: true },
  })
  return row !== null
}

export async function listRules(
  tenantId: string
): Promise<AutomationRuleRow[]> {
  const rows = await prisma.automationRule.findMany({
    where: { tenantId, deletedAt: null },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows as unknown as AutomationRuleRow[]
}

export async function listRecordButtonRules(tenantId: string, projectId: string | null) {
  const rows = await prisma.automationRule.findMany({
    where: {
      tenantId, enabled: true, trigger: 'custom-record.button-pressed', deletedAt: null,
      OR: projectId ? [{ projectId }, { projectId: null }] : [{ projectId: null }],
    },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    take: 200,
  })
  return rows as unknown as AutomationRuleRow[]
}

export async function queueRecordButtonEvent(data: OutboxEventData) {
  await prisma.automationEvent.createMany({ data: [data], skipDuplicates: true })
}

export async function retrieveRule(
  tenantId: string,
  id: string
): Promise<AutomationRuleRow | null> {
  const row = await prisma.automationRule.findFirst({
    where: { tenantId, id, deletedAt: null },
  })
  return (row ?? null) as unknown as AutomationRuleRow | null
}

export async function createRule(data: {
  id: string
  tenantId: string
  projectId: string | null
  name: string
  enabled: boolean
  trigger: string
  dateOffset?: Prisma.InputJsonValue | null
  conditions: Prisma.InputJsonValue
  actions: Prisma.InputJsonValue
  webhookSecret: Prisma.InputJsonValue | null
  mode?: string
  priority?: number
  teamId?: string | null
  developmentConditions?: Prisma.InputJsonValue
  savedByUserId: string | null
  createdAt: bigint
  updatedAt: bigint
}): Promise<AutomationRuleRow> {
  const { webhookSecret, dateOffset, ...rest } = data
  const row = await prisma.automationRule.create({
    data: { ...rest, webhookSecret: webhookSecret ?? Prisma.DbNull, dateOffset: dateOffset ?? Prisma.DbNull },
  })
  return row as unknown as AutomationRuleRow
}

export async function updateRule(
  id: string,
  data: Partial<{
    projectId: string | null
    name: string
    enabled: boolean
    trigger: string
    dateOffset: Prisma.InputJsonValue | null
    conditions: Prisma.InputJsonValue
    actions: Prisma.InputJsonValue
    webhookSecret: Prisma.InputJsonValue | null
    mode: string
    priority: number
    teamId: string | null
    developmentConditions: Prisma.InputJsonValue
    savedByUserId: string | null
    updatedAt: bigint
  }>
): Promise<AutomationRuleRow> {
  const { webhookSecret, dateOffset, ...rest } = data
  const row = await prisma.automationRule.update({
    where: { id },
    data: {
      ...rest,
      ...(dateOffset === undefined ? {} : { dateOffset: dateOffset ?? Prisma.DbNull }),
      ...(webhookSecret === undefined
        ? {}
        : { webhookSecret: webhookSecret ?? Prisma.DbNull }),
    },
  })
  return row as unknown as AutomationRuleRow
}

export async function softDeleteRule(id: string, now: bigint): Promise<void> {
  await prisma.automationRule.update({
    where: { id },
    data: { deletedAt: now, updatedAt: now, enabled: false },
  })
}

export async function findRun(
  ruleId: string,
  eventId: string
): Promise<AutomationRunRow | null> {
  const row = await prisma.automationRun.findUnique({
    where: { ruleId_eventId: { ruleId, eventId } },
  })
  return (row ?? null) as unknown as AutomationRunRow | null
}

/** Idempotency lookup: one run per rule, delivery and Issue. */
export async function findDevelopmentRun(
  ruleId: string,
  deliveryId: string,
  issueId: string
): Promise<AutomationRunRow | null> {
  const row = await prisma.automationRun.findUnique({
    where: { ruleId_deliveryId_issueId: { ruleId, deliveryId, issueId } },
  })
  return (row ?? null) as unknown as AutomationRunRow | null
}

export async function recordRun(data: {
  id: string
  tenantId: string
  ruleId: string
  eventId: string
  status: string
  errorCode: string | null
  attempt: number
  responseCode: number | null
  deliveryId?: string | null
  issueId?: string | null
  selectedReason?: string | null
  skipReason?: string | null
  startedAt: bigint
  finishedAt: bigint
  durationMs: number
  createdAt: bigint
}): Promise<AutomationRunRow> {
  const row = await prisma.automationRun.upsert({
    where: { ruleId_eventId: { ruleId: data.ruleId, eventId: data.eventId } },
    create: data,
    update: {
      status: data.status,
      errorCode: data.errorCode,
      attempt: data.attempt,
      responseCode: data.responseCode,
      selectedReason: data.selectedReason ?? null,
      skipReason: data.skipReason ?? null,
      startedAt: data.startedAt,
      finishedAt: data.finishedAt,
      durationMs: data.durationMs,
    },
  })
  return row as unknown as AutomationRunRow
}

export async function listRunsForRule(
  tenantId: string,
  ruleId: string
): Promise<AutomationRunRow[]> {
  const rows = await prisma.automationRun.findMany({
    where: { tenantId, ruleId },
    orderBy: [{ createdAt: 'desc' }],
    take: 100,
  })
  return rows as unknown as AutomationRunRow[]
}

export async function createNotification(data: {
  id: string
  tenantId: string
  userId: string
  kind: string
  title: string
  subjectType: string | null
  subjectId: string | null
  createdAt: bigint
  dedupeKey?: string | null
  reason?: string | null
  actorType?: string | null
  actorId?: string | null
  groupKey?: string | null
}): Promise<NotificationRow> {
  if (data.dedupeKey) {
    // Replays resolve to the existing item and never create a second one.
    const row = await prisma.notification.upsert({
      where: { dedupeKey: data.dedupeKey },
      create: data,
      update: {},
    })
    return row as unknown as NotificationRow
  }
  const row = await prisma.notification.create({ data })
  return row as unknown as NotificationRow
}

/** In the Inbox at `at` (unix seconds): not done, and not still snoozed. */
export function inboxWhere(at = BigInt(Math.floor(Date.now() / 1000))) {
  return {
    archivedAt: null,
    OR: [{ snoozedUntil: null }, { snoozedUntil: { lte: at } }],
  }
}

export type NotificationListFilter = {
  state: 'inbox' | 'done' | 'snoozed'
  reason?: string
}

/** The most rows one Inbox read looks at; older items fall off the end. */
export const NOTIFICATION_READ_LIMIT = 1000

/**
 * A person's items in one state, newest first. `now` (unix seconds) decides
 * whether a snooze has run out, so the state is computed at read time.
 */
export async function listNotificationsForUser(
  tenantId: string,
  userId: string,
  filter: NotificationListFilter = { state: 'inbox' },
  now: number = Math.floor(Date.now() / 1000)
): Promise<NotificationRow[]> {
  const at = BigInt(now)
  const stateWhere =
    filter.state === 'done'
      ? { archivedAt: { not: null } }
      : filter.state === 'snoozed'
        ? { archivedAt: null, snoozedUntil: { gt: at } }
        : inboxWhere(at)
  const rows = await prisma.notification.findMany({
    where: {
      tenantId,
      userId,
      ...stateWhere,
      ...(filter.reason ? { reason: filter.reason } : {}),
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: NOTIFICATION_READ_LIMIT,
  })
  return rows as unknown as NotificationRow[]
}

export function countUnreadNotifications(tenantId: string, userId: string) {
  return prisma.notification.count({
    where: { tenantId, userId, readAt: null, ...inboxWhere() },
  })
}

/** What each unread notification is about, newest first, as the list reads. */
export function listUnreadNotificationSubjects(
  tenantId: string,
  userId: string
) {
  return prisma.notification.findMany({
    where: { tenantId, userId, readAt: null, ...inboxWhere() },
    orderBy: [{ createdAt: 'desc' }],
    take: 100,
    select: { subjectType: true, subjectId: true },
  })
}

export async function updateNotification(
  id: string,
  data: {
    archivedAt?: bigint | null
    snoozedUntil?: bigint | null
    readAt?: bigint | null
  }
): Promise<NotificationRow> {
  const row = await prisma.notification.update({ where: { id }, data })
  return row as unknown as NotificationRow
}

/** Items in the Inbox now (not done, not snoozed) that match every filter. */
export async function markInboxNotificationsDone(
  tenantId: string,
  userId: string,
  filter: { reason?: string; kind?: string; groupKey?: string; ids?: string[] },
  at: bigint
): Promise<number> {
  const result = await prisma.notification.updateMany({
    where: {
      tenantId,
      userId,
      ...inboxWhere(at),
      ...(filter.reason ? { reason: filter.reason } : {}),
      ...(filter.kind ? { kind: filter.kind } : {}),
      ...(filter.groupKey ? { groupKey: filter.groupKey } : {}),
      ...(filter.ids ? { id: { in: filter.ids } } : {}),
    },
    data: { archivedAt: at },
  })
  return result.count
}

/** Marks items done by the key their producer gave them, for example every item of one Run. */
export async function markNotificationsDoneByDedupePrefix(
  tenantId: string,
  prefix: string,
  at: bigint,
  kinds?: readonly string[]
): Promise<number> {
  const result = await prisma.notification.updateMany({
    where: {
      tenantId,
      archivedAt: null,
      dedupeKey: { startsWith: prefix },
      ...(kinds ? { kind: { in: [...kinds] } } : {}),
    },
    data: { archivedAt: at },
  })
  return result.count
}

export async function retrieveNotification(
  tenantId: string,
  id: string
): Promise<NotificationRow | null> {
  const row = await prisma.notification.findFirst({ where: { tenantId, id } })
  return (row ?? null) as unknown as NotificationRow | null
}

export async function markNotificationRead(
  id: string,
  readAt: bigint
): Promise<NotificationRow> {
  // Opening an item that came back from a snooze ends the snooze.
  const row = await prisma.notification.update({
    where: { id },
    data: { readAt, snoozedUntil: null },
  })
  return row as unknown as NotificationRow
}

export async function listTenantIdentities(): Promise<
  Array<{ id: string; organizationId: string }>
> {
  return prisma.tenant.findMany({
    select: { id: true, organizationId: true },
  })
}

export async function notificationPostSubjects(
  tenantId: string,
  ids: string[]
) {
  return prisma.discussion.findMany({
    where: { tenantId, id: { in: ids }, deletedAt: null },
    select: { id: true, projectId: true, title: true, body: true },
  })
}
