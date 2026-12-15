import type { Request, Response } from 'express'
import { z } from 'zod'

import { prisma } from '../../db/index.js'
import {
  sendProjectsError,
  sendProjectsList,
  sendProjectsResult,
} from '../../http/result.js'
import { getSessionUserId } from '../../http/session-auth.js'
import { listPageProjects } from '../docs/index.js'
import { listPlanProjects } from '../plans/index.js'
import {
  canReadSharedScope,
  canWriteSharedScope,
  effectiveTeamPrincipal,
  getRequestProjectAccessScope,
  resolveProjectActor,
  resolveProjectScope,
  type AccessibleProjectScope,
} from '../software/project-access.js'
import * as tenants from '../tenants/index.js'
import * as teams from '../teams/index.js'
import { updateNotificationPreferencesBodySchema } from './notification-preferences.schemas.js'
import * as preferences from './notification-preferences.service.js'
import {
  createRuleBodySchema,
  drainBodySchema,
  inboxListQuerySchema,
  listNotificationsQuerySchema,
  markNotificationsDoneBodySchema,
  snoozeNotificationBodySchema,
  notificationParamsSchema,
  organizationParamsSchema,
  previewRuleBodySchema,
  ruleParamsSchema,
  testRuleBodySchema,
  updateRuleBodySchema,
} from './automation.schemas.js'
import * as service from './automation.service.js'

const testRuleWithScopeSchema = testRuleBodySchema.extend({
  projectId: z.string().trim().min(1).optional(),
})

async function checkRuleProjectAccess(
  req: Request,
  res: Response,
  organizationId: string,
  ruleId: string,
  access: 'read' | 'write'
): Promise<boolean> {
  const scope = getRequestProjectAccessScope(res)
  if (!scope || scope.unrestricted) return true
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) {
    sendProjectsError(res, 'projects/tenant-not-found')
    return false
  }
  const rule = await prisma.automationRule.findFirst({
    where: { tenantId: tenant.id, id: ruleId, deletedAt: null },
    select: { projectId: true },
  })
  if (!rule) {
    sendProjectsError(res, 'projects/automation-rule-not-found')
    return false
  }
  const actor = await resolveProjectActor(req, res, tenant.id)
  if (rule.projectId) {
    const checked = await resolveProjectScope(
      organizationId,
      rule.projectId,
      actor,
      access,
      { notFoundCode: 'projects/automation-rule-not-found' }
    )
    if (checked.error) {
      sendProjectsResult(res, { data: null, error: checked.error })
      return false
    }
    return true
  }
  if (access === 'read') {
    if (!canReadSharedScope(actor)) {
      sendProjectsError(res, 'projects/automation-rule-not-found')
      return false
    }
    return true
  }
  const shared = await canWriteSharedScope(tenant.id, actor)
  if (!shared.ok) {
    sendProjectsResult(res, { data: null, error: shared.error })
    return false
  }
  return true
}

export async function listRules(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const result = await service.listRules(params.organizationId)
  const scope = getRequestProjectAccessScope(res)
  if (result.error === null && scope && !scope.unrestricted) {
    const actor = await resolveProjectActor(req, res)
    const allowShared = canReadSharedScope(actor)
    result.data = result.data.filter((rule) =>
      rule.projectId ? scope.readableIds.has(rule.projectId) : allowShared
    )
  }
  return sendProjectsList(
    res,
    result,
    `/v1/organizations/${params.organizationId}/automation-rules`
  )
}

export async function createRule(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const body = createRuleBodySchema.parse(req.body)
  const scope = getRequestProjectAccessScope(res)
  if (scope && !scope.unrestricted) {
    const actor = await resolveProjectActor(req, res)
    if (body.projectId) {
      const checked = await resolveProjectScope(
        params.organizationId,
        body.projectId,
        actor,
        'write'
      )
      if (checked.error)
        return sendProjectsResult(res, { data: null, error: checked.error })
    } else {
      const tenant = await tenants.resolveTenant(params.organizationId)
      if (!tenant) return sendProjectsError(res, 'projects/tenant-not-found')
      const shared = await canWriteSharedScope(tenant.id, actor)
      if (!shared.ok)
        return sendProjectsResult(res, { data: null, error: shared.error })
    }
  }
  const result = await service.createRule(params.organizationId, body)
  return sendProjectsResult(res, result, 201)
}

