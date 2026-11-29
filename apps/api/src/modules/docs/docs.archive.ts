import { getError, type ProjectsError } from '../../http/errors.js'
import { zodErrorToProjectsError } from '../../http/result.js'
import * as projects from '../projects/index.js'
import {
  canWriteProject,
  type KnowledgeActor,
} from '../software/knowledge.actor.js'
import * as tenants from '../tenants/index.js'
import { resolveApprovalActor } from './docs.approval-actor.js'
import * as repository from './docs.archive.repository.js'
import type { BulkPagesResult } from './docs.archive.repository.js'
import { bulkPageIdsSchema, MAX_BULK_PAGE_IDS } from './docs.schemas.js'

export { bulkPageIdsSchema, MAX_BULK_PAGE_IDS }
export type { BulkPagesResult }

export type ServiceResult<T> =
  | { data: T; error: null }
  | { data: null; error: ProjectsError }

async function authorizeAndResolveProject(
  organizationId: string,
  projectRef: string,
  verifiedUserId: string | null,
  caller?: KnowledgeActor
) {
  const actor = await resolveApprovalActor(organizationId, verifiedUserId)
  if (!actor.data) return actor
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const knowledgeActor: KnowledgeActor = caller ?? {
    kind: 'person',
    userId: actor.data.userId,
    executionId: null,
    delegatedProjectId: null,
  }
  const writeAccess = await canWriteProject(
    {
      id: project.id,
      tenantId: project.tenantId ?? tenant.id,
      visibility: project.visibility ?? 'organization',
    },
    knowledgeActor
  )
  if (!writeAccess.ok) return { data: null, error: writeAccess.error }
  return {
    data: { actor: actor.data, tenant, project },
    error: null,
  }
}

export async function archivePages(
  organizationId: string,
  projectRef: string,
  pageIds: readonly string[],
  verifiedUserId: string | null,
  caller?: KnowledgeActor
): Promise<ServiceResult<BulkPagesResult>> {
  const scope = await authorizeAndResolveProject(
    organizationId,
    projectRef,
    verifiedUserId,
    caller
  )
  if (!scope.data) return scope
  const parsed = bulkPageIdsSchema.safeParse(pageIds)
  if (!parsed.success)
    return {
      data: null,
      error: zodErrorToProjectsError(parsed.error, { rootParam: 'pageIds' }),
    }
  const data = await repository.archivePages(
    scope.data.tenant.id,
    scope.data.project.id,
    parsed.data,
    scope.data.actor.userId
  )
  return { data, error: null }
}

export async function restorePages(
  organizationId: string,
  projectRef: string,
  pageIds: readonly string[],
  verifiedUserId: string | null,
  caller?: KnowledgeActor
): Promise<ServiceResult<BulkPagesResult>> {
  const scope = await authorizeAndResolveProject(
    organizationId,
    projectRef,
    verifiedUserId,
    caller
  )
  if (!scope.data) return scope
  const parsed = bulkPageIdsSchema.safeParse(pageIds)
  if (!parsed.success)
    return {
      data: null,
      error: zodErrorToProjectsError(parsed.error, { rootParam: 'pageIds' }),
    }
  const data = await repository.restorePages(
    scope.data.tenant.id,
    scope.data.project.id,
    parsed.data
  )
  return { data, error: null }
}

export async function deletePages(
  organizationId: string,
  projectRef: string,
  pageIds: readonly string[],
  verifiedUserId: string | null,
  options: { confirm?: boolean; actor?: KnowledgeActor } = {}
): Promise<ServiceResult<BulkPagesResult>> {
  const scope = await authorizeAndResolveProject(
    organizationId,
    projectRef,
    verifiedUserId,
    options.actor
  )
  if (!scope.data) return scope
  if (options.confirm !== true)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'confirm',
        message: 'Permanent page deletion requires confirm: true.',
      }),
    }
  const parsed = bulkPageIdsSchema.safeParse(pageIds)
  if (!parsed.success)
    return {
      data: null,
      error: zodErrorToProjectsError(parsed.error, { rootParam: 'pageIds' }),
    }
  const data = await repository.deletePages(
    scope.data.tenant.id,
    scope.data.project.id,
    parsed.data
  )
  return { data, error: null }
}
