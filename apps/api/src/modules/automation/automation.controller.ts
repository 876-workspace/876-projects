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
  getRequestProjectAccessScope,
  type AccessibleProjectScope,
} from '../software/project-access.js'
import * as tenants from '../tenants/index.js'
import { updateNotificationPreferencesBodySchema } from './notification-preferences.schemas.js'
import * as preferences from './notification-preferences.service.js'
import {
  createRuleBodySchema,
  drainBodySchema,
  listNotificationsQuerySchema,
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

export async function listRules(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const result = await service.listRules(params.organizationId)
  return sendProjectsList(
    res,
    result,
    `/v1/organizations/${params.organizationId}/automation-rules`
  )
}

export async function createRule(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const body = createRuleBodySchema.parse(req.body)
  const result = await service.createRule(params.organizationId, body)
  return sendProjectsResult(res, result, 201)
}

export async function retrieveRule(req: Request, res: Response) {
  const params = ruleParamsSchema.parse(req.params)
  const result = await service.retrieveRule(params.organizationId, params.id)
  return sendProjectsResult(res, result)
}

export async function updateRule(req: Request, res: Response) {
  const params = ruleParamsSchema.parse(req.params)
  const body = updateRuleBodySchema.parse(req.body)
  const result = await service.updateRule(
    params.organizationId,
    params.id,
    body
  )
  return sendProjectsResult(res, result)
}

export async function removeRule(req: Request, res: Response) {
  const params = ruleParamsSchema.parse(req.params)
  const result = await service.removeRule(params.organizationId, params.id)
  return sendProjectsResult(res, result)
}

export async function listRuns(req: Request, res: Response) {
  const params = ruleParamsSchema.parse(req.params)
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
  const result = await service.testRule(params.organizationId, params.id, body)
  return sendProjectsResult(res, result)
}

export async function previewRules(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const body = previewRuleBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.previewRuleSelection(params.organizationId, body)
  )
}

async function notificationProjectIds(
  tenantId: string,
  items: ReadonlyArray<{ subjectType?: string | null; subjectId?: string | null }>
): Promise<Map<string, string | null>> {
  const byKey = new Map<string, string | null>()
  const issueIds: string[] = []
  const discussionIds: string[] = []
  const runIds: string[] = []
  const planIds: string[] = []
  const releaseIds: string[] = []
  for (const item of items) {
    if (!item.subjectType || !item.subjectId) continue
    const key = `${item.subjectType}:${item.subjectId}`
    if (item.subjectType === 'project') byKey.set(key, item.subjectId)
    else if (item.subjectType === 'issue') issueIds.push(item.subjectId)
    else if (item.subjectType === 'discussion')
      discussionIds.push(item.subjectId)
    else if (item.subjectType === 'run') runIds.push(item.subjectId)
    else if (item.subjectType === 'plan') planIds.push(item.subjectId)
    else if (item.subjectType === 'release') releaseIds.push(item.subjectId)
  }
  const [issues, discussions, runs, plans, releases] = await Promise.all([
    issueIds.length
      ? prisma.issue.findMany({
          where: { tenantId, id: { in: issueIds } },
          select: { id: true, projectId: true },
        })
      : Promise.resolve([]),
    discussionIds.length
      ? prisma.discussion.findMany({
          where: { tenantId, id: { in: discussionIds } },
          select: { id: true, projectId: true },
        })
      : Promise.resolve([]),
    runIds.length
      ? prisma.run.findMany({
          where: { tenantId, id: { in: runIds } },
          select: { id: true, projectId: true },
        })
      : Promise.resolve([]),
    planIds.length
      ? prisma.plan.findMany({
          where: { tenantId, id: { in: planIds } },
          select: { id: true, projectId: true },
        })
      : Promise.resolve([]),
    releaseIds.length
      ? prisma.release.findMany({
          where: { tenantId, id: { in: releaseIds } },
          select: { id: true, projectId: true },
        })
      : Promise.resolve([]),
  ])
  for (const row of issues) byKey.set(`issue:${row.id}`, row.projectId)
  for (const row of discussions)
    byKey.set(`discussion:${row.id}`, row.projectId)
  for (const row of runs) byKey.set(`run:${row.id}`, row.projectId)
  for (const row of plans) byKey.set(`plan:${row.id}`, row.projectId)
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
    const key = `${item.subjectType}:${item.subjectId}`
    if (!projectByKey.has(key)) {
      allowed.add(index)
      return
    }
    const projectId = projectByKey.get(key)
    if (!projectId || scope.readableIds.has(projectId)) {
      allowed.add(index)
    }
  })
  return allowed
}

export async function listNotifications(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = listNotificationsQuerySchema.parse(req.query)
  const sessionUserId = getSessionUserId(res)
  if (sessionUserId && query.userId !== sessionUserId)
    return sendProjectsError(res, 'projects/forbidden')
  const result = await service.listNotifications(
    params.organizationId,
    query.userId
  )
  if (result.error === null) {
    const scope = getRequestProjectAccessScope(res)
    if (scope && !scope.unrestricted) {
      const visible = await notificationVisibleInScope(
        params.organizationId,
        scope,
        result.data
      )
      result.data = result.data.filter((_, index) => visible.has(index))
    }
  }
  return sendProjectsList(
    res,
    result,
    `/v1/organizations/${params.organizationId}/notifications`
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
    params.id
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