export async function retrieveRule(req: Request, res: Response) {
  const params = ruleParamsSchema.parse(req.params)
  if (!(await checkRuleProjectAccess(req, res, params.organizationId, params.id, 'read')))
    return
  const result = await service.retrieveRule(params.organizationId, params.id)
  return sendProjectsResult(res, result)
}

export async function updateRule(req: Request, res: Response) {
  const params = ruleParamsSchema.parse(req.params)
  const body = updateRuleBodySchema.parse(req.body)
  if (!(await checkRuleProjectAccess(req, res, params.organizationId, params.id, 'write')))
    return
  const scope = getRequestProjectAccessScope(res)
  if (scope && !scope.unrestricted && body.projectId) {
    const actor = await resolveProjectActor(req, res)
    const checked = await resolveProjectScope(
      params.organizationId,
      body.projectId,
      actor,
      'write'
    )
    if (checked.error)
      return sendProjectsResult(res, { data: null, error: checked.error })
  }
  const result = await service.updateRule(
    params.organizationId,
    params.id,
    body
  )
  return sendProjectsResult(res, result)
}

export async function removeRule(req: Request, res: Response) {
  const params = ruleParamsSchema.parse(req.params)
  if (!(await checkRuleProjectAccess(req, res, params.organizationId, params.id, 'write')))
    return
  const result = await service.removeRule(params.organizationId, params.id)
  return sendProjectsResult(res, result)
}

export async function listRuns(req: Request, res: Response) {
  const params = ruleParamsSchema.parse(req.params)
  if (!(await checkRuleProjectAccess(req, res, params.organizationId, params.id, 'read')))
    return
  const result = await service.listRuns(params.organizationId, params.id)
  return sendProjectsList(
    res,
    result,
    `/v1/organizations/${params.organizationId}/automation-rules/${params.id}/runs`
  )
}

export async function testRule(req: Request, res: Response) {
  const params = ruleParamsSchema.parse(req.params)
  const body = testRuleWithScopeSchema.parse(req.body)
  if (!(await checkRuleProjectAccess(req, res, params.organizationId, params.id, 'read')))
    return
  const scope = getRequestProjectAccessScope(res)
  if (scope && !scope.unrestricted && body.projectId) {
    const actor = await resolveProjectActor(req, res)
    const checked = await resolveProjectScope(
      params.organizationId,
      body.projectId,
      actor,
      'read'
    )
    if (checked.error)
      return sendProjectsResult(res, { data: null, error: checked.error })
  }
  const scheduledSubjectAccess = scope && !scope.unrestricted
    ? async (projectId: string | null, teamId: string | null) => {
        if (projectId && !scope.readableIds.has(projectId)) return false
        const actor = await resolveProjectActor(req, res)
        if (!teamId) return Boolean(projectId) || canReadSharedScope(actor)
        const principal = effectiveTeamPrincipal(actor)
        return Boolean(principal && await teams.canReadTeamIssue(principal, teamId))
      }
    : undefined
  const result = scheduledSubjectAccess
    ? await service.testRule(params.organizationId, params.id, body, scheduledSubjectAccess)
    : await service.testRule(params.organizationId, params.id, body)
  return sendProjectsResult(res, result)
}

export async function previewRules(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const body = previewRuleBodySchema.parse(req.body)
  const scope = getRequestProjectAccessScope(res)
  if (scope && !scope.unrestricted && body.projectId) {
    const actor = await resolveProjectActor(req, res)
    const checked = await resolveProjectScope(
      params.organizationId,
      body.projectId,
      actor,
      'read'
    )
    if (checked.error)
      return sendProjectsResult(res, { data: null, error: checked.error })
  }
  return sendProjectsResult(
    res,
    await service.previewRuleSelection(params.organizationId, body)
  )
}

const ORG_WIDE_NOTIFICATION_SUBJECTS = new Set([
  'daily-review',
  'daily_review',
  'initiative',
  'team',
  'organization',
  'tenant',
  'user',
])

