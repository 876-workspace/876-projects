import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as automation from '../automation/index.js'
import * as issues from '../issues/index.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import * as workStructure from '../work-structure/index.js'
import * as repository from './followers.repository.js'
import type { FollowClient, FollowSeed } from './followers.repository.js'
import type {
  FollowBody,
  ListFollowersQuery,
  SubscriptionSubject,
} from './followers.schemas.js'
import {
  serializeFollower,
  type SerializedFollower,
} from './followers.serializers.js'
import { parseMentionedUserIds } from './mentions.js'

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export type PaginatedFollowers = {
  items: SerializedFollower[]
  hasMore: boolean
  totalCount: number | null
}

function now() {
  return toDbUnixSeconds(nowUnixSeconds())
}

async function resolveSubject(
  tenantId: string,
  subjectType: string,
  subjectId: string
): Promise<{ id: string; error: null } | { id: null; error: ProjectsError }> {
  if (subjectType === 'project') {
    const project = await projects.resolveProject(tenantId, subjectId)
    return project
      ? { id: project.id, error: null }
      : { id: null, error: getError('projects/project-not-found') }
  }
  if (subjectType === 'work-item') {
    const issue = await issues.resolveIssue(tenantId, subjectId)
    return issue && issue.deletedAt === null
      ? { id: issue.id, error: null }
      : { id: null, error: getError('projects/issue-not-found') }
  }
  const goal = await workStructure.resolveGoalById(tenantId, subjectId)
  return goal
    ? { id: goal.id, error: null }
    : { id: null, error: getError('projects/goal-not-found') }
}

/**
 * Records follows inside the caller's transaction. Owning services pass
 * their transaction client so creator/assignee/mentioned follows commit
 * atomically with the mutation that caused them.
 */
export async function ensureFollows(
  client: FollowClient,
  tenantId: string,
  follows: FollowSeed[]
): Promise<void> {
  const wanted = follows.filter((follow) => follow.userId.trim().length > 0)
  if (wanted.length === 0) return
  await repository.upsertFollows(client, {
    id: () => generateId('follower'),
    tenantId,
    follows: wanted,
    createdAt: now(),
  })
}

export async function follow(
  organizationId: string,
  body: FollowBody
): Promise<ServiceResult<SerializedFollower>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const subject = await resolveSubject(
    tenant.id,
    body.subjectType,
    body.subjectId
  )
  if (subject.error) return { data: null, error: subject.error }

  const created = await repository.followOne(tenant.id, {
    id: generateId('follower'),
    subjectType: body.subjectType,
    subjectId: subject.id,
    userId: body.userId,
    createdAt: now(),
  })
  return { data: serializeFollower(created), error: null }
}

export async function unfollow(
  organizationId: string,
  subjectType: string,
  subjectId: string,
  userId: string
): Promise<ServiceResult<{ unfollowed: boolean }>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const subject = await resolveSubject(tenant.id, subjectType, subjectId)
  if (subject.error) return { data: null, error: subject.error }
  const removed = await repository.removeFollow(
    tenant.id,
    subjectType,
    subject.id,
    userId,
    generateId('follower'),
    now()
  )
  return { data: { unfollowed: removed }, error: null }
}

export async function list(
  organizationId: string,
  query: ListFollowersQuery
): Promise<ServiceResult<PaginatedFollowers>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const subject = await resolveSubject(
    tenant.id,
    query.subjectType,
    query.subjectId
  )
  if (subject.error) return { data: null, error: subject.error }
  const limit = Math.min(Math.max(query.limit ?? 25, 1), 100)
  const rows = await repository.listForSubject(
    tenant.id,
    query.subjectType,
    subject.id,
    { limit, startingAfter: query.starting_after, userId: query.userId }
  )
  const hasMore = rows.length > limit
  const paged = hasMore ? rows.slice(0, limit) : rows
  return {
    data: {
      items: paged.map(serializeFollower),
      hasMore,
      totalCount: null,
    },
    error: null,
  }
}

export async function notifyMentionedUsers(params: {
  tenantId: string
  userIds: string[]
  subjectType: string
  subjectId: string
  title: string
}): Promise<void> {
  const recipients = await automation.filterEnabledRecipients(
    params.tenantId,
    'mention',
    params.userIds
  )
  for (const userId of recipients) {
    await automation.createNotificationRecord(params.tenantId, {
      userId,
      preferenceChecked: true,
      kind: 'mention',
      title: params.title,
      subjectType: params.subjectType,
      subjectId: params.subjectId,
    })
  }
}

