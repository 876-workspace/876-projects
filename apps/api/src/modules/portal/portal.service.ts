import { getError, type ProjectsError } from '../../http/errors.js'
import * as collaboration from '../collaboration/index.js'
import * as comments from '../comments/index.js'
import * as discussions from '../discussions/index.js'
import * as finance from '../finance/index.js'
import * as issues from '../issues/index.js'
import * as time from '../time/index.js'
import * as workStructure from '../work-structure/index.js'
import { goalDetails } from '../work-structure/index.js'
import * as attachments from './attachment-links.service.js'
import type { ClientGrantRow } from './client-grants.serializers.js'
import type { PortalScopeInput } from './portal-auth.js'
import type { PortalActivityQuery, PortalListQuery } from './portal.schemas.js'
import {
  serializePortalAttachment,
  serializePortalComment,
  serializePortalDiscussion,
  serializePortalDiscussionPost,
  serializePortalIssue,
  serializePortalGoal,
  serializePortalGoalComment,
  type PortalActivityItem,
  type PortalAttachment,
  type PortalComment,
  type PortalDiscussion,
  type PortalDiscussionPost,
  type PortalInvoice,
  type PortalIssue,
  type PortalGoal,
  type PortalGoalComment,
  type PortalGoalHours,
} from './portal.serializers.js'

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export type PortalScope = PortalScopeInput

function sectionError(
  scope: PortalScope,
  flag: keyof Pick<
    ClientGrantRow,
    'allowComments' | 'allowDiscussions' | 'allowFiles' | 'allowTime' | 'allowInvoices'
  >,
  capability: 'view' | 'comment' | 'view_invoices'
): ProjectsError | null {
  const allowed =
    'contact' in scope
      ? scope.contact.capabilities.has(capability)
      : scope.grant[flag]
  return allowed ? null : getError('projects/portal-forbidden')
}

function authorComment(scope: PortalScope, body: string) {
  return {
    authorUserId: scope.portalUserId,
    body:
      'contact' in scope
        ? `**Client contact ${scope.contact.contactId}**\n\n${body}`
        : body,
  }
}

function toHours(minutes: number): number {
  return Math.round((minutes / 60) * 100) / 100
}

export async function listIssues(
  scope: PortalScope,
  query: PortalListQuery
): Promise<ServiceResult<{ items: PortalIssue[]; hasMore: boolean }>> {
  const result = await issues.listVisibleIssues(
    scope.organizationId,
    scope.projectId,
    query
  )
  if (result.error) return { data: null, error: result.error }
  return {
    data: {
      items: result.data.items.map(serializePortalIssue),
      hasMore: result.data.hasMore,
    },
    error: null,
  }
}

export async function retrieveIssue(
  scope: PortalScope,
  issueRef: string
): Promise<ServiceResult<PortalIssue>> {
  const result = await issues.retrieveVisibleIssue(
    scope.organizationId,
    scope.projectId,
    issueRef
  )
  if (result.error) return { data: null, error: result.error }
  return { data: serializePortalIssue(result.data), error: null }
}

export async function listIssueComments(
  scope: PortalScope,
  issueRef: string
): Promise<ServiceResult<PortalComment[]>> {
  const denied = sectionError(scope, 'allowComments', 'view')
  if (denied) return { data: null, error: denied }
  const issue = await issues.retrieveVisibleIssue(
    scope.organizationId,
    scope.projectId,
    issueRef
  )
  if (issue.error) return { data: null, error: issue.error }
  const result = await comments.listVisibleComments(
    scope.organizationId,
    issue.data.identifier
  )
  if (result.error) return { data: null, error: result.error }
  return {
    data: result.data.map(serializePortalComment),
    error: null,
  }
}

export async function listGoals(
  scope: PortalScope,
  query: PortalListQuery
): Promise<ServiceResult<{ items: PortalGoal[]; hasMore: boolean }>> {
  const result = await workStructure.listVisibleGoals(
    scope.organizationId,
    scope.projectId,
    query
  )
  if (result.error) return { data: null, error: result.error }
  const limit = Math.min(Math.max(query.limit ?? 25, 1), 100)
  const hasMore = result.data.length > limit
  const paged = hasMore ? result.data.slice(0, limit) : result.data
  return {
    data: { items: paged.map(serializePortalGoal), hasMore },
    error: null,
  }
}