async function notificationProjectIds(
  tenantId: string,
  items: ReadonlyArray<{ subjectType?: string | null; subjectId?: string | null }>
): Promise<Map<string, string | null>> {
  const byKey = new Map<string, string | null>()
  const issueIds: string[] = []
  const commentIds: string[] = []
  const discussionIds: string[] = []
  const discussionPostIds: string[] = []
  const statusUpdateIds: string[] = []
  const statusUpdateCommentIds: string[] = []
  const runIds: string[] = []
  const executionIds: string[] = []
  const briefIds: string[] = []
  const planIds: string[] = []
  const decisionIds: string[] = []
  const goalIds: string[] = []
  const docsPageIds: string[] = []
  const releaseIds: string[] = []
  for (const item of items) {
    if (!item.subjectType || !item.subjectId) continue
    const key = `${item.subjectType}:${item.subjectId}`
    switch (item.subjectType) {
      case 'project':
        byKey.set(key, item.subjectId)
        break
      case 'issue':
      case 'work-item':
        issueIds.push(item.subjectId)
        break
      case 'comment':
      case 'issue_comment':
        commentIds.push(item.subjectId)
        break
      case 'discussion':
        discussionIds.push(item.subjectId)
        break
      case 'discussion_post':
        discussionPostIds.push(item.subjectId)
        break
      case 'status_update':
      case 'status-update':
        statusUpdateIds.push(item.subjectId)
        break
      case 'status_update_comment':
        statusUpdateCommentIds.push(item.subjectId)
        break
      case 'run':
        runIds.push(item.subjectId)
        break
      case 'execution':
        executionIds.push(item.subjectId)
        break
      case 'brief':
        briefIds.push(item.subjectId)
        break
      case 'plan':
        planIds.push(item.subjectId)
        break
      case 'decision':
        decisionIds.push(item.subjectId)
        break
      case 'goal':
        goalIds.push(item.subjectId)
        break
      case 'docs_page':
      case 'docs-page':
      case 'doc':
        docsPageIds.push(item.subjectId)
        break
      case 'release':
        releaseIds.push(item.subjectId)
        break
      default:
        break
    }
  }
  const [
    issues,
    comments,
    discussions,
    discussionPosts,
    statusUpdates,
    statusUpdateComments,
    runs,
    executions,
    briefs,
    plans,
    decisions,
    goals,
    docsPages,
    releases,
  ] = await Promise.all([
    issueIds.length && prisma.issue?.findMany
      ? prisma.issue.findMany({
          where: { tenantId, id: { in: issueIds } },
          select: { id: true, projectId: true },
        })
      : Promise.resolve([]),
    commentIds.length && prisma.comment?.findMany
      ? prisma.comment.findMany({
          where: { tenantId, id: { in: commentIds } },
          select: { id: true, issue: { select: { projectId: true } } },
        })
      : Promise.resolve([]),
    discussionIds.length && prisma.discussion?.findMany
      ? prisma.discussion.findMany({
          where: { tenantId, id: { in: discussionIds } },
          select: { id: true, projectId: true },
        })
      : Promise.resolve([]),
    discussionPostIds.length && prisma.discussionPost?.findMany
      ? prisma.discussionPost.findMany({
          where: { tenantId, id: { in: discussionPostIds } },
          select: { id: true, discussion: { select: { projectId: true } } },
        })
      : Promise.resolve([]),
    statusUpdateIds.length && prisma.statusUpdate?.findMany
      ? prisma.statusUpdate.findMany({
          where: { tenantId, id: { in: statusUpdateIds } },
          select: { id: true, subjectType: true, subjectId: true },
        })
      : Promise.resolve([]),
    statusUpdateCommentIds.length && prisma.statusUpdateComment?.findMany
      ? prisma.statusUpdateComment.findMany({
          where: { tenantId, id: { in: statusUpdateCommentIds } },
          select: {
            id: true,
            update: { select: { subjectType: true, subjectId: true } },
          },
        })
      : Promise.resolve([]),
    runIds.length && prisma.run?.findMany
      ? prisma.run.findMany({
          where: { tenantId, id: { in: runIds } },
          select: { id: true, projectId: true },
        })
      : Promise.resolve([]),
    executionIds.length && prisma.execution?.findMany
      ? prisma.execution.findMany({
          where: { tenantId, id: { in: executionIds } },
          select: { id: true, run: { select: { projectId: true } } },
        })
      : Promise.resolve([]),
    briefIds.length && prisma.brief?.findMany
      ? prisma.brief.findMany({
          where: { tenantId, id: { in: briefIds } },
          select: {
            id: true,
            run: { select: { projectId: true } },
            phase: { select: { projectId: true } },
          },
        })
      : Promise.resolve([]),
    listPlanProjects(tenantId, planIds),
    decisionIds.length && prisma.decision?.findMany
      ? prisma.decision.findMany({
          where: { tenantId, id: { in: decisionIds } },
          select: {
            id: true,
            projectId: true,
            run: { select: { projectId: true } },
            phase: { select: { projectId: true } },
          },
        })
      : Promise.resolve([]),
    goalIds.length && prisma.goal?.findMany
      ? prisma.goal.findMany({
          where: { tenantId, id: { in: goalIds } },
          select: { id: true, projectId: true },
        })
      : Promise.resolve([]),
    listPageProjects(tenantId, docsPageIds),
    releaseIds.length && prisma.release?.findMany
      ? prisma.release.findMany({
          where: { tenantId, id: { in: releaseIds } },
          select: { id: true, projectId: true },
        })
      : Promise.resolve([]),
  ])
  for (const row of issues) {
    byKey.set(`issue:${row.id}`, row.projectId)
    byKey.set(`work-item:${row.id}`, row.projectId)
  }
  for (const row of comments) {
    byKey.set(`comment:${row.id}`, row.issue?.projectId ?? null)
    byKey.set(`issue_comment:${row.id}`, row.issue?.projectId ?? null)
  }
  for (const row of discussions)
    byKey.set(`discussion:${row.id}`, row.projectId)
  for (const row of discussionPosts)
    byKey.set(`discussion_post:${row.id}`, row.discussion?.projectId ?? null)
  for (const row of statusUpdates) {
    const pid = row.subjectType === 'project' ? row.subjectId : null
    byKey.set(`status_update:${row.id}`, pid)
    byKey.set(`status-update:${row.id}`, pid)
  }
  for (const row of statusUpdateComments) {
    const pid =
      row.update?.subjectType === 'project' ? row.update.subjectId : null
    byKey.set(`status_update_comment:${row.id}`, pid)
  }
  for (const row of runs) byKey.set(`run:${row.id}`, row.projectId)
  for (const row of executions)
    byKey.set(`execution:${row.id}`, row.run?.projectId ?? null)
  for (const row of briefs)
    byKey.set(
      `brief:${row.id}`,
      row.run?.projectId ?? row.phase?.projectId ?? null
    )
  for (const row of plans) byKey.set(`plan:${row.id}`, row.projectId)
  for (const row of decisions)
    byKey.set(
      `decision:${row.id}`,
      row.projectId ?? row.run?.projectId ?? row.phase?.projectId ?? null
    )
  for (const row of goals) byKey.set(`goal:${row.id}`, row.projectId)
  for (const row of docsPages) {
    byKey.set(`docs_page:${row.id}`, row.projectId)
    byKey.set(`docs-page:${row.id}`, row.projectId)
    byKey.set(`doc:${row.id}`, row.projectId)
  }
  for (const row of releases) byKey.set(`release:${row.id}`, row.projectId)
  return byKey
}

