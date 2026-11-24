import type { Request, Response } from 'express'
import { z } from 'zod'
import { projectViewFilterSchema } from '@876/projects/contracts'

import { getError, type ProjectsError } from '../../http/errors.js'
import { sendProjectsResult } from '../../http/result.js'
import {
  actorFromRequest,
  canReadProject,
} from '../software/knowledge.actor.js'
import * as tenants from '../tenants/index.js'
import { listProjectActivityUnion } from './project-activity.js'
import {
  getDocsPageProvenanceResult,
  getProjectDocsReadiness,
} from './project-docs.service.js'
import { listPortfolioProjects } from './project-portfolio.service.js'
import {
  organizationParamsSchema,
  projectParamsSchema,
} from './projects.schemas.js'
import { resolveProject } from './projects.service.js'

type Result<T> = { data: T; error: null } | { data: null; error: ProjectsError }

const portfolioQuerySchema = z.strictObject({
  filters: z.string().max(10_000).optional(),
  cursor: z.string().min(1).max(500).optional(),
})

const activityUnionQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().min(1).max(500).optional(),
})

const provenanceParamsSchema = projectParamsSchema.extend({
  pageId: z.string().trim().min(1),
})

/** Resolves the organization to a tenant and the Project reference to its row, enforcing private-project access. */
async function scopedProject(
  req: Request,
  res: Response,
  organizationId: string,
  projectRef: string
): Promise<Result<{ tenantId: string; projectId: string }>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const actor = actorFromRequest(req, res)
  if (
    actor.kind !== 'service' &&
    (project.visibility === 'private' || actor.delegatedProjectId)
  ) {
    if (
      !(await canReadProject(
        {
          id: project.id,
          tenantId: project.tenantId ?? tenant.id,
          visibility: project.visibility ?? 'organization',
        },
        actor
      ))
    )
      return { data: null, error: getError('projects/project-not-found') }
  }
  return { data: { tenantId: tenant.id, projectId: project.id }, error: null }
}

function withObject<T extends object, O extends string>(
  result: { data: T | null; error: ProjectsError | null },
  object: O,
  extra: { projectId?: string } = {}
): Result<T & { object: O }> {
  return result.data
    ? { data: { object, ...extra, ...result.data }, error: null }
    : {
        data: null,
        error: result.error ?? getError('projects/project-not-found'),
      }
}

export async function portfolio(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = portfolioQuerySchema.parse(req.query)
  let rawFilters: unknown
  if (query.filters) {
    try {
      rawFilters = JSON.parse(query.filters)
    } catch {
      return sendProjectsResult(res, {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'filters',
          description: 'filters must be valid JSON.',
        }),
      })
    }
  }
  const filters = projectViewFilterSchema.partial().safeParse(rawFilters ?? {})
  if (!filters.success)
    return sendProjectsResult(res, {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'filters',
        description: `Invalid project portfolio filters: ${filters.error.issues[0]?.message ?? 'invalid'}`,
      }),
    })
  return sendProjectsResult(
    res,
    withObject(
      await listPortfolioProjects(params.organizationId, filters.data, {
        cursor: query.cursor,
        actor: actorFromRequest(req, res),
      }),
      'projects.project-portfolio'
    )
  )
}

export async function activityUnion(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const query = activityUnionQuerySchema.parse(req.query)
  const scope = await scopedProject(
    req,
    res,
    params.organizationId,
    params.projectId
  )
  if (scope.error) return sendProjectsResult(res, scope)
  const result = await listProjectActivityUnion(
    scope.data.tenantId,
    scope.data.projectId,
    {
      ...(query.limit ? { limit: query.limit } : {}),
      ...(query.cursor ? { cursor: query.cursor } : {}),
    }
  )
  // The service already stamps `object`.
  return sendProjectsResult(
    res,
    result.data
      ? { data: result.data, error: null }
      : {
          data: null,
          error: result.error ?? getError('projects/project-not-found'),
        }
  )
}

export async function docsReadiness(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const scope = await scopedProject(
    req,
    res,
    params.organizationId,
    params.projectId
  )
  if (scope.error) return sendProjectsResult(res, scope)
  return sendProjectsResult(
    res,
    withObject(
      await getProjectDocsReadiness(scope.data.tenantId, scope.data.projectId),
      'projects.project-docs-readiness',
      { projectId: scope.data.projectId }
    )
  )
}

export async function docsPageProvenance(req: Request, res: Response) {
  const params = provenanceParamsSchema.parse(req.params)
  const scope = await scopedProject(
    req,
    res,
    params.organizationId,
    params.projectId
  )
  if (scope.error) return sendProjectsResult(res, scope)
  return sendProjectsResult(
    res,
    withObject(
      await getDocsPageProvenanceResult(
        scope.data.tenantId,
        scope.data.projectId,
        params.pageId
      ),
      'projects.docs-page-provenance',
      { projectId: scope.data.projectId }
    )
  )
}
