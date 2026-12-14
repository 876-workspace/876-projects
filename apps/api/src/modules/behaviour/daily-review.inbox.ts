import {
  dailyReviewNotifyResultSchema,
  type DailyReview,
  type DailyReviewNotifyResult,
} from '@876/projects/contracts'

import { prisma } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { loadCoreTeamPeople } from '../../platform/team-identity.js'
import * as automation from '../automation/index.js'
import * as tenants from '../tenants/index.js'
import {
  isOrganizationAdminRole,
  resolveProjectScope,
  type KnowledgeActor,
} from '../software/knowledge.actor.js'
import { getDailyReview, parseUtcDateWindow } from './daily-review.service.js'

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`

export function formatDailyReviewInboxTitle(review: DailyReview): string {
  const changeCount = review.changed.reduce(
    (sum, group) => sum + group.changes.length,
    0
  )
  const parts: string[] = []
  if (changeCount > 0) parts.push(plural(changeCount, 'change'))
  if (review.needsYou.length > 0)
    parts.push(`${plural(review.needsYou.length, 'question')} need you`)
  if (review.differs.length > 0)
    parts.push(`${review.differs.length} differs from agreed`)
  const closeout = review.mergedCloseout
  if (closeout?.items.length)
    parts.push(`${closeout.items.length}${closeout.more ? '+' : ''} merged ${closeout.items.length === 1 && !closeout.more ? 'Issue' : 'Issues'} still open`)
  if (parts.length === 0) {
    return `Daily review (${review.date}): Nothing changed`
  }
  return `Daily review (${review.date}): ${parts.join(', ')}`
}

export function hasNewDailyReviewContent(review: DailyReview): boolean {
  return review.changed.length > 0 || review.needsYou.length > 0 ||
    review.differs.length > 0 || review.worthReading.length > 0 ||
    Boolean(review.mergedCloseout?.items.some((issue) =>
      issue.mergedAt >= review.window.startAt && issue.mergedAt <= review.window.endAt
    ))
}

/**
 * Emits at most one daily review Inbox item per user per UTC day.
 * Deduplicated via `Notification.dedupeKey = daily-review:<tenantId>:<userId>:<date>`,
 * respects user notification preferences (`daily_review`), and evaluates the
 * review under that user's own project visibility so private projects never leak.
 */
export async function sendDailyReviewInboxForUser(params: {
  organizationId: string
  tenantId: string
  userId: string
  date?: string
  project?: string
  includeEmpty?: boolean
}): Promise<{ created: boolean; notificationId: string | null }> {
  const enabled = await automation.isNotificationEnabled(
    params.tenantId,
    params.userId,
    'daily_review'
  )
  if (!enabled) return { created: false, notificationId: null }

  const userActor: KnowledgeActor = {
    kind: 'person',
    userId: params.userId,
    executionId: null,
    delegatedProjectId: null,
    organizationId: params.organizationId,
  }
  const reviewRes = await getDailyReview(userActor, params.organizationId, {
    date: params.date,
    project: params.project,
  })
  if (reviewRes.error || !reviewRes.data) {
    return { created: false, notificationId: null }
  }
  const review = reviewRes.data
  if (!params.includeEmpty && !hasNewDailyReviewContent(review)) {
    return { created: false, notificationId: null }
  }

  const dedupeKey = `daily-review:${params.tenantId}:${params.userId}:${review.date}`
  const existing = await prisma.notification?.findFirst?.({
    where: { tenantId: params.tenantId, dedupeKey },
    select: { id: true },
  })
  if (existing) {
    return { created: false, notificationId: existing.id }
  }

  const created = await automation.createNotificationRecord(params.tenantId, {
    userId: params.userId,
    kind: 'daily_review',
    title: formatDailyReviewInboxTitle(review),
    subjectType: 'daily-review',
    subjectId: review.date,
    dedupeKey,
    preferenceChecked: true,
  })
  return { created: Boolean(created), notificationId: created?.id ?? null }
}

async function resolveDailyReviewRecipients(
  tenantId: string,
  options: {
    projectId?: string | null
    explicitUserIds?: readonly string[]
  } = {}
): Promise<string[]> {
  if (options.explicitUserIds && options.explicitUserIds.length > 0) {
    return [...new Set(options.explicitUserIds)]
  }
  const projectFilter = options.projectId ? { id: options.projectId } : {}
  const memberProjectFilter = options.projectId
    ? { projectId: options.projectId }
    : {}
  const [projects, members] = await Promise.all([
    prisma.project.findMany({
      where: {
        tenantId,
        archivedAt: null,
        leadUserId: { not: null },
        ...projectFilter,
      },
      select: { leadUserId: true },
      take: 200,
    }),
    prisma.projectMember.findMany({
      where: {
        tenantId,
        role: { in: ['lead', 'editor'] },
        ...memberProjectFilter,
      },
      select: { userId: true },
      distinct: ['userId'],
      take: 200,
    }),
  ])
  const ids = new Set<string>()
  for (const project of projects) {
    if (project.leadUserId) ids.add(project.leadUserId)
  }
  for (const member of members) {
    if (member.userId) ids.add(member.userId)
  }
  return [...ids]
}

async function isActiveOrganizationAdmin(
  organizationId: string,
  caller: KnowledgeActor
): Promise<boolean> {
  if (caller.denied) return false
  if (caller.memberType !== undefined) {
    return Boolean(caller.isAdmin && caller.memberType === 'member')
  }
  const lookupUserId = caller.userId ?? caller.attestedUserId ?? null
  const people = await loadCoreTeamPeople(organizationId)
  const matches = lookupUserId
    ? people.filter((person) => person.userId === lookupUserId)
    : caller.membershipId
      ? people.filter((person) => person.membershipId === caller.membershipId)
      : []
  if (matches.length !== 1) return false
  const person = matches[0]!
  return (
    person.status === 'active' &&
    person.projectsAccess &&
    person.memberType === 'member' &&
    isOrganizationAdminRole(person.organizationRole)
  )
}

export async function notifyDailyReviewForOrganization(
  organizationId: string,
  options: {
    date?: string
    project?: string
    userIds?: readonly string[]
    includeEmpty?: boolean
  } = {},
  caller?: KnowledgeActor
): Promise<ServiceResult<DailyReviewNotifyResult>> {
  const parsedWindow = parseUtcDateWindow(options.date)
  if (parsedWindow.error) return { data: null, error: parsedWindow.error }
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) {
    return { data: null, error: getError('projects/tenant-not-found') }
  }

  let scopedProjectId: string | null = null
  if (caller) {
    if (caller.kind === 'agent' || caller.operatorRead || caller.denied) {
      return { data: null, error: getError('projects/forbidden') }
    }
    const isPersonBacked =
      caller.kind === 'person' ||
      Boolean(caller.attestedUserId) ||
      Boolean(caller.membershipId)
    if (options.project) {
      const scope = await resolveProjectScope(
        organizationId,
        options.project,
        { ...caller, organizationId: caller.organizationId ?? organizationId },
        'read'
      )
      if (scope.error) return { data: null, error: scope.error }
      scopedProjectId = scope.scope.projectId
    }
    if (
      isPersonBacked &&
      !(await isActiveOrganizationAdmin(organizationId, caller))
    ) {
      return { data: null, error: getError('projects/forbidden') }
    }
  } else if (options.project) {
    const scope = await resolveProjectScope(
      organizationId,
      options.project,
      {
        kind: 'service',
        userId: null,
        executionId: null,
        delegatedProjectId: null,
      },
      'read'
    )
    if (scope.error) return { data: null, error: scope.error }
    scopedProjectId = scope.scope.projectId
  }

  const recipients = await resolveDailyReviewRecipients(tenant.id, {
    projectId: scopedProjectId,
    explicitUserIds: options.userIds,
  })
  let notified = 0
  let skipped = 0
  for (const userId of recipients) {
    const res = await sendDailyReviewInboxForUser({
      organizationId,
      tenantId: tenant.id,
      userId,
      date: parsedWindow.window.date,
      project: scopedProjectId ?? options.project,
      includeEmpty: options.includeEmpty,
    })
    if (res.created) notified += 1
    else skipped += 1
  }
  return {
    data: dailyReviewNotifyResultSchema.parse({
      object: 'projects.daily-review-notify',
      date: parsedWindow.window.date,
      notified,
      skipped,
    }),
    error: null,
  }
}

/**
 * Scheduled daily sweep across all tenants: creates at most one Inbox item
 * per recipient per UTC day. Safe to re-run because of `dedupeKey`.
 */
export async function sweepDailyReviewInbox(
  date?: string
): Promise<{ tenants: number; notified: number; skipped: number }> {
  const tenantRows = await prisma.tenant.findMany({
    select: { id: true, organizationId: true },
    take: 500,
  })
  let notified = 0
  let skipped = 0
  for (const tenant of tenantRows) {
    const res = await notifyDailyReviewForOrganization(tenant.organizationId, {
      date,
    })
    if (res.data) {
      notified += res.data.notified
      skipped += res.data.skipped
    }
  }
  return { tenants: tenantRows.length, notified, skipped }
}