async function notificationVisibleInScope(
  organizationId: string,
  scope: AccessibleProjectScope | null,
  items: ReadonlyArray<{ subjectType?: string | null; subjectId?: string | null }>
): Promise<Set<number>> {
  const allowed = new Set<number>()
  if (!scope || scope.unrestricted || items.length === 0) {
    for (let i = 0; i < items.length; i++) allowed.add(i)
    return allowed
  }
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return allowed
  const projectByKey = await notificationProjectIds(tenant.id, items)
  items.forEach((item, index) => {
    if (!item.subjectType || !item.subjectId) {
      allowed.add(index)
      return
    }
    if (ORG_WIDE_NOTIFICATION_SUBJECTS.has(item.subjectType)) {
      allowed.add(index)
      return
    }
    const key = `${item.subjectType}:${item.subjectId}`
    // Fail closed when a project-owned or unknown subject cannot be resolved
    // (for example a deleted private issue or newly-added subject type).
    if (!projectByKey.has(key)) {
      return
    }
    const projectId = projectByKey.get(key)
    if (!projectId || scope.readableIds.has(projectId)) {
      allowed.add(index)
    }
  })
  return allowed
}

/** The caller's own Inbox: a session may only read its own `userId`. */
function ownInboxUser(res: Response, userId: string): boolean {
  const sessionUserId = getSessionUserId(res)
  return !sessionUserId || sessionUserId === userId
}

function visibilityFor(
  organizationId: string,
  scope: AccessibleProjectScope | null
) {
  if (!scope || scope.unrestricted) return undefined
  return (rows: readonly service.NotificationRowForScope[]) =>
    notificationVisibleInScope(organizationId, scope, rows)
}

