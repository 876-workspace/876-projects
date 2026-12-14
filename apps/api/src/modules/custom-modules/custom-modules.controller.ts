import { requireWorkspaceExport } from '../tenants/export-policy.js'
import type { Request, Response } from 'express'
import { z } from 'zod'
import { listRecordAutomationButtons, queueRecordAutomationButton } from '../automation/index.js'

import { prisma } from '../../db/index.js'
import {
  sendProjectsError,
  sendProjectsList,
  sendProjectsResult,
} from '../../http/result.js'
import {
  canReadSharedScope,
  canWriteSharedScope,
  getRequestProjectAccessScope,
  requestProjectListScope,
  resolveProjectActor,
  resolveProjectScope,
  sendAccessFailure,
} from '../software/project-access.js'
import * as tenants from '../tenants/index.js'
import { parseRoleKeysHeader } from './custom-modules.service.js'
import * as service from './custom-modules.service.js'
import {
  createLinkBodySchema,
  createModuleBodySchema,
  createModuleFieldBodySchema,
  createModuleStatusBodySchema,
  createRecordBodySchema,
  createWidgetBodySchema,
  fieldParamsSchema,
  linkParamsSchema,
  listRecordsQuerySchema,
  listWidgetsQuerySchema,
  moduleKeyParamsSchema,
  moduleParamsSchema,
  moduleReportQuerySchema,
  organizationParamsSchema,
  recordParamsSchema,
  reorderStatusesBodySchema,
  statusParamsSchema,
  updateModuleBodySchema,
  updateModuleFieldBodySchema,
  updateModuleStatusBodySchema,
  updateRecordBodySchema,
  updateWidgetBodySchema,
  widgetParamsSchema,
} from './custom-modules.schemas.js'

function roleKeys(req: Request): string[] {
  return parseRoleKeysHeader(req.header('x-app-role-keys'))
}

async function resolveActorSafe(
  req: Request,
  res: Response,
  tenantId?: string
) {
  try {
    return await resolveProjectActor(req, res, tenantId)
  } catch (error) {
    if (sendAccessFailure(res, error)) return null
    throw error
  }
}

