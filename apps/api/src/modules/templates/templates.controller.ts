import type { Request, Response } from 'express'

import { sendProjectsError, sendProjectsList, sendProjectsResult } from '../../http/result.js'
import * as service from './templates.service.js'
import {
  canAccessTemplate,
  canReadTemplateSource,
  resolveTemplateViewer,
  templateAudience,
} from './project-template-access.js'
import {
  cloneProjectBodySchema,
  createTemplateBodySchema,
  instantiateTemplateBodySchema,
  organizationParamsSchema,
  previewTemplateBodySchema,
  projectTemplateListQuerySchema,
  saveAsTemplateBodySchema,
  templateParamsSchema,
  templateProjectParamsSchema,
  updateTemplateBodySchema,
} from './templates.schemas.js'

async function authorizeExisting(
  req: Request,
  res: Response,
  templateId: string,
  mode: 'read' | 'manage' | 'use'
) {
  const viewer = await resolveTemplateViewer(req, res)
  if (!viewer) return null
  const result = await service.retrieveTemplate(viewer.organizationId, templateId)
  if (result.error) {
    sendProjectsResult(res, result)
    return null
  }
  const { teamId, sourceProjectId } = result.data
  if (
    !(await canAccessTemplate(viewer.actor, teamId, mode)) ||
    (mode !== 'manage' && sourceProjectId &&
      !(await canReadTemplateSource(viewer.actor, viewer.tenantId, sourceProjectId, teamId)))
  ) {
    sendProjectsError(res, 'projects/template-not-found')
    return null
  }
  return { ...viewer, template: result.data }
}

export async function list(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = projectTemplateListQuerySchema.parse(req.query)
  const viewer = await resolveTemplateViewer(req, res)
  if (!viewer) return
  const audience = await templateAudience(viewer.actor, query.teamId)
  if (query.teamId && !audience.teamIds.includes(query.teamId))
    return sendProjectsError(res, 'projects/team-not-found')
  const result = await service.listTemplates(params.organizationId, audience)
  if (result.error) return sendProjectsResult(res, result)
  const sourceAllowed = new Map<string, Promise<boolean>>()
  const checked = await Promise.all(result.data.map(async (template) => {
    const sourceId = template.sourceProjectId
    if (!sourceId) return template
    const scopeKey = JSON.stringify([sourceId, template.teamId])
    let allowed = sourceAllowed.get(scopeKey)
    if (!allowed) {
      allowed = canReadTemplateSource(viewer.actor, viewer.tenantId, sourceId, template.teamId)
      sourceAllowed.set(scopeKey, allowed)
    }
    return await allowed ? template : null
  }))
  return sendProjectsList(
    res,
    { data: checked.filter((row) => row !== null), error: null },
    `/v1/organizations/${params.organizationId}/project-templates`
  )
}

export async function create(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const body = createTemplateBodySchema.parse(req.body)
  const viewer = await resolveTemplateViewer(req, res)
  if (!viewer) return
  if (!(await canAccessTemplate(viewer.actor, body.teamId ?? null, 'manage')))
    return sendProjectsError(res, 'projects/forbidden')
  if (body.sourceProjectId &&
      !(await canReadTemplateSource(viewer.actor, viewer.tenantId, body.sourceProjectId, body.teamId ?? null)))
    return sendProjectsError(res, 'projects/project-not-found')
  return sendProjectsResult(
    res,
    await service.createTemplate(params.organizationId, body),
    201
  )
}

export async function retrieve(req: Request, res: Response) {
  const params = templateParamsSchema.parse(req.params)
  const viewer = await authorizeExisting(req, res, params.templateId, 'read')
  if (!viewer) return
  return sendProjectsResult(res, { data: viewer.template, error: null })
}

export async function update(req: Request, res: Response) {
  const params = templateParamsSchema.parse(req.params)
  const body = updateTemplateBodySchema.parse(req.body)
  const viewer = await authorizeExisting(req, res, params.templateId, 'manage')
  if (!viewer) return
  return sendProjectsResult(
    res,
    await service.updateTemplate(params.organizationId, params.templateId, body)
  )
}

export async function remove(req: Request, res: Response) {
  const params = templateParamsSchema.parse(req.params)
  const viewer = await authorizeExisting(req, res, params.templateId, 'manage')
  if (!viewer) return
  return sendProjectsResult(
    res,
    await service.removeTemplate(params.organizationId, params.templateId)
  )
}

export async function listVersions(req: Request, res: Response) {
  const params = templateParamsSchema.parse(req.params)
  const viewer = await authorizeExisting(req, res, params.templateId, 'read')
  if (!viewer) return
  const result = await service.listTemplateVersions(
    params.organizationId,
    params.templateId
  )
  return sendProjectsList(
    res,
    result,
    `/v1/organizations/${params.organizationId}/project-templates/${params.templateId}/versions`
  )
}

export async function saveAsTemplate(req: Request, res: Response) {
  const params = templateProjectParamsSchema.parse(req.params)
  const body = saveAsTemplateBodySchema.parse(req.body)
  const viewer = await resolveTemplateViewer(req, res)
  if (!viewer) return
  if (!(await canAccessTemplate(viewer.actor, body.teamId ?? null, 'manage')))
    return sendProjectsError(res, 'projects/forbidden')
  if (!(await canReadTemplateSource(viewer.actor, viewer.tenantId, params.projectId, body.teamId ?? null)))
    return sendProjectsError(res, 'projects/project-not-found')
  return sendProjectsResult(
    res,
    await service.saveAsTemplate(params.organizationId, params.projectId, body),
    201
  )
}

export async function preview(req: Request, res: Response) {
  const params = templateParamsSchema.parse(req.params)
  const body = previewTemplateBodySchema.parse(req.body)
  const viewer = await authorizeExisting(req, res, params.templateId, 'read')
  if (!viewer) return
  return sendProjectsResult(
    res,
    await service.previewTemplate(
      params.organizationId,
      params.templateId,
      body
    )
  )
}

export async function instantiate(req: Request, res: Response) {
  const params = templateParamsSchema.parse(req.params)
  const body = instantiateTemplateBodySchema.parse(req.body)
  const viewer = await authorizeExisting(req, res, params.templateId, 'use')
  if (!viewer) return
  const result = await service.instantiateTemplate(
    params.organizationId,
    params.templateId,
    body,
    viewer.actor
  )
  if (result.error !== null || result.data === null) {
    return sendProjectsResult(res, result)
  }
  return sendProjectsResult(
    res,
    { data: result.data.project, error: null },
    result.data.replayed ? 200 : 201
  )
}

export async function clone(req: Request, res: Response) {
  const params = templateProjectParamsSchema.parse(req.params)
  const body = cloneProjectBodySchema.parse(req.body)
  const result = await service.cloneProject(
    params.organizationId,
    params.projectId,
    body
  )
  if (result.error !== null || result.data === null) {
    return sendProjectsResult(res, result)
  }
  return sendProjectsResult(
    res,
    { data: result.data.project, error: null },
    201
  )
}