export function mentionedUserIds(
  body: string,
  authorUserId?: string | null
): string[] {
  return parseMentionedUserIds(body, { selfUserId: authorUserId ?? null })
}

/**
 * Records follows outside an owning-service transaction. Transactional
 * callers use `ensureFollows` with their own client instead.
 */
export async function ensureFollowsForTenant(
  tenantId: string,
  follows: FollowSeed[]
): Promise<void> {
  const wanted = follows.filter((follow) => follow.userId.trim().length > 0)
  if (wanted.length === 0) return
  await repository.upsertTenantFollows({
    id: () => generateId('follower'),
    tenantId,
    follows: wanted,
    createdAt: now(),
  })
}

/** Read authorization owned by the Issues module (Team access), supplied by the caller. */
export type IssueReadAccess = (issueId: string) => Promise<boolean>

export type SerializedSubscription = {
  object: 'projects.subscription'
  subjectType: SubscriptionSubject['subjectType']
  subjectId: string
  userId: string
  subscribed: boolean
  /** True when the user explicitly unsubscribed; automatic follows respect it. */
  optedOut: boolean
}

async function resolveReadableSubject(
  tenantId: string,
  subject: SubscriptionSubject,
  canReadIssue: IssueReadAccess
): Promise<{ id: string; error: null } | { id: null; error: ProjectsError }> {
  const resolved = await resolveSubject(
    tenantId,
    subject.subjectType,
    subject.subjectId
  )
  if (resolved.error) return resolved
  if (
    subject.subjectType === 'work-item' &&
    !(await canReadIssue(resolved.id))
  )
    return { id: null, error: getError('projects/issue-not-found') }
  return resolved
}

async function withReadableSubject<T>(
  organizationId: string,
  subject: SubscriptionSubject,
  canReadIssue: IssueReadAccess,
  run: (tenantId: string, subjectId: string) => Promise<T>
): Promise<ServiceResult<T>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const resolved = await resolveReadableSubject(tenant.id, subject, canReadIssue)
  if (resolved.error) return { data: null, error: resolved.error }
  return { data: await run(tenant.id, resolved.id), error: null }
}

function subscription(
  subject: SubscriptionSubject,
  subjectId: string,
  userId: string,
  row: { unsubscribed: boolean } | null
): SerializedSubscription {
  return {
    object: 'projects.subscription',
    subjectType: subject.subjectType,
    subjectId,
    userId,
    subscribed: row !== null && !row.unsubscribed,
    optedOut: row?.unsubscribed === true,
  }
}

export function subscriptionStatus(
  organizationId: string,
  subject: SubscriptionSubject,
  userId: string,
  canReadIssue: IssueReadAccess
) {
  return withReadableSubject(
    organizationId,
    subject,
    canReadIssue,
    async (tenantId, subjectId) =>
      subscription(
        subject,
        subjectId,
        userId,
        await repository.findFollow(
          tenantId,
          subject.subjectType,
          subjectId,
          userId
        )
      )
  )
}

export function subscribe(
  organizationId: string,
  subject: SubscriptionSubject,
  userId: string,
  canReadIssue: IssueReadAccess
) {
  return withReadableSubject(
    organizationId,
    subject,
    canReadIssue,
    async (tenantId, subjectId) => {
      await repository.followOne(tenantId, {
        id: generateId('follower'),
        subjectType: subject.subjectType,
        subjectId,
        userId,
        createdAt: now(),
      })
      return subscription(subject, subjectId, userId, { unsubscribed: false })
    }
  )
}

export function unsubscribe(
  organizationId: string,
  subject: SubscriptionSubject,
  userId: string,
  canReadIssue: IssueReadAccess
) {
  return withReadableSubject(
    organizationId,
    subject,
    canReadIssue,
    async (tenantId, subjectId) => {
      await repository.removeFollow(
        tenantId,
        subject.subjectType,
        subjectId,
        userId,
        generateId('follower'),
        now()
      )
      return subscription(subject, subjectId, userId, { unsubscribed: true })
    }
  )
}
