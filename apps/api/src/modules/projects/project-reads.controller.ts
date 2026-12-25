import { activityFilterShape } from '../../platform/activity-filter.js'
import { listWorkspaceActivity } from '../collaboration/index.js'
import type { Request, Response } from 'express'
import { z } from 'zod'

import { getError, type ProjectsError } from '../../http/errors.js'
import { sendProjectsResult } from '../../http/result.js'
import {
  actorFromRequest,
  evaluateProjectAccess,
  getRequestProjectAccessScope,
  readableTeamIdsFor,
  recordNameAccess,
  resolveProjectActor,
} from '../software/project-access.js'
import * as tenants from '../tenants/index.js'
import { listProjectActivityUnion } from './project-activity.js'
import {
  getDocsPageProvenanceResult,
  getProjectDocsReadiness,
} from './project-docs.service.js'
import {
  organizationParamsSchema,
  projectParamsSchema,
} from './projects.schemas.js'
import { resolveProject } from './projects.service.js'

type Result<T> = { data: T; error: null } | { data: null; error: ProjectsError }

const activityUnionQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().min(1).max(500).optional(),
  entityType: z.enum(['issue', 'plan', 'run']).optional(),
  entityId: z.string().trim().min(1).max(200).optional(),
  ...activityFilterShape,
})

const workspaceActivityQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().trim().min(1).max(500).optional(),
  ...activityFilterShape,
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
  const actor = await resolveProjectActor(req, res, tenant.id)
  const decision = await evaluateProjectAccess(
    {
      id: project.id,
      tenantId: project.tenantId ?? tenant.id,
      visibility: project.visibility ?? 'organization',
    },
    actor,
    'read'
  )
  if (!decision.allowed) return { data: null, error: decision.error }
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
      ...query,
      names: recordNameAccess(req, res, params.organizationId),
      readableTeamIds: await readableTeamIdsFor(
        await resolveProjectActor(req, res, scope.data.tenantId)
      ),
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

/** History across every project the caller can read. */
export async function workspaceActivity(req: Request, res: Response) {
  const { organizationId } = organizationParamsSchema.parse(req.params)
  const query = workspaceActivityQuerySchema.parse(req.query)
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return sendProjectsResult(res, {
      data: null,
      error: getError('projects/tenant-not-found'),
    })
  const scope = getRequestProjectAccessScope(res)
  const actor = await resolveProjectActor(req, res, tenant.id)
  return sendProjectsResult(
    res,
    await listWorkspaceActivity(tenant.id, {
      ...query,
      names: recordNameAccess(req, res, organizationId),
      // No scope means the caller was never narrowed, which only a route
      // without the scope middleware could cause: read nothing.
      projectIds: scope?.unrestricted
        ? undefined
        : [...(scope?.readableIds ?? [])],
      readableTeamIds: await readableTeamIdsFor(actor),
    })
  )
}