export async function retrieveGoal(
  scope: PortalScope,
  goalId: string
): Promise<ServiceResult<PortalGoal>> {
  const result = await workStructure.retrieveVisibleGoal(
    scope.organizationId,
    scope.projectId,
    goalId
  )
  if (result.error) return { data: null, error: result.error }
  return { data: serializePortalGoal(result.data), error: null }
}

export async function listGoalComments(
  scope: PortalScope,
  goalId: string
): Promise<ServiceResult<PortalGoalComment[]>> {
  const denied = sectionError(scope, 'allowComments', 'view')
  if (denied) return { data: null, error: denied }
  const goal = await workStructure.retrieveVisibleGoal(
    scope.organizationId,
    scope.projectId,
    goalId
  )
  if (goal.error) return { data: null, error: goal.error }
  const result = await goalDetails.listVisibleGoalComments(
    scope.organizationId,
    goal.data.id
  )
  if (result.error) return { data: null, error: result.error }
  return {
    data: result.data.map(serializePortalGoalComment),
    error: null,
  }
}

export async function listDiscussions(
  scope: PortalScope,
  query: PortalListQuery
): Promise<ServiceResult<{ items: PortalDiscussion[]; hasMore: boolean }>> {
  const denied = sectionError(scope, 'allowDiscussions', 'view')
  if (denied) return { data: null, error: denied }
  const result = await discussions.listDiscussions(
    scope.organizationId,
    scope.projectId,
    query,
    true
  )
  if (result.error) return { data: null, error: result.error }
  return {
    data: {
      items: result.data.items
        .filter((item) => item.clientVisible)
        .map(serializePortalDiscussion),
      hasMore: result.data.hasMore,
    },
    error: null,
  }
}

export async function retrieveDiscussion(
  scope: PortalScope,
  discussionId: string,
  query: PortalListQuery = {}
): Promise<
  ServiceResult<{
    discussion: PortalDiscussion
    posts: PortalDiscussionPost[]
    repliesHasMore: boolean
  }>
> {
  const denied = sectionError(scope, 'allowDiscussions', 'view')
  if (denied) return { data: null, error: denied }
  const result = await discussions.retrieveDiscussion(
    scope.organizationId,
    scope.projectId,
    discussionId
  )
  if (result.error) return { data: null, error: result.error }
  if (!result.data.clientVisible)
    return { data: null, error: getError('projects/discussion-not-found') }
  const posts = await discussions.listPosts(
    scope.organizationId,
    scope.projectId,
    result.data.id,
    query
  )
  if (posts.error) return { data: null, error: posts.error }
  return {
    data: {
      discussion: serializePortalDiscussion(result.data),
      repliesHasMore: posts.data.hasMore,
      posts: posts.data.items.map(serializePortalDiscussionPost),
    },
    error: null,
  }
}

export async function listAttachments(
  scope: PortalScope,
  query: PortalListQuery
): Promise<ServiceResult<{ items: PortalAttachment[]; hasMore: boolean }>> {
  const denied = sectionError(scope, 'allowFiles', 'view')
  if (denied) return { data: null, error: denied }
  const result = await attachments.listAttachmentLinks(
    scope.organizationId,
    scope.projectId,
    query
  )
  if (result.error) return { data: null, error: result.error }
  const visible = result.data.items.filter((item) => item.clientVisible)
  return {
    data: {
      items: visible.map((item) =>
        serializePortalAttachment({
          id: item.id,
          tenantId: item.tenantId,
          projectId: item.projectId,
          issueId: item.issueId,
          goalId: item.goalId,
          url: item.url,
          name: item.name,
          clientVisible: item.clientVisible,
          createdBy: item.createdBy,
          createdAt: item.createdAt,
          updatedAt: item.updatedAt,
        })
      ),
      hasMore: result.data.hasMore,
    },
    error: null,
  }
}

