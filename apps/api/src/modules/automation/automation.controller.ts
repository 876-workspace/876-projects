import type { Request, Response } from 'express'
import { z } from 'zod'

import { prisma } from '../../db/index.js'
import {
  sendProjectsError,
  sendProjectsList,
  sendProjectsResult,
} from '../../http/result.js'
import { getSessionUserId } from '../../http/session-auth.js'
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
import { notificationVisibleInScope } from './notification-scope.js'
import { ruleReadError } from './rule-access.js'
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
import * as repository from './automation.repository.js'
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
  if (access === 'read') {
    const error = await ruleReadError(
      req,
      res,
      organizationId,
      tenant.id,
      rule.projectId
    )
    if (error) sendProjectsResult(res, { data: null, error })
    return !error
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
  const result = await service.createRule(
    params.organizationId,
    body,
    getSessionUserId(res)
  )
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
    body,
    getSessionUserId(res)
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

/**
 * How many of the person's notifications are unread, counting only those the
 * list would show them in this scope.
 */
export async function countUnreadNotifications(
  organizationId: string,
  userId: string,
  scope: AccessibleProjectScope | null
): Promise<number> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return 0
  if (!scope || scope.unrestricted)
    return repository.countUnreadNotifications(tenant.id, userId)
  const unread = await repository.listUnreadNotificationSubjects(
    tenant.id,
    userId
  )
  const visible = await notificationVisibleInScope(
    organizationId,
    scope,
    unread
  )
  return visible.size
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