async function guardProjectTarget(
  req: Request,
  res: Response,
  orgId: string,
  projectId: string | null | undefined,
  access: 'read' | 'write',
  notFoundCode?: Parameters<typeof sendProjectsError>[1]
): Promise<boolean> {
  const scope = getRequestProjectAccessScope(res)
  if (!scope || scope.unrestricted) return true
  const tenant = await tenants.resolveTenant(orgId)
  if (!tenant) {
    sendProjectsError(res, 'projects/tenant-not-found')
    return false
  }
  const actor = await resolveActorSafe(req, res, tenant.id)
  if (!actor) return false
  if (projectId) {
    const checked = await resolveProjectScope(orgId, projectId, actor, access, {
      ...(notFoundCode ? { notFoundCode } : {}),
    })
    if (checked.error) {
      sendProjectsResult(res, { data: null, error: checked.error })
      return false
    }
    return true
  }
  if (access === 'read') {
    if (!canReadSharedScope(actor)) {
      sendProjectsError(res, notFoundCode ?? 'projects/project-not-found')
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

async function guardCustomModule(
  req: Request,
  res: Response,
  orgId: string,
  moduleId: string,
  access: 'read' | 'write'
): Promise<boolean> {
  const scope = getRequestProjectAccessScope(res)
  if (!scope || scope.unrestricted) return true
  const tenant = await tenants.resolveTenant(orgId)
  if (!tenant) {
    sendProjectsError(res, 'projects/tenant-not-found')
    return false
  }
  const mod = await prisma.customModule.findFirst({
    where: { tenantId: tenant.id, id: moduleId, deletedAt: null },
    select: { projectId: true },
  })
  if (!mod) {
    sendProjectsError(res, 'projects/custom-module-not-found')
    return false
  }
  return guardProjectTarget(
    req,
    res,
    orgId,
    mod.projectId,
    access,
    'projects/custom-module-not-found'
  )
}

async function guardCustomModuleRecord(
  req: Request,
  res: Response,
  orgId: string,
  moduleId: string,
  recordId: string,
  access: 'read' | 'write'
): Promise<boolean> {
  const scope = getRequestProjectAccessScope(res)
  if (!scope || scope.unrestricted) return true
  if (!(await guardCustomModule(req, res, orgId, moduleId, access))) {
    return false
  }
  const tenant = await tenants.resolveTenant(orgId)
  if (!tenant) {
    sendProjectsError(res, 'projects/tenant-not-found')
    return false
  }
  const rec = await prisma.customModuleRecord.findFirst({
    where: {
      tenantId: tenant.id,
      moduleId,
      id: recordId,
      deletedAt: null,
    },
    select: { projectId: true },
  })
  if (!rec) {
    sendProjectsError(res, 'projects/custom-module-record-not-found')
    return false
  }
  if (!rec.projectId) return true
  return guardProjectTarget(
    req,
    res,
    orgId,
    rec.projectId,
    access,
    'projects/custom-module-record-not-found'
  )
}

export async function listModules(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const result = await service.listModules(params.organizationId)
  if (result.error) return sendProjectsResult(res, result)
  const scope = getRequestProjectAccessScope(res)
  let items = result.data
  if (scope && !scope.unrestricted) {
    const actor = await resolveActorSafe(req, res)
    if (!actor) return
    const allowShared = canReadSharedScope(actor)
    items = items.filter((mod) =>
      mod.projectId ? scope.readableIds.has(mod.projectId) : allowShared
    )
  }
  return sendProjectsList(
    res,
    { data: items, error: null },
    `/v1/organizations/${params.organizationId}/custom-modules`
  )
}

export async function createModule(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const body = createModuleBodySchema.parse(req.body)
  if (
    !(await guardProjectTarget(
      req,
      res,
      params.organizationId,
      body.projectId ?? null,
      'write'
    ))
  ) {
    return
  }
  return sendProjectsResult(
    res,
    await service.createModule(params.organizationId, body),
    201
  )
}

export async function retrieveModule(req: Request, res: Response) {
  const params = moduleParamsSchema.parse(req.params)
  if (
    !(await guardCustomModule(
      req,
      res,
      params.organizationId,
      params.moduleId,
      'read'
    ))
  ) {
    return
  }
  return sendProjectsResult(
    res,
    await service.retrieveModule(params.organizationId, params.moduleId)
  )
}

export async function retrieveModuleByKey(req: Request, res: Response) {
  const params = moduleKeyParamsSchema.parse(req.params)
  const resolved = await service.listModules(params.organizationId)
  if (resolved.error) return sendProjectsResult(res, resolved)
  const found = resolved.data.find((module) => module.key === params.moduleKey)
  if (!found) {
    return sendProjectsError(res, 'projects/custom-module-not-found')
  }
  if (
    !(await guardProjectTarget(
      req,
      res,
      params.organizationId,
      found.projectId ?? null,
      'read',
      'projects/custom-module-not-found'
    ))
  ) {
    return
  }
  return sendProjectsResult(res, { data: found, error: null })
}

export async function updateModule(req: Request, res: Response) {
  const params = moduleParamsSchema.parse(req.params)
  const body = updateModuleBodySchema.parse(req.body)
  if (
    !(await guardCustomModule(
      req,
      res,
      params.organizationId,
      params.moduleId,
      'write'
    ))
  ) {
    return
  }
  if (body.projectId !== undefined || body.scope !== undefined) {
    if (
      !(await guardProjectTarget(
        req,
        res,
        params.organizationId,
        body.projectId ?? null,
        'write'
      ))
    ) {
      return
    }
  }
  return sendProjectsResult(
    res,
    await service.updateModule(params.organizationId, params.moduleId, body)
  )
}

export async function removeModule(req: Request, res: Response) {
  const params = moduleParamsSchema.parse(req.params)
  if (
    !(await guardCustomModule(
      req,
      res,
      params.organizationId,
      params.moduleId,
      'write'
    ))
  ) {
    return
  }
  return sendProjectsResult(
    res,
    await service.removeModule(params.organizationId, params.moduleId)
  )
}

export async function listFields(req: Request, res: Response) {
  const params = moduleParamsSchema.parse(req.params)
  if (
    !(await guardCustomModule(
      req,
      res,
      params.organizationId,
      params.moduleId,
      'read'
    ))
  ) {
    return
  }
  return sendProjectsList(
    res,
    await service.listModuleFields(params.organizationId, params.moduleId),
    `/v1/organizations/${params.organizationId}/custom-modules/${params.moduleId}/fields`
  )
}

export async function createField(req: Request, res: Response) {
  const params = moduleParamsSchema.parse(req.params)
  if (
    !(await guardCustomModule(
      req,
      res,
      params.organizationId,
      params.moduleId,
      'write'
    ))
  ) {
    return
  }
  return sendProjectsResult(
    res,
    await service.createModuleField(
      params.organizationId,
      params.moduleId,
      createModuleFieldBodySchema.parse(req.body)
    ),
    201
  )
}

export async function updateField(req: Request, res: Response) {
  const params = fieldParamsSchema.parse(req.params)
  if (
    !(await guardCustomModule(
      req,
      res,
      params.organizationId,
      params.moduleId,
      'write'
    ))
  ) {
    return
  }
  return sendProjectsResult(
    res,
    await service.updateModuleField(
      params.organizationId,
      params.moduleId,
      params.fieldId,
      updateModuleFieldBodySchema.parse(req.body)
    )
  )
}

export async function removeField(req: Request, res: Response) {
  const params = fieldParamsSchema.parse(req.params)
  if (
    !(await guardCustomModule(
      req,
      res,
      params.organizationId,
      params.moduleId,
      'write'
    ))
  ) {
    return
  }
  return sendProjectsResult(
    res,
    await service.removeModuleField(
      params.organizationId,
      params.moduleId,
      params.fieldId
    )
  )
}

export async function listStatuses(req: Request, res: Response) {
  const params = moduleParamsSchema.parse(req.params)
  if (
    !(await guardCustomModule(
      req,
      res,
      params.organizationId,
      params.moduleId,
      'read'
    ))
  ) {
    return
  }
  return sendProjectsList(
    res,
    await service.listModuleStatuses(params.organizationId, params.moduleId),
    `/v1/organizations/${params.organizationId}/custom-modules/${params.moduleId}/statuses`
  )
}

export async function createStatus(req: Request, res: Response) {
  const params = moduleParamsSchema.parse(req.params)
  if (
    !(await guardCustomModule(
      req,
      res,
      params.organizationId,
      params.moduleId,
      'write'
    ))
  ) {
    return
  }
  return sendProjectsResult(
    res,
    await service.createModuleStatus(
      params.organizationId,
      params.moduleId,
      createModuleStatusBodySchema.parse(req.body)
    ),
    201
  )
}

export async function updateStatus(req: Request, res: Response) {
  const params = statusParamsSchema.parse(req.params)
  if (
    !(await guardCustomModule(
      req,
      res,
      params.organizationId,
      params.moduleId,
      'write'
    ))
  ) {
    return
  }
  return sendProjectsResult(
    res,
    await service.updateModuleStatus(
      params.organizationId,
      params.moduleId,
      params.statusId,
      updateModuleStatusBodySchema.parse(req.body)
    )
  )
}

export async function reorderStatuses(req: Request, res: Response) {
  const params = moduleParamsSchema.parse(req.params)
  if (
    !(await guardCustomModule(
      req,
      res,
      params.organizationId,
      params.moduleId,
      'write'
    ))
  ) {
    return
  }
  return sendProjectsResult(
    res,
    await service.reorderModuleStatuses(
      params.organizationId,
      params.moduleId,
      reorderStatusesBodySchema.parse(req.body)
    )
  )
}

export async function removeStatus(req: Request, res: Response) {
  const params = statusParamsSchema.parse(req.params)
  if (
    !(await guardCustomModule(
      req,
      res,
      params.organizationId,
      params.moduleId,
      'write'
    ))
  ) {
    return
  }
  return sendProjectsResult(
    res,
    await service.removeModuleStatus(
      params.organizationId,
      params.moduleId,
      params.statusId
    )
  )
}

export async function listRecords(req: Request, res: Response) {
  const params = moduleParamsSchema.parse(req.params)
  const query = listRecordsQuerySchema.parse(req.query)
  if (
    !(await guardCustomModule(
      req,
      res,
      params.organizationId,
      params.moduleId,
      'read'
    ))
  ) {
    return
  }
  if (query.projectId) {
    if (
      !(await guardProjectTarget(
        req,
        res,
        params.organizationId,
        query.projectId,
        'read'
      ))
    ) {
      return
    }
  }
  let listScope
  try {
    listScope = await requestProjectListScope(req, res)
  } catch (error) {
    if (sendAccessFailure(res, error)) return
    throw error
  }
  const result = await service.listRecords(
    params.organizationId,
    params.moduleId,
    query,
    roleKeys(req),
    listScope
  )
  if (result.error) return sendProjectsResult(res, result)
  return res.json({
    data: {
      object: 'list',
      data: result.data.items,
      has_more: result.data.hasMore,
      total_count: result.data.totalCount,
      url: `/v1/organizations/${params.organizationId}/custom-modules/${params.moduleId}/records`,
    },
    error: null,
  })
}

export async function createRecord(req: Request, res: Response) {
  const params = moduleParamsSchema.parse(req.params)
  const body = createRecordBodySchema.parse(req.body)
  if (
    !(await guardCustomModule(
      req,
      res,
      params.organizationId,
      params.moduleId,
      'write'
    ))
  ) {
    return
  }
  if (body.projectId) {
    if (
      !(await guardProjectTarget(
        req,
        res,
        params.organizationId,
        body.projectId,
        'write'
      ))
    ) {
      return
    }
  }
  return sendProjectsResult(
    res,
    await service.createRecord(
      params.organizationId,
      params.moduleId,
      body,
      roleKeys(req)
    ),
    201
  )
}

export async function retrieveRecord(req: Request, res: Response) {
  const params = recordParamsSchema.parse(req.params)
  if (
    !(await guardCustomModuleRecord(
      req,
      res,
      params.organizationId,
      params.moduleId,
      params.recordId,
      'read'
    ))
  ) {
    return
  }
  return sendProjectsResult(
    res,
    await service.retrieveRecord(
      params.organizationId,
      params.moduleId,
      params.recordId,
      roleKeys(req)
    )
  )
}

const recordButtonInput = z.strictObject({
  ruleId: z.string().trim().min(1).max(120),
  requestId: z.uuid(),
})

async function recordForAutomationButton(req: Request, res: Response) {
  const { organizationId, moduleId, recordId } = recordParamsSchema.parse(req.params)
  if (!(await guardCustomModuleRecord(req, res, organizationId, moduleId, recordId, 'write'))) return null
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) {
    sendProjectsError(res, 'projects/tenant-not-found')
    return null
  }
  const roles = roleKeys(req)
  const result = await service.retrieveRecord(organizationId, moduleId, recordId, roles)
  if (!result.data) {
    sendProjectsResult(res, result)
    return null
  }
  return { organizationId, tenantId: tenant.id, record: result.data, roleKeys: roles }
}

export async function listRecordButtons(req: Request, res: Response) {
  const context = await recordForAutomationButton(req, res)
  if (!context) return
  return sendProjectsResult(res, {
    data: await listRecordAutomationButtons(context.tenantId, context.record), error: null,
  })
}

export async function runRecordButton(req: Request, res: Response) {
  const body = recordButtonInput.parse(req.body)
  const context = await recordForAutomationButton(req, res)
  if (!context) return
  const actor = await resolveActorSafe(req, res, context.tenantId)
  if (!actor) return
  return sendProjectsResult(res, await queueRecordAutomationButton({
    ...context, ...body, actorUserId: actor.userId ?? actor.attestedUserId ?? null,
  }), 202)
}

export async function updateRecord(req: Request, res: Response) {
  const params = recordParamsSchema.parse(req.params)
  const body = updateRecordBodySchema.parse(req.body)
  if (
    !(await guardCustomModuleRecord(
      req,
      res,
      params.organizationId,
      params.moduleId,
      params.recordId,
      'write'
    ))
  ) {
    return
  }
  if (body.projectId !== undefined) {
    if (
      !(await guardProjectTarget(
        req,
        res,
        params.organizationId,
        body.projectId ?? null,
        'write'
      ))
    ) {
      return
    }
  }
  return sendProjectsResult(
    res,
    await service.updateRecord(
      params.organizationId,
      params.moduleId,
      params.recordId,
      body,
      roleKeys(req)
    )
  )
}

export async function removeRecord(req: Request, res: Response) {
  const params = recordParamsSchema.parse(req.params)
  if (
    !(await guardCustomModuleRecord(
      req,
      res,
      params.organizationId,
      params.moduleId,
      params.recordId,
      'write'
    ))
  ) {
    return
  }
  return sendProjectsResult(
    res,
    await service.removeRecord(
      params.organizationId,
      params.moduleId,
      params.recordId,
      roleKeys(req)
    )
  )
}

export async function listLinks(req: Request, res: Response) {
  const params = recordParamsSchema.parse(req.params)
  if (
    !(await guardCustomModuleRecord(
      req,
      res,
      params.organizationId,
      params.moduleId,
      params.recordId,
      'read'
    ))
  ) {
    return
  }
  return sendProjectsList(
    res,
    await service.listLinks(
      params.organizationId,
      params.moduleId,
      params.recordId,
      roleKeys(req)
    ),
    `/v1/organizations/${params.organizationId}/custom-modules/${params.moduleId}/records/${params.recordId}/links`
  )
}

export async function createLink(req: Request, res: Response) {
  const params = recordParamsSchema.parse(req.params)
  const body = createLinkBodySchema.parse(req.body)
  if (
    !(await guardCustomModuleRecord(
      req,
      res,
      params.organizationId,
      params.moduleId,
      params.recordId,
      'write'
    ))
  ) {
    return
  }
  if (body.targetType === 'project') {
    if (
      !(await guardProjectTarget(
        req,
        res,
        params.organizationId,
        body.targetId,
        'read'
      ))
    ) {
      return
    }
  }
  return sendProjectsResult(
    res,
    await service.createLink(
      params.organizationId,
      params.moduleId,
      params.recordId,
      body,
      roleKeys(req)
    ),
    201
  )
}

export async function removeLink(req: Request, res: Response) {
  const params = linkParamsSchema.parse(req.params)
  if (
    !(await guardCustomModuleRecord(
      req,
      res,
      params.organizationId,
      params.moduleId,
      params.recordId,
      'write'
    ))
  ) {
    return
  }
  return sendProjectsResult(
    res,
    await service.removeLink(
      params.organizationId,
      params.moduleId,
      params.recordId,
      params.linkId,
      roleKeys(req)
    )
  )
}

export async function getStatusReport(req: Request, res: Response) {
  const params = moduleParamsSchema.parse(req.params)
  const query = moduleReportQuerySchema.parse(req.query)
  if (
    !(await guardCustomModule(
      req,
      res,
      params.organizationId,
      params.moduleId,
      'read'
    ))
  ) {
    return
  }
  if (query.format === 'csv' && !(await requireWorkspaceExport(req, res, params.organizationId))) return
  const result = await service.getStatusReport(
    params.organizationId,
    params.moduleId,
    query,
    roleKeys(req)
  )
  if (result.error) return sendProjectsResult(res, result)
  if (query.format === 'csv')
    return res.status(200).type('text/csv').send(result.data.csv)
  return sendProjectsResult(res, { data: result.data.report, error: null })
}

export async function getFieldReport(req: Request, res: Response) {
  const params = moduleParamsSchema.parse(req.params)
  const query = moduleReportQuerySchema.parse(req.query)
  if (
    !(await guardCustomModule(
      req,
      res,
      params.organizationId,
      params.moduleId,
      'read'
    ))
  ) {
    return
  }
  if (query.format === 'csv' && !(await requireWorkspaceExport(req, res, params.organizationId))) return
  const result = await service.getFieldReport(
    params.organizationId,
    params.moduleId,
    query,
    roleKeys(req)
  )
  if (result.error) return sendProjectsResult(res, result)
  if (query.format === 'csv')
    return res.status(200).type('text/csv').send(result.data.csv)
  return sendProjectsResult(res, { data: result.data.report, error: null })
}

export async function getCreatedReport(req: Request, res: Response) {
  const params = moduleParamsSchema.parse(req.params)
  const query = moduleReportQuerySchema.parse(req.query)
  if (
    !(await guardCustomModule(
      req,
      res,
      params.organizationId,
      params.moduleId,
      'read'
    ))
  ) {
    return
  }
  if (query.format === 'csv' && !(await requireWorkspaceExport(req, res, params.organizationId))) return
  const result = await service.getCreatedReport(
    params.organizationId,
    params.moduleId,
    query,
    roleKeys(req)
  )
  if (result.error) return sendProjectsResult(res, result)
  if (query.format === 'csv')
    return res.status(200).type('text/csv').send(result.data.csv)
  return sendProjectsResult(res, { data: result.data.report, error: null })
}

export async function listWidgets(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = listWidgetsQuerySchema.parse(req.query)
  if (query.moduleId) {
    if (
      !(await guardCustomModule(
        req,
        res,
        params.organizationId,
        query.moduleId,
        'read'
      ))
    ) {
      return
    }
  }
  const result = await service.listWidgets(params.organizationId, query)
  if (result.error) return sendProjectsResult(res, result)
  const scope = getRequestProjectAccessScope(res)
  let items = result.data
  if (scope && !scope.unrestricted && items.length > 0) {
    const tenant = await tenants.resolveTenant(params.organizationId)
    if (!tenant) return sendProjectsError(res, 'projects/tenant-not-found')
    const actor = await resolveActorSafe(req, res, tenant.id)
    if (!actor) return
    const allowShared = canReadSharedScope(actor)
    const moduleIds = [...new Set(items.map((w) => w.moduleId))]
    const mods = await prisma.customModule.findMany({
      where: { tenantId: tenant.id, id: { in: moduleIds }, deletedAt: null },
      select: { id: true, projectId: true },
    })
    const readableModules = new Set(
      mods
        .filter((m) =>
          m.projectId ? scope.readableIds.has(m.projectId) : allowShared
        )
        .map((m) => m.id)
    )
    items = items.filter((w) => readableModules.has(w.moduleId))
  }
  return sendProjectsList(
    res,
    { data: items, error: null },
    `/v1/organizations/${params.organizationId}/dashboard-widgets`
  )
}

export async function createWidget(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const body = createWidgetBodySchema.parse(req.body)
  if (
    !(await guardCustomModule(
      req,
      res,
      params.organizationId,
      body.moduleId,
      'write'
    ))
  ) {
    return
  }
  return sendProjectsResult(
    res,
    await service.createWidget(params.organizationId, body),
    201
  )
}

export async function updateWidget(req: Request, res: Response) {
  const params = widgetParamsSchema.parse(req.params)
  const scope = getRequestProjectAccessScope(res)
  if (scope && !scope.unrestricted) {
    const tenant = await tenants.resolveTenant(params.organizationId)
    if (!tenant) return sendProjectsError(res, 'projects/tenant-not-found')
    const widget = await prisma.dashboardWidget.findFirst({
      where: { tenantId: tenant.id, id: params.widgetId },
      select: { moduleId: true },
    })
    if (!widget)
      return sendProjectsError(res, 'projects/dashboard-widget-not-found')
    if (
      !(await guardCustomModule(
        req,
        res,
        params.organizationId,
        widget.moduleId,
        'write'
      ))
    ) {
      return
    }
  }
  return sendProjectsResult(
    res,
    await service.updateWidget(
      params.organizationId,
      params.widgetId,
      updateWidgetBodySchema.parse(req.body)
    )
  )
}

export async function removeWidget(req: Request, res: Response) {
  const params = widgetParamsSchema.parse(req.params)
  const scope = getRequestProjectAccessScope(res)
  if (scope && !scope.unrestricted) {
    const tenant = await tenants.resolveTenant(params.organizationId)
    if (!tenant) return sendProjectsError(res, 'projects/tenant-not-found')
    const widget = await prisma.dashboardWidget.findFirst({
      where: { tenantId: tenant.id, id: params.widgetId },
      select: { moduleId: true },
    })
    if (!widget)
      return sendProjectsError(res, 'projects/dashboard-widget-not-found')
    if (
      !(await guardCustomModule(
        req,
        res,
        params.organizationId,
        widget.moduleId,
        'write'
      ))
    ) {
      return
    }
  }
  return sendProjectsResult(
    res,
    await service.removeWidget(params.organizationId, params.widgetId)
  )
}