async function visibleSubjectIds(scope: PortalScope): Promise<{
  issueIds: Set<string>
  goalIds: Set<string>
}> {
  const issueIds = new Set<string>()
  const goalIds = new Set<string>()
  let startingAfter: string | undefined
  for (;;) {
    const page = await issues.listVisibleIssues(
      scope.organizationId,
      scope.projectId,
      {
        limit: 100,
        ...(startingAfter ? { starting_after: startingAfter } : {}),
      }
    )
    if (page.error || !page.data) break
    for (const item of page.data.items) issueIds.add(item.id)
    if (!page.data.hasMore) break
    startingAfter = page.data.items[page.data.items.length - 1]?.id
    if (!startingAfter) break
  }
  const visibleGoals = await workStructure.listVisibleGoals(
    scope.organizationId,
    scope.projectId,
    { limit: 100 }
  )
  if (!visibleGoals.error && visibleGoals.data)
    for (const goal of visibleGoals.data)
      goalIds.add(goal.id)
  return { issueIds, goalIds }
}

export async function listActivity(
  scope: PortalScope,
  query: PortalActivityQuery
): Promise<
  ServiceResult<{
    items: PortalActivityItem[]
    nextCursor: string | null
    hasMore: boolean
  }>
> {
  const subjects = await visibleSubjectIds(scope)
  const result = await collaboration.listActivityForScope(
    scope.tenantId,
    scope.projectId,
    query
  )
  if (result.error) return { data: null, error: result.error }
  const items: PortalActivityItem[] = []
  for (const item of result.data.items) {
    if (item.kind === 'issue-event' && !subjects.issueIds.has(item.subjectId))
      continue
    if (
      item.kind === 'goal-event' &&
      !subjects.goalIds.has(item.subjectId)
    )
      continue
    if (item.kind !== 'issue-event' && item.kind !== 'goal-event') continue
    items.push({
      object: 'portal.activity-item',
      id: item.id,
      kind: item.kind,
      subjectType: item.subjectType,
      subjectId: item.subjectId,
      type: item.type,
      createdAt: item.createdAt,
    })
  }
  return {
    data: {
      items,
      nextCursor: result.data.nextCursor,
      hasMore: result.data.hasMore,
    },
    error: null,
  }
}

export async function getTimeByGoal(
  scope: PortalScope
): Promise<ServiceResult<PortalGoalHours[]>> {
  const denied = sectionError(scope, 'allowTime', 'view')
  if (denied) return { data: null, error: denied }
  const entries = await time.listTimeEntries(scope.organizationId, {
    projectId: scope.projectId,
  })
  if (entries.error) return { data: null, error: entries.error }
  const visibleGoals = await workStructure.listVisibleGoals(
    scope.organizationId,
    scope.projectId,
    { limit: 100 }
  )
  const names = new Map<string, string>()
  if (!visibleGoals.error && visibleGoals.data)
    for (const goal of visibleGoals.data)
      names.set(goal.id, goal.name)

  const minutesByGoal = new Map<string | null, number>()
  for (const entry of entries.data) {
    if (entry.durationMinutes === null || entry.durationMinutes === undefined)
      continue
    const key = entry.goalId ?? null
    minutesByGoal.set(
      key,
      (minutesByGoal.get(key) ?? 0) + entry.durationMinutes
    )
  }
  const goals: PortalGoalHours[] = []
  for (const [goalId, minutes] of minutesByGoal) {
    goals.push({
      object: 'portal.goal-hours',
      goalId,
      goalName: goalId ? (names.get(goalId) ?? null) : null,
      hours: toHours(minutes),
    })
  }
  goals.sort((left, right) => right.hours - left.hours)
  return { data: goals, error: null }
}

export async function listInvoices(
  scope: PortalScope
): Promise<ServiceResult<PortalInvoice[]>> {
  const denied = sectionError(scope, 'allowInvoices', 'view_invoices')
  if (denied) return { data: null, error: denied }
  const result =
    'contact' in scope
      ? await finance.listBilledInvoices(
          scope.organizationId,
          scope.projectId,
          scope.contact.billingCustomerId
        )
      : await finance.listBilledInvoices(scope.organizationId, scope.projectId)
  if (result.error) return { data: null, error: result.error }
  return {
    data: result.data.map((invoice) => ({
      object: 'portal.invoice' as const,
      invoiceId: invoice.invoiceId,
      status: invoice.status,
      billedHours: toHours(invoice.billedMinutes),
      entryCount: invoice.entryCount,
    })),
    error: null,
  }
}