export async function listNotifications(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = inboxListQuerySchema.parse(req.query)
  if (!ownInboxUser(res, query.userId))
    return sendProjectsError(res, 'projects/forbidden')
  const result = await service.listNotifications(
    params.organizationId,
    query.userId,
    {
      ...(query.state ? { state: query.state } : {}),
      ...(query.reason ? { reason: query.reason } : {}),
      ...(query.cursor ? { cursor: query.cursor } : {}),
      ...(query.limit ? { limit: query.limit } : {}),
    },
    visibilityFor(params.organizationId, getRequestProjectAccessScope(res))
  )
  return sendProjectsList(
    res,
    result,
    `/v1/organizations/${params.organizationId}/notifications`
  )
}

export async function getNotificationCounts(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = listNotificationsQuerySchema.parse(req.query)
  if (!ownInboxUser(res, query.userId))
    return sendProjectsError(res, 'projects/forbidden')
  return sendProjectsResult(
    res,
    await service.notificationCounts(
      params.organizationId,
      query.userId,
      visibilityFor(params.organizationId, getRequestProjectAccessScope(res))
    )
  )
}

async function notificationAction(
  req: Request,
  res: Response,
  act: (input: {
    organizationId: string
    userId: string
    id: string
  }) => ReturnType<typeof service.setNotificationDone>
) {
  const params = notificationParamsSchema.parse(req.params)
  const query = listNotificationsQuerySchema.parse(req.query)
  if (!ownInboxUser(res, query.userId))
    return sendProjectsError(res, 'projects/forbidden')
  return sendProjectsResult(
    res,
    await act({
      organizationId: params.organizationId,
      userId: query.userId,
      id: params.id,
    })
  )
}

export function doneNotification(req: Request, res: Response) {
  return notificationAction(req, res, (input) =>
    service.setNotificationDone(input.organizationId, input.userId, input.id, true)
  )
}

export function undoneNotification(req: Request, res: Response) {
  return notificationAction(req, res, (input) =>
    service.setNotificationDone(input.organizationId, input.userId, input.id, false)
  )
}

export function snoozeNotification(req: Request, res: Response) {
  const body = snoozeNotificationBodySchema.parse(req.body)
  return notificationAction(req, res, (input) =>
    service.snoozeNotification(
      input.organizationId,
      input.userId,
      input.id,
      body.until
    )
  )
}

export async function markNotificationsDone(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = listNotificationsQuerySchema.parse(req.query)
  const body = markNotificationsDoneBodySchema.parse(req.body ?? {})
  if (!ownInboxUser(res, query.userId))
    return sendProjectsError(res, 'projects/forbidden')
  return sendProjectsResult(
    res,
    await service.markNotificationsDone(
      params.organizationId,
      query.userId,
      body
    )
  )
}

export async function readNotification(req: Request, res: Response) {
  const params = notificationParamsSchema.parse(req.params)
  const scope = getRequestProjectAccessScope(res)
  if (scope && !scope.unrestricted) {
    const tenant = await tenants.resolveTenant(params.organizationId)
    const row = tenant
      ? await prisma.notification.findFirst({
          where: { tenantId: tenant.id, id: params.id },
          select: { subjectType: true, subjectId: true },
        })
      : null
    if (!row) return sendProjectsError(res, 'projects/notification-not-found')
    const visible = await notificationVisibleInScope(
      params.organizationId,
      scope,
      [row]
    )
    if (!visible.has(0))
      return sendProjectsError(res, 'projects/notification-not-found')
  }
  const result = await service.readNotification(
    params.organizationId,
    params.id,
    getSessionUserId(res) ?? undefined
  )
  return sendProjectsResult(res, result)
}

export function parseDrainLimit(req: Request): number {
  const parsed = drainBodySchema.parse(req.body ?? {})
  return parsed.limit ?? 50
}

export async function getNotificationPreferences(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = listNotificationsQuerySchema.parse(req.query)
  const sessionUserId = getSessionUserId(res)
  if (sessionUserId && query.userId !== sessionUserId)
    return sendProjectsError(res, 'projects/forbidden')
  return sendProjectsResult(
    res,
    await preferences.getNotificationPreferences(
      params.organizationId,
      query.userId
    )
  )
}

export async function updateNotificationPreferences(
  req: Request,
  res: Response
) {
  const params = organizationParamsSchema.parse(req.params)
  const query = listNotificationsQuerySchema.parse(req.query)
  const body = updateNotificationPreferencesBodySchema.parse(req.body)
  const sessionUserId = getSessionUserId(res)
  if (sessionUserId && query.userId !== sessionUserId)
    return sendProjectsError(res, 'projects/forbidden')
  return sendProjectsResult(
    res,
    await preferences.updateNotificationPreferences(
      params.organizationId,
      query.userId,
      body
    )
  )
}