function revokedGrantError(scope: PortalScope): ProjectsError | null {
  if ('contact' in scope) return null
  if (scope.grant.revokedAt !== null)
    return getError('projects/client-grant-not-found')
  if (scope.grant.projectId !== scope.projectId)
    return getError('projects/client-grant-not-found')
  if (scope.grant.userId !== scope.portalUserId)
    return getError('projects/client-grant-not-found')
  if (scope.grant.tenantId !== scope.tenantId)
    return getError('projects/client-grant-not-found')
  return null
}

export async function createIssueComment(
  scope: PortalScope,
  issueRef: string,
  body: { body: string }
): Promise<ServiceResult<PortalComment>> {
  const revoked = revokedGrantError(scope)
  if (revoked) return { data: null, error: revoked }
  const denied = sectionError(scope, 'allowComments', 'comment')
  if (denied) return { data: null, error: denied }
  const issue = await issues.retrieveVisibleIssue(
    scope.organizationId,
    scope.projectId,
    issueRef
  )
  if (issue.error) return { data: null, error: issue.error }
  const created = await comments.create(
    scope.organizationId,
    issue.data.identifier,
    authorComment(scope, body.body)
  )
  if (created.error) return { data: null, error: created.error }
  const visibility = await comments.setCommentVisibility(
    scope.organizationId,
    issue.data.identifier,
    created.data.id,
    true
  )
  if (visibility.error) return { data: null, error: visibility.error }
  return {
    data: serializePortalComment({
      id: created.data.id,
      issueId: created.data.issueId,
      authorUserId: created.data.authorUserId,
      body: created.data.body,
      createdAt: created.data.createdAt,
      updatedAt: created.data.updatedAt,
    }),
    error: null,
  }
}

export async function createGoalComment(
  scope: PortalScope,
  goalId: string,
  body: { body: string }
): Promise<ServiceResult<PortalGoalComment>> {
  const revoked = revokedGrantError(scope)
  if (revoked) return { data: null, error: revoked }
  const denied = sectionError(scope, 'allowComments', 'comment')
  if (denied) return { data: null, error: denied }
  const goal = await workStructure.retrieveVisibleGoal(
    scope.organizationId,
    scope.projectId,
    goalId
  )
  if (goal.error) return { data: null, error: goal.error }
  const created = await goalDetails.createComment(
    scope.organizationId,
    goal.data.id,
    authorComment(scope, body.body)
  )
  if (created.error) return { data: null, error: created.error }
  const visibility = await goalDetails.setGoalCommentVisibility(
    scope.organizationId,
    goal.data.id,
    created.data.id,
    true
  )
  if (visibility.error) return { data: null, error: visibility.error }
  return {
    data: serializePortalGoalComment({
      id: created.data.id,
      goalId: created.data.goalId,
      authorUserId: created.data.authorUserId,
      body: created.data.body,
      createdAt: created.data.createdAt,
      updatedAt: created.data.updatedAt,
    }),
    error: null,
  }
}

export async function createDiscussionPost(
  scope: PortalScope,
  discussionId: string,
  body: { body: string; requestId?: string }
): Promise<ServiceResult<PortalDiscussionPost>> {
  const revoked = revokedGrantError(scope)
  if (revoked) return { data: null, error: revoked }
  const denied = sectionError(scope, 'allowDiscussions', 'comment')
  if (denied) return { data: null, error: denied }
  const existing = await discussions.retrieveDiscussion(
    scope.organizationId,
    scope.projectId,
    discussionId
  )
  if (existing.error) return { data: null, error: existing.error }
  if (!existing.data.clientVisible)
    return { data: null, error: getError('projects/discussion-not-found') }
  if (existing.data.locked && !body.requestId)
    return { data: null, error: getError('projects/discussion-locked') }
  const created = await discussions.createPost(
    scope.organizationId,
    scope.projectId,
    existing.data.id,
    {
      ...authorComment(scope, body.body),
      ...(body.requestId ? { requestId: body.requestId } : {}),
    }
  )
  if (created.error) return { data: null, error: created.error }
  return { data: serializePortalDiscussionPost(created.data), error: null }
}
